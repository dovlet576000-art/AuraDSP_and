import type { ReverbParams } from '@/types'
import type { EffectSlot } from './AudioGraph'

// Ранние отражения: время (мс, для Room Size = 1.0 масштаб), уровень и панорама каждого отражения.
const TAPS = [
  { ms: 7, g: 0.9, pan: -0.8 }, { ms: 11, g: 0.8, pan: 0.7 }, { ms: 16, g: 0.7, pan: -0.45 }, { ms: 21, g: 0.62, pan: 0.5 },
  { ms: 27, g: 0.55, pan: -0.9 }, { ms: 34, g: 0.48, pan: 0.9 }, { ms: 41, g: 0.42, pan: -0.3 }, { ms: 49, g: 0.37, pan: 0.35 },
  { ms: 58, g: 0.32, pan: -0.65 }, { ms: 67, g: 0.28, pan: 0.6 }, { ms: 77, g: 0.24, pan: -0.2 }, { ms: 88, g: 0.2, pan: 0.25 }
]
const SMOOTH = 0.05

/** 12 отражений на Web Audio узлах: задержка → стерео-панорама → ФНЧ (поглощение воздухом/стенами). */
export class EarlyReflections implements EffectSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly delays: DelayNode[] = []
  private readonly lp: BiquadFilterNode
  private readonly level: GainNode
  private readonly nodes: AudioNode[] = []

  constructor(private readonly ctx: BaseAudioContext) {
    const keep = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n }
    this.input = keep(ctx.createGain())
    this.input.channelCount = 1
    this.input.channelCountMode = 'explicit' // моно-даунмикс входа
    const merger = keep(ctx.createChannelMerger(2))
    this.lp = keep(ctx.createBiquadFilter()); this.lp.type = 'lowpass'; this.lp.Q.value = 0.5
    this.level = keep(ctx.createGain())
    this.output = keep(ctx.createGain())
    const hp = keep(ctx.createBiquadFilter())
    hp.type = 'highpass'
    hp.frequency.value = 100
    hp.Q.value = 0.707
    this.input.connect(hp)

    for (const tap of TAPS) {
      const d = keep(ctx.createDelay(0.5))
      const angle = (tap.pan + 1) * Math.PI / 4
      const gl = keep(ctx.createGain()); gl.gain.value = tap.g * Math.cos(angle)
      const gr = keep(ctx.createGain()); gr.gain.value = tap.g * Math.sin(angle)
      hp.connect(d)
      d.connect(gl).connect(merger, 0, 0)
      d.connect(gr).connect(merger, 0, 1)
      this.delays.push(d)
    }
    merger.connect(this.lp).connect(this.level).connect(this.output)
  }

  setParams(p: ReverbParams): void {
    const t = this.ctx.currentTime
    const scale = 0.4 + 1.2 * (p.roomSize / 100)
    TAPS.forEach((tap, i) => this.delays[i].delayTime.setTargetAtTime(p.preDelay / 1000 + (tap.ms / 1000) * scale, t, SMOOTH))
    this.lp.frequency.setTargetAtTime(2500 + 13500 * (1 - p.damping / 100), t, SMOOTH)
    this.level.gain.setTargetAtTime((p.earlyReflections / 100) * 0.8, t, SMOOTH)
  }

  dispose(): void { this.nodes.forEach(n => { try { n.disconnect() } catch { /* уже отключён */ } }) }
}
