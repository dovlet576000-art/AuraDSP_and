import type { EffectSlot } from './AudioGraph'
import { virtGains, XF_CUTOFF_HZ, XF_DELAY_S, SPEAKER_AZIMUTH_DEG, type VirtMode } from './virtMath'

const SMOOTH = 0.03

/**
 * Виртуализация для наушников. Три параллельные ветви с плавным переключением:
 * прямая, кроссфид (ФНЧ + межушная задержка) и две виртуальные колонки на PannerNode с HRTF (встроенная в браузер модель).
 */
export class Virtualizer implements EffectSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly bypass: GainNode
  private readonly xfDry: GainNode[]
  private readonly xfFeed: GainNode[]
  private readonly hrtf: GainNode
  private readonly nodes: AudioNode[] = []

  constructor(private readonly ctx: BaseAudioContext) {
    const keep = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n }
    this.input = keep(ctx.createGain())
    this.input.channelCount = 2
    this.input.channelCountMode = 'explicit'
    this.input.channelInterpretation = 'speakers'
    this.output = keep(ctx.createGain())
    const split = keep(ctx.createChannelSplitter(2))
    this.input.connect(split)

    this.bypass = keep(ctx.createGain())
    this.input.connect(this.bypass).connect(this.output)

    const merge = keep(ctx.createChannelMerger(2))
    this.xfDry = [keep(ctx.createGain()), keep(ctx.createGain())]
    this.xfFeed = [keep(ctx.createGain()), keep(ctx.createGain())]
    for (const i of [0, 1]) {
      split.connect(this.xfDry[i], i); this.xfDry[i].connect(merge, 0, i)
      const lp = keep(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = XF_CUTOFF_HZ; lp.Q.value = 0.5
      const d = keep(ctx.createDelay(0.01)); d.delayTime.value = XF_DELAY_S
      split.connect(lp, i); lp.connect(d).connect(this.xfFeed[i]); this.xfFeed[i].connect(merge, 0, 1 - i)
    }
    merge.connect(this.output)

    this.hrtf = keep(ctx.createGain())
    const az = SPEAKER_AZIMUTH_DEG * Math.PI / 180
    for (const i of [0, 1]) {
      const p = keep(ctx.createPanner())
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloffFactor = 0
      const x = (i === 0 ? -1 : 1) * Math.sin(az), z = -Math.cos(az)
      if (p.positionX) { p.positionX.value = x; p.positionY.value = 0; p.positionZ.value = z } else p.setPosition(x, 0, z)
      split.connect(p, i); p.connect(this.hrtf)
    }
    this.hrtf.connect(this.output)
    this.set('off', 0, true)
  }

  /** Режим и сила 0…1. immediate — без сглаживания (офлайн-рендер). */
  set(mode: VirtMode, amount: number, immediate = false): void {
    const g = virtGains(mode, amount), t = this.ctx.currentTime
    const put = (n: GainNode, v: number) => { if (immediate) n.gain.value = v; else n.gain.setTargetAtTime(v, t, SMOOTH) }
    put(this.bypass, g.bypass)
    for (const i of [0, 1]) { put(this.xfDry[i], g.xfDry); put(this.xfFeed[i], g.xfFeed) }
    put(this.hrtf, g.hrtf)
  }

  dispose(): void { this.nodes.forEach(n => { try { n.disconnect() } catch { /* уже отключено */ } }) }
}
