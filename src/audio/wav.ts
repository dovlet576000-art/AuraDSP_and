/** Кодирование WAV (PCM) — без зависимостей, чистая функция, проверяется в Node. */

/** TPDF-дизеринг при снижении разрядности до 16 бит: гасит гранулярный шум квантования. */
const dither = (): number => Math.random() - Math.random()

/**
 * 16 или 24 бита, little-endian, каналы чередуются. Значения за пределами [−1, 1] обрезаются.
 * Для 16 бит добавляется дизеринг (±1 LSB).
 */
export function encodeWavBytes(channels: Float32Array[], sampleRate: number, bits: 16 | 24 = 16): Uint8Array {
  const ch = channels.length
  if (ch < 1) throw new Error('Нет аудиоданных')
  const frames = channels[0].length
  const bytes = bits / 8
  const dataSize = frames * ch * bytes
  const out = new Uint8Array(44 + dataSize)
  const v = new DataView(out.buffer)
  const tag = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  tag(0, 'RIFF'); v.setUint32(4, 36 + dataSize, true); tag(8, 'WAVE')
  tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true)
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * ch * bytes, true)
  v.setUint16(32, ch * bytes, true); v.setUint16(34, bits, true)
  tag(36, 'data'); v.setUint32(40, dataSize, true)
  let o = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < ch; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]))
      if (bits === 16) {
        const q = Math.max(-32768, Math.min(32767, Math.round(x * 32767 + dither())))
        v.setInt16(o, q, true); o += 2
      } else {
        const q = Math.max(-8388608, Math.min(8388607, Math.round(x * 8388607)))
        v.setUint8(o, q & 255); v.setUint8(o + 1, (q >> 8) & 255); v.setUint8(o + 2, (q >> 16) & 255); o += 3
      }
    }
  }
  return out
}

export function encodeWav(channels: Float32Array[], sampleRate: number, bits: 16 | 24 = 16): Blob {
  return new Blob([encodeWavBytes(channels, sampleRate, bits) as BlobPart], { type: 'audio/wav' })
}
