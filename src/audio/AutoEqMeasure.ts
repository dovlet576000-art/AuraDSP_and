import { bandLevelsDb } from './autoEqMath'

/**
 * Измерение комнаты для Авто-EQ: розовый шум в колонки → микрофон → усреднённый спектр в полосах эквалайзера.
 * Используется отдельный AudioContext: шум идёт напрямую на выход, минуя эквалайзер и эффекты плеера,
 * поэтому результат — «чистая» АЧХ колонок и комнаты, а новые гейны применяются поверх нулевого эквалайзера.
 */
export type MeasureErrorCode = 'unsupported' | 'denied' | 'nomic' | 'quiet' | 'clipping' | 'aborted' | 'failed'
export class MeasureError extends Error {
  readonly code: MeasureErrorCode
  constructor(code: MeasureErrorCode, message: string) { super(message); this.code = code }
}

export type MeasurePhase = 'prepare' | 'floor' | 'noise'
export interface MeasureProgress { phase: MeasurePhase; /** 0…1 по всей процедуре */ fraction: number; /** уровень микрофона, дБFS */ micDb: number }
export interface MeasureResult {
  /** уровни полос с шумом, дБ (относительные) */
  levels: number[]
  /** уровни полос в тишине, дБ (тот же масштаб) */
  floor: number[]
  /** пик сигнала микрофона во время шума, 0…1 */
  peak: number
  /** средний уровень микрофона во время шума, дБFS */
  micDb: number
}

export const FLOOR_S = 1.5 // запись тишины
export const SETTLE_S = 0.8 // ожидание, пока шум дойдёт до микрофона и установится
export const NOISE_S = 8 // усреднение шума
export const NOISE_LEVEL = 0.22 // амплитуда шума (≈ −13 дБFS по пику): достаточно для измерения и не режет слух
const FFT = 8192
const POLL_MS = 60
const MIN_MIC_DB = -62 // тише — микрофон почти не слышит колонки
const MAX_PEAK = 0.97 // выше — клиппинг микрофона, спектр искажён

/** Розовый шум (фильтр Пола Келлета), нормированный по пику, детерминированный (ГПСЧ с зерном). */
export function pinkNoise(length: number, seed = 12345) { // тип выводится как Float32Array<ArrayBuffer>: copyToChannel не принимает SharedArrayBuffer
  let s = seed >>> 0
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 * 2 - 1 }
  const out = new Float32Array(new ArrayBuffer(length * 4))
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, peak = 1e-9
  for (let i = 0; i < length; i++) {
    const w = rnd()
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
    const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362
    b6 = w * 0.115926
    out[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v)
  }
  for (let i = 0; i < length; i++) out[i] /= peak
  return out
}

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((res, rej) => {
  if (signal.aborted) return rej(new MeasureError('aborted', 'Измерение отменено'))
  const t = setTimeout(() => { signal.removeEventListener('abort', onAbort); res() }, ms)
  const onAbort = () => { clearTimeout(t); rej(new MeasureError('aborted', 'Измерение отменено')) }
  signal.addEventListener('abort', onAbort, { once: true })
})

export function micSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== 'undefined'
}

