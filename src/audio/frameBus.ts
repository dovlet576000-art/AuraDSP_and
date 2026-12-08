/** Один общий цикл чтения анализатора для полос спектра у обложки (иначе сглаживание «ломается» от лишних вызовов). */
import { getEngine } from './AudioEngine'

export interface VisualFrame {
  now: number
  spectrum: Float32Array | null
  binHz: number
}
type Subscriber = (f: VisualFrame) => void

const subs = new Set<Subscriber>()
let raf = 0
let last = 0
const FRAME_MS = 1000 / 30 // 30 к/с хватает полосам и вдвое экономит батарею

function tick(now: number): void {
  raf = requestAnimationFrame(tick)
  if (now - last < FRAME_MS) return
  last = now
  const an = getEngine().getAnalyzer()
  const frame: VisualFrame = { now, spectrum: an ? an.readSpectrum() : null, binHz: an?.binHz ?? 1 }
  subs.forEach(s => s(frame))
}

export function subscribeFrames(cb: Subscriber): () => void {
  subs.add(cb)
  if (!raf) raf = requestAnimationFrame(tick)
  return () => {
    subs.delete(cb)
    if (subs.size === 0 && raf) { cancelAnimationFrame(raf); raf = 0 }
  }
}
