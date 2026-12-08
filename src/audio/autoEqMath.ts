/**
 * Авто-EQ: по измеренному микрофоном спектру комнаты подбирает гейны 13 полос эквалайзера.
 * Чистая математика (без AudioContext) — проверяется в Node: npm run check:autoeq.
 *
 * Принцип: измеряем розовый шум в полосах шириной 2/3 октавы вокруг центров полос эквалайзера
 * (у розового шума энергия в таких полосах одинакова, поэтому ровная комната даёт ровные уровни),
 * сравниваем с целевой кривой и подбираем гейны с учётом перекрытия соседних фильтров (Q = 2,2).
 */
import { EQ_BANDS, EQ_MIN_DB } from './params'
import { eqResponseDb } from './eqResponse'

export type TargetId = 'flat' | 'room' | 'warm'
export const TARGETS: { id: TargetId; label: string; tilt: number; hint: string }[] = [
  { id: 'flat', label: 'Плоская', tilt: 0, hint: 'Ровная АЧХ — для сведения и точного прослушивания' },
  { id: 'room', label: 'Комнатная', tilt: -1, hint: 'Спад −1 дБ/окт: так звучит естественно в обычной комнате' },
  { id: 'warm', label: 'Тёплая', tilt: -2, hint: 'Спад −2 дБ/окт: мягкий верх, плотный низ' }
]
export const isTargetId = (v: unknown): v is TargetId => TARGETS.some(t => t.id === v)

export const BAND_WIDTH_OCT = 2 / 3 // ширина полосы измерения
export const BOOST_MAX_DB = 6 // выше подъёмы не делаем: комнатные провалы не лечатся эквалайзером
export const LOW_BOOST_MAX_DB = 3 // на 80 Гц и ниже подъём ещё меньше (малые колонки, перегрузка)
export const LOW_BOOST_BELOW_HZ = 80
export const NULL_DEPTH_DB = 10 // провалы глубже не поднимаем — это интерференция, а не «нехватка уровня»
export const MIN_SNR_DB = 10 // полоса, которая выше шума комнаты меньше чем на 10 дБ, не используется
export const REF_LO_HZ = 400 // опорная область: общий уровень берём по 400 Гц…4 кГц
export const REF_HI_HZ = 4000
export const FIT_ITERATIONS = 24
export const GAIN_STEP_DB = 0.5 // шаг ползунков эквалайзера

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
const round = (v: number) => Math.round(v / GAIN_STEP_DB) * GAIN_STEP_DB

/** Макс. подъём для полосы, дБ. */
export const maxBoostDb = (freq: number): number => (freq <= LOW_BOOST_BELOW_HZ ? LOW_BOOST_MAX_DB : BOOST_MAX_DB)

/** Целевая кривая относительно 1 кГц, дБ. */
export const targetDb = (freq: number, tilt: number): number => tilt * Math.log2(freq / 1000)

/**
 * Уровни полос, дБ: сумма мощности спектра в полосе шириной 2/3 октавы вокруг каждой частоты.
 * power — линейная мощность по бинам БПФ (бин k = k·binHz). Пустая полоса даёт −Infinity.
 */
export function bandLevelsDb(power: ArrayLike<number>, binHz: number, freqs: readonly number[] = EQ_BANDS): number[] {
  const half = Math.pow(2, BAND_WIDTH_OCT / 2)
  return freqs.map(f => {
    const lo = f / half, hi = f * half
    let sum = 0, n = 0
    for (let k = Math.max(1, Math.ceil(lo / binHz)); k < power.length && k * binHz < hi; k++) {
      const p = power[k]
      if (Number.isFinite(p) && p > 0) { sum += p; n++ }
    }
    return n > 0 && sum > 0 ? 10 * Math.log10(sum) : -Infinity
  })
}

