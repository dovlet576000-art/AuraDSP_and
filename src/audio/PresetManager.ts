import type { ReverbParams, ReverbParamKey } from '../types'
import { PARAM_SPECS } from './params'
import { PRESETS } from './presets'

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
const quantize = (key: ReverbParamKey, v: number): number => {
  const s = PARAM_SPECS.find(x => x.key === key)
  if (!s) return v
  return Number((Math.round(v / s.step) * s.step).toFixed(2))
}

/** Плавный переход между пресетами: интерполяция всех параметров за ~0.8 с. */
export class PresetManager {
  private raf = 0
  readonly names = PRESETS.map(p => p.name)

  get(name: string): ReverbParams | undefined { return PRESETS.find(p => p.name === name)?.params }

  apply(name: string, from: ReverbParams, onUpdate: (p: ReverbParams) => void, durationMs = 800): boolean {
    const to = this.get(name)
    if (!to) return false
    this.applyTo(to, from, onUpdate, durationMs)
    return true
  }

  /** Плавный переход к произвольным параметрам (например, к пользовательскому пресету). */
  applyTo(to: ReverbParams, from: ReverbParams, onUpdate: (p: ReverbParams) => void, durationMs = 800): void {
    this.cancel()
    const start = performance.now()
    const keys = Object.keys(to) as ReverbParamKey[]
    const tick = (now: number) => {
      const t = Math.min((now - start) / durationMs, 1)
      if (t >= 1) { this.raf = 0; onUpdate({ ...to }); return }
      const e = ease(t)
      const next = { ...to }
      for (const k of keys) next[k] = quantize(k, from[k] + (to[k] - from[k]) * e)
      onUpdate(next)
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  cancel(): void { if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0 } }
}
