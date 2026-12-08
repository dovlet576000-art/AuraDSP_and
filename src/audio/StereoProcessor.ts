import type { ReverbParams } from '@/types'
import type { EffectSlot } from './AudioGraph'

const SMOOTH = 0.05

/**
 * Stereo Width через Mid/Side: M = (L+R)/2, S = (L−R)/2; L' = M + w·S, R' = M − w·S.
 * 0% — моно, 100% — без изменений, 200% — расширенное поле.
 * Громкость выравнивается (равная мощность для некоррелированных M и S).
 */
export class StereoProcessor implements EffectSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly mid: GainNode
  private readonly side: GainNode
  private readonly nodes: AudioNode[] = []

  constructor(private readonly ctx: BaseAudioContext) {
    const keep = <T extends AudioNode>(n: T): T => { this.nodes.push(n); return n }
    const gain = (v: number) => { const g = keep(ctx.createGain()); g.gain.value = v; return g }
    this.input = keep(ctx.createGain())
    this.input.channelCount = 2
    this.input.channelCountMode = 'explicit'
    this.output = gain(1)
    const split = keep(ctx.createChannelSplitter(2))
    const merge = keep(ctx.createChannelMerger(2))
    this.mid = gain(1)
    this.side = gain(1)
    const sideInv = gain(-1)
    this.input.connect(split)
    split.connect(gain(0.5), 0).connect(this.mid)
    split.connect(gain(0.5), 1).connect(this.mid)
    split.connect(gain(0.5), 0).connect(this.side)
    split.connect(gain(-0.5), 1).connect(this.side)
    this.mid.connect(merge, 0, 0)
    this.mid.connect(merge, 0, 1)
    this.side.connect(merge, 0, 0)
    this.side.connect(sideInv).connect(merge, 0, 1)
    merge.connect(this.output)
  }

  setParams(p: ReverbParams): void {
    const w = p.width / 100
    const comp = 1 / Math.sqrt((1 + w * w) / 2)
    const t = this.ctx.currentTime
    this.mid.gain.setTargetAtTime(comp, t, SMOOTH)
    this.side.gain.setTargetAtTime(w * comp, t, SMOOTH)
  }

  dispose(): void { this.nodes.forEach(n => { try { n.disconnect() } catch { /* уже отключён */ } }) }
}
