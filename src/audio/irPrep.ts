/** Подготовка импульсных характеристик (чистые функции без Web Audio). */

/**
 * Приводит запись к стерео для ConvolverNode.
 * 1 канал → дубль в оба; 2 → как есть; 4 → B-format (FuMa: W, X, Y, Z), две виртуальные кардиоиды влево/вправо; иначе первые два канала.
 */
export function toStereoIr(ch: Float32Array[]): Float32Array[] {
  if (ch.length === 0) return [new Float32Array(1), new Float32Array(1)]
  if (ch.length === 1) return [ch[0], ch[0]]
  if (ch.length === 4) {
    const [w, , y] = ch
    const n = Math.min(w.length, y.length)
    const l = new Float32Array(n), r = new Float32Array(n)
    for (let i = 0; i < n; i++) { l[i] = 0.5 * (Math.SQRT2 * w[i] + y[i]); r[i] = 0.5 * (Math.SQRT2 * w[i] - y[i]) }
    return [l, r]
  }
  return [ch[0], ch[1]]
}

export interface PrepOptions {
  /** Максимальная длина, с (длинные залы грузят процессор телефона) */
  maxSeconds?: number
  /** Сколько мс после прямого звука глушить: прямой сигнал уже идёт отдельным путём, иначе он удвоится */
  directMuteMs?: number
  /** Плавный вход после заглушённого участка, мс */
  fadeInMs?: number
  /** Плавное затухание конца, мс (скрывает обрыв при обрезке) */
  tailFadeMs?: number
}

/**
 * Готовит запись зала к использованию как «влажный» путь:
 * обрезает тишину до прямого звука, убирает сам прямой звук (остаются отражения и хвост), ограничивает длину и затухает конец.
 */
export function prepareIr(ch: Float32Array[], sr: number, opts: PrepOptions = {}): Float32Array[] {
  const { maxSeconds = 6, directMuteMs = 3, fadeInMs = 2, tailFadeMs = 80 } = opts
  const len = ch.reduce((m, c) => Math.min(m, c.length), Infinity)
  if (!Number.isFinite(len) || len < 2 || !(sr > 0)) return ch.map(() => new Float32Array(1))
  let peak = 0
  for (const c of ch) for (let i = 0; i < len; i++) { const v = Math.abs(c[i]); if (v > peak && Number.isFinite(v)) peak = v }
  if (peak === 0) return ch.map(() => new Float32Array(1))
  let onset = 0
  search: for (let i = 0; i < len; i++) for (const c of ch) if (Math.abs(c[i]) >= 0.1 * peak) { onset = i; break search }
  const end = Math.min(len, onset + Math.max(2, Math.round(maxSeconds * sr)))
  const n = end - onset
  const mute = Math.min(Math.round(directMuteMs / 1000 * sr), n >> 1)
  const fadeIn = Math.min(Math.round(fadeInMs / 1000 * sr), n >> 2)
  const tail = Math.min(Math.round(tailFadeMs / 1000 * sr), n >> 1)
  return ch.map(c => {
    const o = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      let v = c[onset + i]
      if (!Number.isFinite(v)) v = 0
      if (i < mute) v = 0
      else if (i < mute + fadeIn) v *= 0.5 - 0.5 * Math.cos(Math.PI * (i - mute + 1) / (fadeIn + 1))
      if (i >= n - tail) v *= 0.5 + 0.5 * Math.cos(Math.PI * (i - (n - tail)) / tail)
      o[i] = v
    }
    return o
  })
}
