/** Каталог залов свёртки: залы-модели + записи из public/ir/manifest.json; загрузка буферов под частоту контекста. */
import { SYNTH_HALLS, synthIr } from './irSynth'
import { sanitizeManifest, type HallEntry, type ManifestResult } from './irManifest'
import { prepareIr, toStereoIr } from './irPrep'

export const SYNTH_ENTRIES: HallEntry[] = SYNTH_HALLS.map(h => ({ id: h.id, name: h.name, kind: 'synthetic', blurb: h.blurb, rt60: h.rt60 }))

const base = (): string => (typeof import.meta !== 'undefined' && (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL) || '/'

/** Читает манифест; любая ошибка (нет файла, не JSON) — просто без записей. */
export async function loadManifest(): Promise<ManifestResult> {
  try {
    const res = await fetch(`${base()}ir/manifest.json`, { cache: 'no-cache' })
    if (!res.ok) return { halls: [], rejected: [] }
    return sanitizeManifest(await res.json(), SYNTH_ENTRIES.map(h => h.id))
  } catch { return { halls: [], rejected: [] } }
}

const bufferCache = new Map<string, AudioBuffer>()
const bytesCache = new Map<string, ArrayBuffer>()

/** Буфер зала с частотой контекста (ConvolverNode не принимает буфер с другой частотой). Результат кэшируется. */
export async function getHallBuffer(ctx: BaseAudioContext, hall: HallEntry): Promise<AudioBuffer> {
  const sr = ctx.sampleRate
  const key = `${hall.id}@${sr}`
  const hit = bufferCache.get(key)
  if (hit) return hit
  let channels: Float32Array[]
  if (hall.kind === 'synthetic') {
    const spec = SYNTH_HALLS.find(h => h.id === hall.id)
    if (!spec) throw new Error('неизвестный зал-модель')
    channels = synthIr(spec, sr)
  } else {
    if (!hall.file) throw new Error('у записи нет файла')
    let bytes = bytesCache.get(hall.file)
    if (!bytes) {
      const res = await fetch(`${base()}ir/${hall.file}`)
      if (!res.ok) throw new Error(`файл ${hall.file} не найден`)
      bytes = await res.arrayBuffer(); bytesCache.set(hall.file, bytes)
    }
    const decoded = await ctx.decodeAudioData(bytes.slice(0)) // декодер сам приводит к частоте контекста
    channels = prepareIr(toStereoIr(Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c))), sr)
  }
  const buf = ctx.createBuffer(2, channels[0].length, sr)
  buf.getChannelData(0).set(channels[0])
  buf.getChannelData(1).set(channels[1])
  bufferCache.set(key, buf)
  return buf
}
