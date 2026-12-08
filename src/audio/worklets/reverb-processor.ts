/**
 * AURA FDN Reverb — AudioWorkletProcessor (самодостаточный файл).
 *
 * Алгоритм: pre-delay → входная диффузия (4 all-pass на канал) → FDN 8×8
 * (матрица Хаусхолдера, интерполированные линии задержки, затухание по RT60,
 * демпфирование высоких в петле) → декоррелированный стерео-выход.
 * Параметры: decay (RT60, с), size 0..1, damping 0..1, diffusion 0..1, preDelay (мс).
 */
export {} // файл — модуль (не глобальный скрипт)
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
  constructor()
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void

const N = 8
const BASE_MS = [25.8, 29.6, 33.4, 37.3, 41.1, 45.0, 48.9, 52.9] // взаимно «несоизмеримые» длины
const AP_MS_L = [5.1, 7.9, 11.3, 15.7]
const AP_MS_R = [5.7, 8.7, 12.1, 16.9]
const OUT_L = [1, 1, -1, -1, 1, 1, -1, -1]
const OUT_R = [1, -1, 1, -1, -1, 1, -1, 1]
const OUT_GAIN = 0.55
const IN_GAIN = 0.35

interface Allpass { buf: Float32Array; idx: number }

function readDelay(buf: Float32Array, w: number, len: number): number {
  let r = w - len
  if (r < 0) r += buf.length
  const i = r | 0
  const f = r - i
  const j = i + 1 === buf.length ? 0 : i + 1
  return buf[i] * (1 - f) + buf[j] * f
}

class AuraFdnReverb extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'decay', defaultValue: 2.4, minValue: 0.1, maxValue: 20, automationRate: 'k-rate' },
      { name: 'size', defaultValue: 0.6, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'damping', defaultValue: 0.45, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'diffusion', defaultValue: 0.7, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'preDelay', defaultValue: 24, minValue: 0, maxValue: 250, automationRate: 'k-rate' }
    ]
  }

  private readonly lines: Float32Array[] = []
  private readonly w = new Int32Array(N)
  private readonly len = new Float64Array(N)
  private readonly target = new Float64Array(N)
  private readonly lp = new Float64Array(N)
  private readonly gain = new Float64Array(N)
  private readonly d = new Float64Array(N)
  private readonly fb = new Float64Array(N)
  private readonly pre: Float32Array[]
  private pw = 0
  private preLen = 0
  private readonly ap: Allpass[][]
  private decay = 2.4
  private size = 0.6
  private damping = 0.45
  private diffusion = 0.7
  private preMs = 24
  private first = true

  constructor() {
    super()
    const lineSize = Math.ceil(0.12 * sampleRate) + 4
    for (let i = 0; i < N; i++) this.lines.push(new Float32Array(lineSize))
    const preSize = Math.ceil(0.26 * sampleRate) + 4
    this.pre = [new Float32Array(preSize), new Float32Array(preSize)]
    const mk = (ms: number[]): Allpass[] => ms.map(m => ({ buf: new Float32Array(Math.max(1, Math.round(m * sampleRate / 1000))), idx: 0 }))
    this.ap = [mk(AP_MS_L), mk(AP_MS_R)]
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>): boolean {
    const out = outputs[0]
    if (!out || out.length === 0) return true
    const outL = out[0]
    const outR = out[1] ?? out[0]
    const inp = inputs[0]
    const inL: Float32Array | undefined = inp && inp[0]
    const inR: Float32Array | undefined = (inp && inp[1]) || inL
    const frames = outL.length
    const sr = sampleRate

    // --- цели параметров и сглаживание на уровне блока ---
    const tDecay = params.decay[0], tSize = params.size[0], tDamp = params.damping[0], tDiff = params.diffusion[0], tPre = params.preDelay[0]
    const k = this.first ? 1 : 0.05
    this.decay += (tDecay - this.decay) * k
    this.size += (tSize - this.size) * k
    this.damping += (tDamp - this.damping) * k
    this.diffusion += (tDiff - this.diffusion) * k
    this.preMs += (tPre - this.preMs) * k

    const maxLen = this.lines[0].length - 3
    const scale = 0.4 + 1.6 * this.size
    for (let i = 0; i < N; i++) {
      this.target[i] = Math.min(BASE_MS[i] * scale * sr / 1000, maxLen)
      if (this.first) this.len[i] = this.target[i]
    }
    const preTarget = Math.min(this.preMs * sr / 1000, this.pre[0].length - 3)
    if (this.first) this.preLen = preTarget
    this.first = false

    const fc = 2000 + 16000 * Math.pow(1 - this.damping, 2)
    const a = Math.exp(-2 * Math.PI * fc / sr)
    const apG = 0.75 * this.diffusion
    let mean = 0
    for (let i = 0; i < N; i++) mean += this.len[i]
    mean /= N
    const gp = (sr * this.decay) / (13.8 * mean)
    const c = IN_GAIN * Math.pow(gp, -0.35)
    for (let i = 0; i < N; i++) this.gain[i] = Math.pow(10, -3 * this.len[i] / (sr * this.decay))
    const glide = 1 / (0.15 * sr)

    const { lines, w, len, lp, gain, d, fb, pre, ap } = this
    for (let n = 0; n < frames; n++) {
      // pre-delay (интерполированный)
      const xl0 = inL ? inL[n] : 0
      const xr0 = inR ? inR[n] : 0
      this.preLen += (preTarget - this.preLen) * glide
      pre[0][this.pw] = xl0; pre[1][this.pw] = xr0
      let xl = readDelay(pre[0], this.pw, this.preLen)
      let xr = readDelay(pre[1], this.pw, this.preLen)
      this.pw = this.pw + 1 === pre[0].length ? 0 : this.pw + 1

      // входная диффузия (Schroeder all-pass)
      for (let s = 0; s < 4; s++) {
        const al = ap[0][s], ar = ap[1][s]
        const bl = al.buf[al.idx], wl = xl + apG * bl
        al.buf[al.idx] = wl; al.idx = al.idx + 1 === al.buf.length ? 0 : al.idx + 1
        xl = -apG * wl + bl
        const br = ar.buf[ar.idx], wr = xr + apG * br
        ar.buf[ar.idx] = wr; ar.idx = ar.idx + 1 === ar.buf.length ? 0 : ar.idx + 1
        xr = -apG * wr + br
      }

      // FDN
      let sum = 0
      for (let i = 0; i < N; i++) {
        len[i] += (this.target[i] - len[i]) * glide
        const dv = readDelay(lines[i], w[i], len[i])
        let f = (1 - a) * dv + a * lp[i]
        if (f < 1e-18 && f > -1e-18) f = 0
        lp[i] = f
        d[i] = f
        fb[i] = f * gain[i]
        sum += fb[i]
      }
      const hh = sum * (2 / N)
      let ol = 0, or = 0
      for (let i = 0; i < N; i++) {
        lines[i][w[i]] = fb[i] - hh + ((i & 1) === 0 ? xl : xr) * c
        w[i] = w[i] + 1 === lines[i].length ? 0 : w[i] + 1
        ol += OUT_L[i] * d[i]
        or += OUT_R[i] * d[i]
      }
      outL[n] = ol * OUT_GAIN
      outR[n] = or * OUT_GAIN
    }
    return true
  }
}

registerProcessor('aura-fdn-reverb', AuraFdnReverb)
