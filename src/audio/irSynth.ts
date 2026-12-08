/**
 * Залы-модели: импульсные характеристики, которые приложение строит само (шум с экспоненциальным затуханием,
 * ФНЧ, «уходящий» вниз со временем, плюс ранние отражения). Лицензионных ограничений нет — это не записи, а расчёт.
 * Прямого звука в характеристике нет: он идёт отдельным путём цепочки.
 */
export interface HallSpec {
  id: string
  name: string
  blurb: string
  /** время затухания на 60 дБ, с */
  rt60: number
  preDelayMs: number
  /** 0 — глухой, 1 — яркий */
  brightness: number
  earlyCount: number
  earlySpreadMs: number
  seed: number
}

export const SYNTH_HALLS: HallSpec[] = [
  { id: 'model-studio', name: 'Студия', blurb: 'Небольшая комната, сухой отклик', rt60: 0.6, preDelayMs: 2, brightness: 0.55, earlyCount: 10, earlySpreadMs: 25, seed: 11 },
  { id: 'model-chamber', name: 'Камерный зал', blurb: 'Тёплый, чуть короче концертного', rt60: 1.4, preDelayMs: 8, brightness: 0.5, earlyCount: 14, earlySpreadMs: 45, seed: 23 },
  { id: 'model-concert', name: 'Концертный зал', blurb: 'Большой зал, мягкие верха', rt60: 2.4, preDelayMs: 18, brightness: 0.42, earlyCount: 16, earlySpreadMs: 70, seed: 37 },
  { id: 'model-cathedral', name: 'Собор', blurb: 'Очень долгий тёмный хвост', rt60: 5, preDelayMs: 35, brightness: 0.25, earlyCount: 12, earlySpreadMs: 110, seed: 41 },
  { id: 'model-plate', name: 'Пластина', blurb: 'Яркий плотный хвост без ранних отражений', rt60: 2, preDelayMs: 0, brightness: 0.9, earlyCount: 0, earlySpreadMs: 0, seed: 53 }
]

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** ФНЧ со спадающей частотой сам укорачивает измеряемое RT60 (~10%): подстраиваем огибающую */
const RT_FIX = 1.11

export const synthLength = (spec: HallSpec, sr: number): number => Math.max(2, Math.round((spec.preDelayMs / 1000 + spec.rt60 * 1.15) * sr))

/** Детерминированная стерео-характеристика; пик нормирован на 0,9. */
export function synthIr(spec: HallSpec, sr: number): Float32Array[] {
  const n = synthLength(spec, sr)
  const pre = Math.round(spec.preDelayMs / 1000 * sr)
  const fcHi = 2500 + 15000 * spec.brightness
  const fcLo = 400 + 3000 * spec.brightness
  const out = [new Float32Array(n), new Float32Array(n)]
  out.forEach((o, ch) => {
    const rnd = mulberry32(spec.seed + ch * 7919)
    let y = 0
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr
      const k = Math.min(t / spec.rt60, 1)
      const fc = fcHi * Math.pow(fcLo / fcHi, k)
      const a = Math.exp(-2 * Math.PI * fc / sr)
      y = a * y + (1 - a) * (rnd() * 2 - 1)
      o[i] = y * Math.pow(10, -3 * t / (spec.rt60 * RT_FIX)) * (1 - Math.exp(-t / 0.012))
    }
  })
  if (spec.earlyCount > 0) {
    // ориентир уровня — среднеквадратичное значение начала хвоста
    const a0 = pre + Math.round(0.02 * sr), a1 = Math.min(n, pre + Math.round(0.06 * sr))
    let s = 0; for (let i = a0; i < a1; i++) s += out[0][i] * out[0][i]
    const ref = Math.sqrt(s / Math.max(1, a1 - a0))
    const rnd = mulberry32(spec.seed * 31 + 5)
    for (let k = 0; k < spec.earlyCount; k++) {
      const ms = spec.preDelayMs + 2 + (k + rnd()) * spec.earlySpreadMs / spec.earlyCount
      const i = Math.round(ms / 1000 * sr)
      const amp = ref * 3.5 * (rnd() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rnd()) * Math.pow(10, -3 * (ms - spec.preDelayMs) / 1000 / (spec.rt60 * RT_FIX))
      const pan = rnd() * 2 - 1
      const gl = Math.sqrt((1 - pan) / 2), gr = Math.sqrt((1 + pan) / 2)
      for (const [d, w] of [[-1, 0.25], [0, 0.5], [1, 0.25]] as const) {
        const j = i + d
        if (j >= 0 && j < n) { out[0][j] += amp * gl * w; out[1][j] += amp * gr * w }
      }
    }
  }
  let peak = 0
  for (const o of out) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(o[i]))
  const g = peak > 0 ? 0.9 / peak : 1
  for (const o of out) for (let i = 0; i < n; i++) o[i] *= g
  return out
}

/** Оценка RT60 по интегралу Шрёдера (метод T20: спад от −5 до −25 дБ, ×3). Для проверок. */
export function estimateRt60(ir: Float32Array, sr: number): number {
  const n = ir.length
  const edc = new Float64Array(n)
  let acc = 0
  for (let i = n - 1; i >= 0; i--) { acc += ir[i] * ir[i]; edc[i] = acc }
  const db = (i: number) => 10 * Math.log10(edc[i] / edc[0])
  let i5 = -1, i25 = -1
  for (let i = 0; i < n; i++) { const d = db(i); if (i5 < 0 && d <= -5) i5 = i; if (d <= -25) { i25 = i; break } }
  return i5 < 0 || i25 < 0 ? NaN : (i25 - i5) / sr * 3
}
