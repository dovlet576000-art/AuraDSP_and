import type { ReverbParams } from '@/types'
import type { EffectSlot } from './AudioGraph'

const SMOOTH = 0.05
const SWAP_FADE = 0.015 // постоянная времени заглушения при смене зала, с

/** Демпфирование 0…100% → частота ФНЧ хвоста: от 20 кГц (почти без среза) до 3 кГц (глухой). */
export const dampingToHz = (d: number): number => 20000 * Math.pow(3000 / 20000, Math.min(Math.max(d, 0), 100) / 100)

/**
 * Свёртка с импульсной характеристикой зала: моно-вход → пре-задержка → ConvolverNode → ФНЧ → уровень.
 * Выдаёт только хвост (прямой звук в характеристике заглушён), как и FDN-реверберация.
 */
export class ConvolutionReverb implements EffectSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly pre: DelayNode
  private readonly conv: ConvolverNode
  private readonly swap: GainNode
  private readonly lp: BiquadFilterNode
  private token = 0

  constructor(private readonly ctx: BaseAudioContext) {
    this.input = ctx.createGain()
    this.input.channelCount = 1
    this.input.channelCountMode = 'explicit' // моно-даунмикс: стерео-IR сама строит ширину
    this.pre = ctx.createDelay(0.25)
    this.conv = ctx.createConvolver()
    this.conv.normalize = true
    this.swap = ctx.createGain()
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.5; this.lp.frequency.value = 20000
    this.output = ctx.createGain(); this.output.gain.value = 0
    this.input.connect(this.pre).connect(this.conv).connect(this.swap).connect(this.lp).connect(this.output)
  }

  /** Буфер обязан иметь частоту дискретизации контекста. immediate — без плавной смены (офлайн-рендер, первая загрузка). */
  setBuffer(buf: AudioBuffer | null, immediate = false): void {
    const my = ++this.token
    if (immediate) { this.conv.buffer = buf; this.swap.gain.value = 1; return }
    const t = this.ctx.currentTime
    this.swap.gain.setTargetAtTime(0, t, SWAP_FADE)
    setTimeout(() => {
      if (my !== this.token) return
      try { this.conv.buffer = buf } catch (e) { console.warn('AURA DSP: не удалось установить зал', e) }
      this.swap.gain.setTargetAtTime(1, this.ctx.currentTime, SWAP_FADE)
    }, 90)
  }

  setParams(p: ReverbParams): void {
    const t = this.ctx.currentTime
    this.pre.delayTime.setTargetAtTime(p.preDelay / 1000, t, SMOOTH)
    this.lp.frequency.setTargetAtTime(dampingToHz(p.damping), t, SMOOTH)
    this.output.gain.setTargetAtTime((p.amount / 100) * 1.2, t, SMOOTH)
  }

  dispose(): void {
    this.token++
    for (const n of [this.input, this.pre, this.conv, this.swap, this.lp, this.output]) { try { n.disconnect() } catch { /* уже отключено */ } }
  }
}
