import type { ReverbParams } from '@/types'
import type { EffectSlot } from './AudioGraph'
import workletUrl from './worklets/reverb-processor.ts?worker&url'

export const loadReverbWorklet = (ctx: BaseAudioContext): Promise<void> => ctx.audioWorklet.addModule(workletUrl)

const SMOOTH = 0.05

/** Обёртка над AudioWorklet 'aura-fdn-reverb'. Хвост реверберации (без прямого сигнала). */
export class ReverbProcessor implements EffectSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly node: AudioWorkletNode

  constructor(private readonly ctx: BaseAudioContext) {
    this.input = ctx.createGain()
    this.output = ctx.createGain()
    this.node = new AudioWorkletNode(ctx, 'aura-fdn-reverb', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit'
    })
    this.input.connect(this.node).connect(this.output)
  }

  setParams(p: ReverbParams): void {
    const t = this.ctx.currentTime
    const set = (name: string, v: number) => this.node.parameters.get(name)?.setTargetAtTime(v, t, SMOOTH)
    set('decay', p.decay)
    set('size', p.roomSize / 100)
    set('damping', p.damping / 100)
    set('diffusion', p.diffusion / 100)
    set('preDelay', p.preDelay)
    this.output.gain.setTargetAtTime((p.amount / 100) * 1.2, t, SMOOTH)
  }

  dispose(): void {
    this.input.disconnect(); this.node.disconnect(); this.output.disconnect()
  }
}
