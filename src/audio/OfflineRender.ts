/**
 * Офлайн-рендер: пропускает трек через ту же цепочку AURA DSP (эквалайзер, ранние отражения,
 * реверберация или свёртка с залом, стерео, виртуализация, лимитер), что и при прослушивании, но быстрее реального времени.
 */
import { AudioGraph } from './AudioGraph'
import { Limiter, loadLimiterWorklet } from './Limiter'
import { EarlyReflections } from './EarlyReflections'
import { StereoProcessor } from './StereoProcessor'
import { Equalizer } from './Equalizer'
import { ReverbProcessor, loadReverbWorklet } from './ReverbProcessor'
import { ConvolutionReverb } from './ConvolutionReverb'
import { Virtualizer } from './Virtualizer'
import { Enhancer } from './Enhancer'
import { getHallBuffer } from './halls'
import type { HallEntry, SpaceMode } from './irManifest'
import type { VirtMode } from './virtMath'
import type { ReverbParams } from '@/types'

const LEAD = 0.5 // с тишины перед треком: параметры эффектов успевают установиться, потом отрезается
const MAX_TAIL = 12 // с, предел хвоста реверберации
const END_FADE = 0.25 // с, закрывает обрыв хвоста

export interface RenderJob {
  buffer: AudioBuffer
  dsp: boolean
  params: ReverbParams
  eq: number[]
  inputGainDb: number
  spaceMode: SpaceMode
  hall: HallEntry | null
  virtMode: VirtMode
  virtAmount: number
  enhProcess: number
  enhContour: number
  /** Компенсация громкости обработанного пути, дБ (как на слух при включённом выравнивании) */
  compensationDb: number
  onProgress?: (p: number) => void
}
export interface RenderResult { channels: Float32Array[]; sampleRate: number; warnings: string[] }

export async function renderProcessed(job: RenderJob): Promise<RenderResult> {
  const { buffer, dsp, params } = job
  const sr = buffer.sampleRate
  const warnings: string[] = []
  const useConv = dsp && job.spaceMode === 'conv' && job.hall !== null
  let hallBuf: AudioBuffer | null = null
  if (useConv && job.hall) {
    try { hallBuf = await getHallBuffer(new OfflineAudioContext(2, 1, sr), job.hall) } catch { warnings.push('зал свёртки') }
  }
  const tailSec = useConv ? (hallBuf?.duration ?? 0) : params.decay
  const tail = dsp ? Math.min(tailSec + 1 + params.preDelay / 1000, MAX_TAIL) : 0
  const total = LEAD + buffer.duration + tail
  const frames = Math.ceil(total * sr)
  const ctx = new OfflineAudioContext(2, frames, sr)

  const graph = new AudioGraph(ctx, { volume: 1, dsp, inputGainDb: job.inputGainDb, wetDry: params.wetDry / 100 })
  graph.setCompensationDb(dsp ? job.compensationDb : 0, true)
  const stereo = new StereoProcessor(ctx); stereo.setParams(params); graph.setSlot('stereo', stereo)
  const enh = new Enhancer(ctx); enh.set(job.enhProcess, job.enhContour, true); graph.setSlot('enhancer', enh)
  const eq = new Equalizer(ctx); eq.setGains(job.eq); graph.setSlot('equalizer', eq)
  const er = new EarlyReflections(ctx); er.setParams(params); graph.setSlot('earlyReflections', er)
  if (dsp && job.virtMode !== 'off') { const vz = new Virtualizer(ctx); vz.set(job.virtMode, job.virtAmount, true); graph.setSlot('virtualizer', vz) }
  graph.setWetDry(params.wetDry / 100, true)
  if (useConv && hallBuf) { const cv = new ConvolutionReverb(ctx); cv.setParams(params); cv.setBuffer(hallBuf, true); graph.setSlot('reverb', cv) }

  if (ctx.audioWorklet) {
    try { await loadLimiterWorklet(ctx); graph.setSlot('limiter', new Limiter(ctx)) } catch { warnings.push('лимитер (использован запасной)') }
    if (dsp && !useConv) {
      try { await loadReverbWorklet(ctx); const rv = new ReverbProcessor(ctx); rv.setParams(params); graph.setSlot('reverb', rv) } catch { warnings.push('реверберация') }
    }
  } else if (dsp && !useConv) warnings.push('реверберация')

  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.connect(graph.input)
  src.start(LEAD)

  // прогресс: офлайн-контекст сам его не сообщает, поэтому ставим паузы через равные промежутки
  if (job.onProgress) {
    const steps = Math.min(40, Math.max(1, Math.floor(total / 3)))
    for (let i = 1; i < steps; i++) {
      const at = Math.floor((total * i / steps) * sr / 128) * 128 / sr
      ctx.suspend(at).then(() => { job.onProgress?.(i / steps); return ctx.resume() }).catch(() => undefined)
    }
  }
  const rendered = await ctx.startRendering()
  job.onProgress?.(1)
  graph.dispose()

  const from = Math.round(LEAD * sr)
  const channels = [0, 1].map(c => rendered.getChannelData(c).slice(from))
  const n = Math.min(Math.round(END_FADE * sr), channels[0].length)
  for (const ch of channels) for (let i = 0; i < n; i++) ch[ch.length - 1 - i] *= i / n
  return { channels, sampleRate: sr, warnings }
}