export interface AutoEqResult {
  /** Измеренная АЧХ относительно опорного уровня, дБ (null — полоса ненадёжна) */
  measured: (number | null)[]
  /** Целевая АЧХ в тех же единицах, дБ */
  target: number[]
  /** Полоса измерена достаточно уверенно (выше шума комнаты) */
  reliable: boolean[]
  /** Гейны полос, дБ, шаг 0,5 */
  gains: number[]
  /** Ожидаемая АЧХ после применения (измеренная + отклик эквалайзера), дБ; null — ненадёжные полосы */
  predicted: (number | null)[]
  /** Размах отклонения от цели до и после, дБ (СКО по надёжным полосам) */
  rmsBefore: number
  rmsAfter: number
  /** Наибольший подъём, дБ (для предупреждения о запасе по уровню) */
  peakBoost: number
}

const median = (v: number[]) => { const a = [...v].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
const rms = (v: (number | null)[]) => {
  const a = v.filter((x): x is number => x !== null)
  return a.length ? Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length) : 0
}

/**
 * Основной расчёт. levels — уровни полос с розовым шумом, floor — уровни тишины (шум комнаты) в тех же единицах.
 * strength 0…1: доля коррекции (по умолчанию 0,8 — полная коррекция на слух обычно слишком резкая).
 */
export function autoEq(levels: readonly number[], floor: readonly number[], targetId: TargetId = 'flat', strength = 0.8): AutoEqResult {
  const n = EQ_BANDS.length
  const tilt = TARGETS.find(t => t.id === targetId)?.tilt ?? 0
  const s = Number.isFinite(strength) ? clamp(strength, 0, 1) : 0
  const target = EQ_BANDS.map(f => targetDb(f, tilt))
  const reliable = EQ_BANDS.map((_, i) => Number.isFinite(levels[i]) && levels[i] - (Number.isFinite(floor[i]) ? floor[i] : -Infinity) >= MIN_SNR_DB)

  // Опорный уровень: типичная (медианная) «ошибка относительно цели» в области 400 Гц…4 кГц; если там нет надёжных полос — по всем надёжным
  const refIdx = EQ_BANDS.map((f, i) => (reliable[i] && f >= REF_LO_HZ && f <= REF_HI_HZ ? i : -1)).filter(i => i >= 0)
  const useIdx = refIdx.length ? refIdx : EQ_BANDS.map((_, i) => (reliable[i] ? i : -1)).filter(i => i >= 0)
  const ref = useIdx.length ? median(useIdx.map(i => levels[i] - target[i])) : 0 // медиана: широкий провал или пик не сдвигают общий уровень

  const measured = EQ_BANDS.map((_, i) => (reliable[i] ? levels[i] - ref : null))
  // Желаемая поправка в каждой полосе
  const desired = EQ_BANDS.map((f, i) => {
    const m = measured[i]
    if (m === null) return 0
    const e = target[i] - m // >0 — в комнате не хватает, <0 — избыток
    if (e > NULL_DEPTH_DB) return 0
    return clamp(e * s, EQ_MIN_DB, maxBoostDb(f))
  })

  // Подбор гейнов с учётом перекрытия фильтров: итеративно добираем разницу между желаемым и реальным откликом
  const gains = new Array<number>(n).fill(0)
  for (let it = 0; it < FIT_ITERATIONS; it++) {
    const resp = eqResponseDb(gains, EQ_BANDS)
    // ненадёжные полосы в подборе не участвуют: их гейн остаётся 0, а отклик там не «подгоняется» под неизвестные данные
    for (let i = 0; i < n; i++) if (reliable[i]) gains[i] = clamp(gains[i] + 0.7 * (desired[i] - resp[i]), EQ_MIN_DB, maxBoostDb(EQ_BANDS[i]))
  }
  const final = gains.map(g => round(g) + 0) // +0 убирает «−0»
  const resp = eqResponseDb(final, EQ_BANDS)
  const predicted = measured.map((m, i) => (m === null ? null : m + resp[i]))
  const before = measured.map((m, i) => (m === null ? null : m - target[i]))
  const after = predicted.map((m, i) => (m === null ? null : m - target[i]))

  return { measured, target, reliable, gains: final, predicted, rmsBefore: rms(before), rmsAfter: rms(after), peakBoost: Math.max(0, ...final) }
}
