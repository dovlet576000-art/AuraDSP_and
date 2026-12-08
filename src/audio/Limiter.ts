import type { EffectSlot } from './AudioGraph'
import workletUrl from './worklets/limiter-processor.ts?worker&url'

export const loadLimiterWorklet = (ctx: BaseAudioContext): Promise<void> => ctx.audioWorklet.addModule(workletUrl)

/** Brickwall-лимитер на AudioWorklet (потолок −0.1 дБFS, lookahead 1 мс, release 150 мс). */
export class Limiter implements EffectSlot {
  readonly input: AudioWorkletNode
  readonly output: AudioWorkletNode
  private gr = 0

  constructor(ctx: BaseAudioContext) {
    const node = new AudioWorkletNode(ctx, 'aura-brickwall-limiter', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit',
      parameterData: { ceiling: -0.1, release: 0.15 }
    })
    node.port.onmessage = (e: MessageEvent<{ reduction?: number }>) => { if (typeof e.data?.reduction === 'number') this.gr = e.data.reduction }
    this.input = node
    this.output = node
  }

  /** Подавление усиления за последние ~50 мс, дБ (≤ 0). */
  get reduction(): number { return this.gr }

  dispose(): void { this.input.port.onmessage = null; this.input.disconnect() }
}