/** Полная процедура измерения. Отмена — через signal; ресурсы (микрофон, контекст) освобождаются всегда. */
export async function measureRoom(onProgress: (p: MeasureProgress) => void, signal: AbortSignal): Promise<MeasureResult> {
  if (!micSupported()) throw new MeasureError('unsupported', 'Микрофон недоступен: нужен https или localhost и современный браузер')
  let stream: MediaStream | null = null
  let ctx: AudioContext | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let src: AudioBufferSourceNode | null = null
  try {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
      })
    } catch (e) {
      const name = (e as { name?: string })?.name
      if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new MeasureError('nomic', 'Микрофон не найден')
      throw new MeasureError('denied', 'Нет доступа к микрофону: разрешите его в настройках браузера')
    }
    if (signal.aborted) throw new MeasureError('aborted', 'Измерение отменено')
    ctx = new AudioContext({ latencyHint: 'interactive' })
    await ctx.resume()

    const analyser = ctx.createAnalyser()
    analyser.fftSize = FFT
    analyser.smoothingTimeConstant = 0
    ctx.createMediaStreamSource(stream).connect(analyser) // без подключения к выходу: иначе обратная связь
    const spec = new Float32Array(analyser.frequencyBinCount)
    const wave = new Float32Array(FFT)
    const binHz = ctx.sampleRate / FFT

    // Шум готовим заранее, чтобы запуск был мгновенным
    const noise = pinkNoise(Math.round(ctx.sampleRate * 6))
    const buf = ctx.createBuffer(1, noise.length, ctx.sampleRate)
    buf.copyToChannel(noise, 0)
    const gain = ctx.createGain(); gain.gain.value = 0
    gain.connect(ctx.destination)

    const total = FLOOR_S + SETTLE_S + NOISE_S
    const t0 = performance.now()
    let phase: MeasurePhase = 'floor'
    const floorPow = new Float64Array(spec.length); let floorN = 0
    const noisePow = new Float64Array(spec.length); let noiseN = 0
    let peak = 0, sq = 0, sqN = 0
    let micDb = -120

    timer = setInterval(() => {
      const t = (performance.now() - t0) / 1000
      analyser.getFloatTimeDomainData(wave)
      let p = 0, e = 0
      for (let i = 0; i < wave.length; i++) { const a = Math.abs(wave[i]); if (a > p) p = a; e += wave[i] * wave[i] }
      micDb = 10 * Math.log10(e / wave.length + 1e-12)
      const collecting = t >= FLOOR_S && t < FLOOR_S + SETTLE_S ? false : true
      if (phase === 'floor') {
        analyser.getFloatFrequencyData(spec)
        for (let k = 0; k < spec.length; k++) floorPow[k] += Math.pow(10, spec[k] / 10)
        floorN++
      } else if (phase === 'noise' && collecting) {
        analyser.getFloatFrequencyData(spec)
        for (let k = 0; k < spec.length; k++) noisePow[k] += Math.pow(10, spec[k] / 10)
        noiseN++
        if (p > peak) peak = p
        sq += e / wave.length; sqN++
      }
      onProgress({ phase: t < FLOOR_S ? 'floor' : 'noise', fraction: Math.min(t / total, 1), micDb })
    }, POLL_MS)

    onProgress({ phase: 'prepare', fraction: 0, micDb: -120 })
    await sleep(FLOOR_S * 1000, signal)
    phase = 'noise'
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(gain)
    src.start()
    gain.gain.setTargetAtTime(NOISE_LEVEL, ctx.currentTime, 0.08)
    // тишина закончилась, ждём установления и набираем шум — условие по времени проверяет сам таймер
    await sleep((SETTLE_S + NOISE_S) * 1000, signal)

    if (floorN < 5 || noiseN < 20) throw new MeasureError('failed', 'Не удалось набрать данные: вкладка была в фоне. Повторите измерение')
    for (let k = 0; k < floorPow.length; k++) floorPow[k] /= floorN
    for (let k = 0; k < noisePow.length; k++) noisePow[k] /= noiseN
    const meanDb = 10 * Math.log10(sq / Math.max(sqN, 1) + 1e-12)
    if (peak >= MAX_PEAK) throw new MeasureError('clipping', 'Микрофон перегружен: убавьте громкость колонок или отодвиньте микрофон')
    if (meanDb < MIN_MIC_DB) throw new MeasureError('quiet', 'Микрофон почти не слышит колонки: прибавьте громкость системы или поднесите микрофон ближе')
    return { levels: bandLevelsDb(noisePow, binHz), floor: bandLevelsDb(floorPow, binHz), peak, micDb: meanDb }
  } catch (e) {
    if (e instanceof MeasureError) throw e
    throw new MeasureError('failed', 'Измерение не удалось: ' + ((e as Error)?.message ?? 'неизвестная ошибка'))
  } finally {
    if (timer) clearInterval(timer)
    try { src?.stop() } catch { /* уже остановлен */ }
    stream?.getTracks().forEach(t => t.stop())
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => { /* уже закрыт */ })
  }
}
