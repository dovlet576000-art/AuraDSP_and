/**
 * Выравнивание громкости при сравнении «DSP вкл / выкл».
 * Обработанный звук обычно громче, а ухо принимает громкость за качество. Здесь измеряется средняя мощность
 * исходного и обработанного сигналов (отдельно L и R, чтобы расширение стереополя не искажало результат),
 * и обработанный путь приглушается (или слегка подтягивается) до равной громкости.
 */

/** Накопление и сглаживание измерений. Чистая логика — проверяется в Node. */
export class LoudnessTracker {
  private raw = 0
  private proc = 0
  private seen = 0
  private tau: number
  private gate: number

  constructor(tau = 3, gate = 1e-6) { this.tau = tau; this.gate = gate }

  /** rawPower/procPower — средний квадрат отсчётов; dt — интервал между измерениями, с. Тишина игнорируется. */
  push(rawPower: number, procPower: number, dt: number): void {
    if (!(rawPower > this.gate) || !(procPower > this.gate * 0.01)) return
    if (this.seen === 0) { this.raw = rawPower; this.proc = procPower }
    else {
      const a = 1 - Math.exp(-dt / this.tau)
      this.raw += a * (rawPower - this.raw)
      this.proc += a * (procPower - this.proc)
    }
    this.seen += dt
  }

  get ready(): boolean { return this.seen >= 1.5 }

  /** На сколько дБ изменить усиление обработанного пути (0, пока данных мало). */
  compensationDb(minDb = -12, maxDb = 3): number {
    if (!this.ready || this.proc <= 0) return 0
    return Math.min(Math.max(10 * Math.log10(this.raw / this.proc), minDb), maxDb)
  }

  reset(): void { this.raw = 0; this.proc = 0; this.seen = 0 }
}

const f32 = (n: number) => new Float32Array(new ArrayBuffer(n * 4))
const INTERVAL_MS = 250

/** Средняя мощность стереосигнала: пара анализаторов L/R. */
class StereoMeter {
  private left: AnalyserNode
  private right: AnalyserNode
  private splitter: ChannelSplitterNode
  private bufL = f32(1024)
  private bufR = f32(1024)

  constructor(ctx: AudioContext, source: AudioNode) {
    this.splitter = ctx.createChannelSplitter(2)
    this.left = ctx.createAnalyser(); this.right = ctx.createAnalyser()
    this.left.fftSize = 1024; this.right.fftSize = 1024
    source.connect(this.splitter)
    this.splitter.connect(this.left, 0)
    this.splitter.connect(this.right, 1)
  }

  power(): number {
    this.left.getFloatTimeDomainData(this.bufL)
    this.right.getFloatTimeDomainData(this.bufR)
    let a = 0, b = 0
    for (let i = 0; i < this.bufL.length; i++) { a += this.bufL[i] * this.bufL[i]; b += this.bufR[i] * this.bufR[i] }
    return (a + b) / (2 * this.bufL.length)
  }

  dispose(): void {
    for (const n of [this.left, this.right, this.splitter]) { try { n.disconnect() } catch { /* уже отключён */ } }
  }
}

export class LoudnessMatcher {
  enabled = true
  private rawMeter: StereoMeter
  private procMeter: StereoMeter
  private tracker = new LoudnessTracker()
  private apply: (db: number) => void
  private timer = 0
  private last = 0

  constructor(ctx: AudioContext, raw: AudioNode, proc: AudioNode, apply: (db: number) => void) {
    this.rawMeter = new StereoMeter(ctx, raw)
    this.procMeter = new StereoMeter(ctx, proc)
    this.apply = apply
  }

  get currentDb(): number { return this.last }

  start(): void { if (!this.timer) this.timer = window.setInterval(() => this.tick(), INTERVAL_MS) }

  private tick(): void {
    this.tracker.push(this.rawMeter.power(), this.procMeter.power(), INTERVAL_MS / 1000)
    const db = this.enabled ? this.tracker.compensationDb() : 0
    if (Math.abs(db - this.last) > 0.05) { this.last = db; this.apply(db) }
  }

  dispose(): void {
    if (this.timer) { window.clearInterval(this.timer); this.timer = 0 }
    this.rawMeter.dispose(); this.procMeter.dispose()
  }
}
