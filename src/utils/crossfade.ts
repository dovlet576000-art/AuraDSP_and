/** Математика кроссфейда: кривые равной мощности и момент старта следующего трека. */

export const CROSSFADE_MAX = 12 // с
export const MANUAL_CROSSFADE_MAX = 3 // при ручной смене трека переход короче, чтобы не ждать
const N = 64

const curve = (f: (t: number) => number): Float32Array => Float32Array.from({ length: N }, (_, i) => f(i / (N - 1)))
/** Равная мощность: sin² + cos² = 1, громкость в середине перехода не проседает. */
export const FADE_IN_CURVE = curve(t => Math.sin(t * Math.PI / 2))
export const FADE_OUT_CURVE = curve(t => Math.cos(t * Math.PI / 2))

export const scaleCurve = (c: Float32Array, k: number): Float32Array => c.map(x => x * k)

/**
 * Длина кроссфейда (с), если пора начинать переход к следующему треку, иначе 0.
 * Для коротких треков переход не длиннее трети трека.
 */
export function crossfadeTrigger(position: number, duration: number, rate: number, crossfade: number): number {
  if (!(crossfade > 0) || !(duration > 0) || !(rate > 0)) return 0
  const remaining = (duration - position) / rate
  const fade = Math.min(crossfade, duration / rate / 3)
  if (remaining > fade + 0.05 || remaining <= 0.05) return 0
  return Math.min(fade, remaining)
}
