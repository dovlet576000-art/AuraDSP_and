/** Буфер на обычном ArrayBuffer: новые версии TypeScript не принимают Float32Array<ArrayBufferLike> в методах AnalyserNode. */
const f32 = (n: number) => new Float32Array(new ArrayBuffer(n * 4))

/** Спектр реального выходного сигнала (после лимитера и громкости) — для полос у обложки. */
export class AudioAnalyzer {
  readonly binHz: number
  private readonly mono: AnalyserNode
  private readonly freq: ReturnType<typeof f32>

  constructor(ctx: AudioContext, private readonly source: AudioNode) {
    this.mono = ctx.createAnalyser()
    this.mono.fftSize = 2048
    this.mono.smoothingTimeConstant = 0.82
    this.mono.minDecibels = -90
    this.mono.maxDecibels = -10
    source.connect(this.mono)
    this.binHz = ctx.sampleRate / this.mono.fftSize
    this.freq = f32(this.mono.frequencyBinCount)
  }

  /** Спектр в дБ (−∞ для тишины). Массив переиспользуется. */
  readSpectrum(): Float32Array { this.mono.getFloatFrequencyData(this.freq); return this.freq }

  dispose(): void {
    try { this.mono.disconnect() } catch { /* уже отключён */ }
    try { this.source.disconnect(this.mono) } catch { /* граф уже разобран */ }
  }
}
