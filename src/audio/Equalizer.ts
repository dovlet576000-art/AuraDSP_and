import type { EffectSlot } from './AudioGraph'
import { EQ_BANDS, EQ_MIN_DB, EQ_MAX_DB } from './params'

const SMOOTH = 0.03
const Q = 2.2 // ≈ 0.66 октавы — перекрытие соседних полос без провалов

/** 13-полосный эквалайзер: каскад peaking-фильтров BiquadFilter. */
export class Equalizer implements EffectSlot {
  readonly input: AudioNode
  readonly output: AudioNode
  private readonly filters: BiquadFilterNode[]

  constructor(private readonly ctx: BaseAudioContext) {
    this.filters = EQ_BANDS.map(f => {
      const b = ctx.createBiquadFilter()
      b.type = 'peaking'
      b.frequency.value = f
      b.Q.value = Q
      b.gain.value = 0
      return b
    })
    this.filters.reduce((a, b) => { a.connect(b); return b })
    this.input = this.filters[0]
    this.output = this.filters[this.filters.length - 1]
  }

  setGains(gains: number[]): void {
    const t = this.ctx.currentTime
    this.filters.forEach((f, i) => {
      const g = Math.min(Math.max(gains[i] ?? 0, EQ_MIN_DB), EQ_MAX_DB)
      f.gain.setTargetAtTime(g, t, SMOOTH)
    })
  }

  dispose(): void { this.filters.forEach(f => { try { f.disconnect() } catch { /* уже отключён */ } }) }
}
