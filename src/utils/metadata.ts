/** Чтение тегов (название, исполнитель, обложка) из MP3 (ID3v2/v1), FLAC и MP4/M4A. Без зависимостей. */
export interface Picture { mime: string; data: Uint8Array }
export interface Metadata { title?: string; artist?: string; picture?: Picture }

const MAX_TAG = 24 * 1024 * 1024

const bytes = async (b: Blob, start: number, len: number): Promise<Uint8Array> => new Uint8Array(await b.slice(start, start + len).arrayBuffer())
const latin1 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s }
const be32 = (b: Uint8Array, o: number): number => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
const be24 = (b: Uint8Array, o: number): number => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2]
const le32 = (b: Uint8Array, o: number): number => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const syncsafe = (b: Uint8Array, o: number): number => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f)

function sniff(d: Uint8Array, fallback: string): string {
  if (d[0] === 0xff && d[1] === 0xd8) return 'image/jpeg'
  if (d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) return 'image/png'
  if (d[0] === 0x47 && d[1] === 0x49 && d[2] === 0x46) return 'image/gif'
  if (d[0] === 0x52 && d[1] === 0x49 && d[2] === 0x46 && d[3] === 0x46) return 'image/webp'
  return /^image\//.test(fallback) ? fallback : 'image/jpeg'
}

function decode8Bit(b: Uint8Array): string {
  let cyrillic = 0, high = 0
  for (let i = 0; i < b.length; i++) {
    const c = b[i]
    if (c === 0) break
    if ((c >= 0xc0 && c <= 0xff) || c === 0xa8 || c === 0xb8) cyrillic++
    if (c >= 0x80) high++
  }
  if (high > 0 && cyrillic / high >= 0.6) {
    try { return new TextDecoder('windows-1251').decode(b) } catch { /* fallback */ }
  }
  return latin1(b)
}

function decodeText(b: Uint8Array, enc: number): string {
  let s: string
  if (enc === 1) {
    if (b[0] === 0xff && b[1] === 0xfe) s = new TextDecoder('utf-16le').decode(b.subarray(2))
    else if (b[0] === 0xfe && b[1] === 0xff) s = new TextDecoder('utf-16be').decode(b.subarray(2))
    else s = new TextDecoder('utf-16le').decode(b)
  } else if (enc === 2) s = new TextDecoder('utf-16be').decode(b)
  else if (enc === 3) s = new TextDecoder('utf-8').decode(b)
  else s = decode8Bit(b)
  return s.split('\0')[0].trim()
}

function id3Picture(body: Uint8Array, v22: boolean): Picture | undefined {
  const enc = body[0]
  let p = 1
  let mime = 'image/jpeg'
  if (v22) { mime = latin1(body.subarray(1, 4)) === 'PNG' ? 'image/png' : 'image/jpeg'; p = 4 }
  else { const e = body.indexOf(0, p); if (e < 0) return undefined; mime = latin1(body.subarray(p, e)); p = e + 1 }
  p += 1 // тип картинки
  if (enc === 0 || enc === 3) { const e = body.indexOf(0, p); if (e < 0) return undefined; p = e + 1 }
  else { let i = p; while (i + 1 < body.length && !(body[i] === 0 && body[i + 1] === 0)) i += 2; p = i + 2 }
  const data = body.slice(p)
  return data.length > 16 ? { mime: sniff(data, mime), data } : undefined
}

async function readId3(file: Blob): Promise<Metadata | null> {
  const head = await bytes(file, 0, 10)
  if (latin1(head.subarray(0, 3)) !== 'ID3') return null
  const ver = head[3]
  if (ver < 2 || ver > 4) return null
  const size = syncsafe(head, 6)
  if (size > MAX_TAG) return null
  const tag = await bytes(file, 10, size)
  let pos = 0
  if ((head[5] & 0x40) && ver >= 3) pos = ver === 4 ? syncsafe(tag, 0) : be32(tag, 0) + 4
  const idLen = ver === 2 ? 3 : 4, hdr = ver === 2 ? 6 : 10
  const meta: Metadata = {}
  while (pos + hdr <= tag.length) {
    const id = latin1(tag.subarray(pos, pos + idLen))
    if (tag[pos] === 0) break
    const fs = ver === 2 ? be24(tag, pos + 3) : ver === 4 ? syncsafe(tag, pos + 4) : be32(tag, pos + 4)
    const start = pos + hdr, end = start + fs
    if (fs <= 0 || end > tag.length) break
    const body = tag.subarray(start, end)
    if (id === 'TIT2' || id === 'TT2') meta.title ||= decodeText(body.subarray(1), body[0])
    else if (id === 'TPE1' || id === 'TP1') meta.artist ||= decodeText(body.subarray(1), body[0])
    else if ((id === 'APIC' || id === 'PIC') && !meta.picture) meta.picture = id3Picture(body, ver === 2)
    pos = end
  }
  return meta
}

async function readId3v1(file: Blob): Promise<Metadata | null> {
  if (file.size < 128) return null
  const t = await bytes(file, file.size - 128, 128)
  if (latin1(t.subarray(0, 3)) !== 'TAG') return null
  const clean = (b: Uint8Array) => decode8Bit(b).split('\0')[0].trim()
  const title = clean(t.subarray(3, 33)), artist = clean(t.subarray(33, 63))
  return title || artist ? { title, artist } : null
}

