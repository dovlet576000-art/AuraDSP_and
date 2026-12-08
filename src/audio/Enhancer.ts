import type { EffectSlot } from './AudioGraph'
import { enhancerGains, LOW_XOVER_HZ, HF_CORNER_HZ } from './enhancerMath'

const SMOOTH = 0.03

/**
 * BBE-подобный блок (см. enhancerMath.ts). Схема:
 *   in → LR4 ФНЧ 200 Гц → задержка → «контур» ─┐
 *   in → LR4 ФВЧ 200 Гц ───────────────────────┼→ out
 *        └→ ФВЧ 3,5 кГц → компрессор → send ───┘
 * Полосы LR4 в сумме дают ровную АЧХ, поэтому при нулевых настройках звук не меняется.
 */
export class Enhancer implements EffectSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly delay: DelayNode
  private readonly contour: GainNode
  private readonly send: GainNode
  private readonly nodes: AudioNode[] = []

  constructor(private readonly ctx: BaseAudioContext) {
    const keep = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n }
    const biquad = (type: BiquadFilterType, f: number, q = Math.SQRT1_2) => {
      const b = keep(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b
    }
    this.input = keep(ctx.createGain())
    this.output = keep(ctx.createGain())
    this.delay = keep(ctx.createDelay(0.01))
    this.contour = keep(ctx.createGain())
    this.send = keep(ctx.createGain())

    // низ: ФНЧ 4-го порядка (два Баттерворта) → задержка → контур
    const lp1 = biquad('lowpass', LOW_XOVER_HZ), lp2 = biquad('lowpass', LOW_XOVER_HZ)
    this.input.connect(lp1).connect(lp2).connect(this.delay).connect(this.contour).connect(this.output)

    // середина и верх: ФВЧ 4-го порядка, без задержки
    const hp1 = biquad('highpass', LOW_XOVER_HZ), hp2 = biquad('highpass', LOW_XOVER_HZ)
    this.input.connect(hp1).connect(hp2).connect(this.output)

    // параллельный верх: ФВЧ 1 биквад (фаза +90° на частоте среза — не гасит сумму) → компрессор → уровень
    const hf = biquad('highpass', HF_CORNER_HZ)
    const comp = keep(ctx.createDynamicsCompressor())
    comp.threshold.value = -40; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.12
    hp2.connect(hf).connect(comp).connect(this.send).connect(this.output)

    this.set(0, 0, true)
  }

  /** process и contour — 0…1. immediate — без сглаживания (офлайн-рендер). */
  set(process: number, contour: number, immediate = false): void {
    const g = enhancerGains(process, contour), t = this.ctx.currentTime
    const put = (p: AudioParam, v: number) => { if (immediate) p.value = v; else p.setTargetAtTime(v, t, SMOOTH) }
    put(this.delay.delayTime, g.lowDelay)
    put(this.contour.gain, g.lowGain)
    put(this.send.gain, g.hfSend)
  }

  dispose(): void { this.nodes.forEach(n => { try { n.disconnect() } catch { /* уже отключено */ } }) }
}
