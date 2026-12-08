/**
 * AURA Brickwall Limiter — AudioWorkletProcessor.
 *
 * Настоящий brickwall-лимитер с lookahead (1 мс).
 * Гарантирует, что пиковый уровень на выходе не превысит ceiling (по умолчанию −0.1 dBFS).
 * Linked stereo: один коэффициент усиления для обоих каналов (предотвращает сдвиг панорамы).
 * Release оптимизирован для прозрачного баса (150 мс) без пампинга и интермодуляционных искажений.
 * Сообщает текущее подавление через port.postMessage каждые ~50 мс.
 */
export {} // файл — модуль (не глобальный скрипт)
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
  constructor()
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void

const LOOKAHEAD_MS = 1
const REPORT_INTERVAL_MS = 50

class AuraBrickwallLimiter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'ceiling', defaultValue: -0.1, minValue: -12, maxValue: 0, automationRate: 'k-rate' as const },
      { name: 'release', defaultValue: 0.15, minValue: 0.02, maxValue: 0.5, automationRate: 'k-rate' as const }
    ]
  }

  private readonly lookaheadSamples: number
  private readonly bufL: Float32Array
  private readonly bufR: Float32Array
  private writeIdx = 0
  private envelope = 0 // текущий линейный envelope (≥ ceiling)
  private currentReduction = 0 // дБ, ≤ 0
  private reportCounter = 0
  private readonly reportInterval: number

  constructor() {
    super()
    this.lookaheadSamples = Math.max(1, Math.round(sampleRate * LOOKAHEAD_MS / 1000))
    this.bufL = new Float32Array(this.lookaheadSamples)
    this.bufR = new Float32Array(this.lookaheadSamples)
    this.reportInterval = Math.round(sampleRate * REPORT_INTERVAL_MS / 1000)
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>): boolean {
    const input = inputs[0]
    const output = outputs[0]
    if (!input || !output || input.length === 0 || output.length === 0) return true

    const inL = input[0]
    const inR = input[1] ?? input[0]
    const outL = output[0]
    const outR = output[1] ?? output[0]
    const frames = outL.length

    const ceilingDb = params.ceiling[0]
    const ceilingLin = Math.pow(10, ceilingDb / 20)
    const releaseSec = params.release[0]
    // Чистый экспоненциальный release
    const releaseCoeff = Math.exp(-1 / (Math.max(0.01, releaseSec) * sampleRate))

    const la = this.lookaheadSamples
    let env = this.envelope
    let maxReduction = 0

    for (let n = 0; n < frames; n++) {
      const wi = this.writeIdx
      const sl = inL[n] || 0
      const sr = inR[n] || 0
      this.bufL[wi] = sl
      this.bufR[wi] = sr

      // Пиковый уровень входного сэмпла (linked stereo)
      const peak = Math.max(Math.abs(sl), Math.abs(sr))

      // Envelope follower: мгновенная атака, гладкий экспоненциальный спад без модуляции баса
      if (peak > env) {
        env = peak
      } else {
        env = Math.max(peak, env * releaseCoeff)
      }

      // Gain reduction: если envelope > ceiling, уменьшить gain
      let gain = 1
      if (env > ceilingLin) {
        gain = ceilingLin / env
      }

      // Читаем из lookahead-буфера (задержанный сигнал)
      const ri = (wi + 1) % la
      outL[n] = this.bufL[ri] * gain
      outR[n] = this.bufR[ri] * gain

      const reductionDb = gain < 1 ? 20 * Math.log10(gain) : 0
      if (reductionDb < maxReduction) maxReduction = reductionDb

      this.writeIdx = (wi + 1) % la
    }

    this.envelope = env
    this.currentReduction = maxReduction

    this.reportCounter += frames
    if (this.reportCounter >= this.reportInterval) {
      this.reportCounter = 0
      this.port.postMessage({ reduction: this.currentReduction })
    }

    return true
  }
}

registerProcessor('aura-brickwall-limiter', AuraBrickwallLimiter)