async function readFlac(file: Blob): Promise<Metadata | null> {
  if (latin1(await bytes(file, 0, 4)) !== 'fLaC') return null
  const meta: Metadata = {}
  let pos = 4
  for (let n = 0; n < 128; n++) {
    const h = await bytes(file, pos, 4)
    if (h.length < 4) break
    const last = (h[0] & 0x80) !== 0, type = h[0] & 0x7f, len = be24(h, 1)
    pos += 4
    if (type === 4 && len < 4 * 1024 * 1024) {
      const b = await bytes(file, pos, len)
      let p = 4 + le32(b, 0)
      const count = le32(b, p); p += 4
      for (let i = 0; i < count && p + 4 <= b.length; i++) {
        const l = le32(b, p); p += 4
        const s = new TextDecoder().decode(b.subarray(p, p + l)); p += l
        const eq = s.indexOf('=')
        if (eq < 0) continue
        const key = s.slice(0, eq).toUpperCase(), val = s.slice(eq + 1).trim()
        if (key === 'TITLE') meta.title ||= val
        else if (key === 'ARTIST') meta.artist ||= val
      }
    } else if (type === 6 && len < MAX_TAG) {
      const b = await bytes(file, pos, len)
      const picType = be32(b, 0)
      const mlen = be32(b, 4)
      const mime = latin1(b.subarray(8, 8 + mlen))
      let p = 8 + mlen
      p += 4 + be32(b, p) // описание
      p += 16 // ширина, высота, глубина, цвета
      const dlen = be32(b, p); p += 4
      const data = b.slice(p, p + dlen)
      if (data.length > 16 && (!meta.picture || picType === 3)) meta.picture = { mime: sniff(data, mime), data }
    }
    pos += len
    if (last) break
  }
  return meta
}

function* atoms(b: Uint8Array, start: number, end: number): Generator<{ type: string; start: number; end: number }> {
  let p = start
  while (p + 8 <= end) {
    let size = be32(b, p)
    const type = latin1(b.subarray(p + 4, p + 8))
    let h = 8
    if (size === 1) { size = be32(b, p + 12); h = 16 } else if (size === 0) size = end - p
    if (size < h || p + size > end) break
    yield { type, start: p + h, end: p + size }
    p += size
  }
}
const child = (b: Uint8Array, start: number, end: number, type: string) => { for (const a of atoms(b, start, end)) if (a.type === type) return a; return null }

async function readMp4(file: Blob): Promise<Metadata | null> {
  if (latin1((await bytes(file, 0, 12)).subarray(4, 8)) !== 'ftyp') return null
  let pos = 0
  while (pos + 8 <= file.size) {
    const h = await bytes(file, pos, 16)
    let size = be32(h, 0), hl = 8
    const type = latin1(h.subarray(4, 8))
    if (size === 1) { size = be32(h, 12); hl = 16 } else if (size === 0) size = file.size - pos
    if (size < hl) break
    if (type === 'moov' && size < MAX_TAG) {
      const b = await bytes(file, pos + hl, size - hl)
      const udta = child(b, 0, b.length, 'udta'), meta = udta && child(b, udta.start, udta.end, 'meta')
      const ilst = meta && child(b, meta.start + 4, meta.end, 'ilst')
      if (!ilst) return null
      const out: Metadata = {}
      for (const item of atoms(b, ilst.start, ilst.end)) {
        const d = child(b, item.start, item.end, 'data')
        if (!d) continue
        const payload = b.subarray(d.start + 8, d.end)
        if (item.type === '\u00a9nam') out.title ||= new TextDecoder().decode(payload).trim()
        else if (item.type === '\u00a9ART' || item.type === 'aART') out.artist ||= new TextDecoder().decode(payload).trim()
        else if (item.type === 'covr' && payload.length > 16 && !out.picture) out.picture = { mime: sniff(payload, 'image/jpeg'), data: payload.slice() }
      }
      return out
    }
    pos += size
  }
  return null
}

/** Читает теги; никогда не бросает исключение (при ошибке возвращает пустой результат). */
export async function readMetadata(file: Blob): Promise<Metadata> {
  for (const reader of [readId3, readFlac, readMp4]) {
    try { const m = await reader(file); if (m) { if (!m.title && !m.artist && reader === readId3) break; return m } } catch { /* пробуем следующий формат */ }
  }
  try { const m = await readId3v1(file); if (m) return m } catch { /* нет тегов */ }
  return {}
}

/** Длительность через HTMLAudioElement — без полного декодирования файла в память. */
export function probeDuration(file: Blob, timeoutMs = 10000): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const a = new Audio()
    a.preload = 'metadata'
    const done = (fn: () => void) => {
      window.clearTimeout(timer)
      a.onloadedmetadata = null; a.onerror = null
      a.removeAttribute('src'); a.load(); URL.revokeObjectURL(url)
      fn()
    }
    const timer = window.setTimeout(() => done(() => reject(new Error('timeout'))), timeoutMs)
    a.onloadedmetadata = () => done(() => resolve(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null))
    a.onerror = () => done(() => reject(new Error('unsupported')))
    a.src = url
  })
}
