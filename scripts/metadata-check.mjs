const { readMetadata } = await import('../src/utils/metadata.ts')
const enc = new TextEncoder()
const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length } return o }
const u32 = n => new Uint8Array([n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255])
const u32le = n => new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255])
const ss = n => new Uint8Array([n >>> 21 & 127, n >>> 14 & 127, n >>> 7 & 127, n & 127])
const jpeg = cat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), new Uint8Array(40).fill(7))
const png = cat(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), new Uint8Array(40).fill(9))
const utf16 = s => { const o = [0xff, 0xfe]; for (const c of s) { const k = c.charCodeAt(0); o.push(k & 255, k >> 8) } return new Uint8Array(o) }
const b = x => new Blob([x])
let fails = 0; const ok = (n, c, i = '') => { console.log(c ? 'OK  ' : 'FAIL', n, i); if (!c) fails++ }

// ID3v2.3: TIT2 UTF-16, TPE1 latin1, APIC jpeg
const f23 = (id, body) => cat(enc.encode(id), u32(body.length), new Uint8Array(2), body)
const apic = cat(new Uint8Array([0]), enc.encode('image/jpeg'), new Uint8Array([0, 3, 0]), jpeg)
const body23 = cat(f23('TIT2', cat(new Uint8Array([1]), utf16('Тишина'))), f23('TPE1', cat(new Uint8Array([0]), enc.encode('Artist'))), f23('APIC', apic), new Uint8Array(20))
const id3v23 = cat(enc.encode('ID3'), new Uint8Array([3, 0, 0]), ss(body23.length), body23, new Uint8Array(100))
let m = await readMetadata(b(id3v23))
ok('ID3v2.3 title(UTF-16)', m.title === 'Тишина', m.title); ok('ID3v2.3 artist', m.artist === 'Artist'); ok('ID3v2.3 cover', m.picture?.mime === 'image/jpeg' && m.picture.data.length === jpeg.length)
// ID3v2.4: syncsafe frame size, UTF-8, png with mime image/png
const f24 = (id, body) => cat(enc.encode(id), ss(body.length), new Uint8Array(2), body)
const apic4 = cat(new Uint8Array([3]), enc.encode('image/png'), new Uint8Array([0, 3]), enc.encode('cover'), new Uint8Array([0]), png)
const body24 = cat(f24('TIT2', cat(new Uint8Array([3]), enc.encode('Привет'))), f24('APIC', apic4))
m = await readMetadata(b(cat(enc.encode('ID3'), new Uint8Array([4, 0, 0]), ss(body24.length), body24)))
ok('ID3v2.4 title(UTF-8)', m.title === 'Привет', m.title); ok('ID3v2.4 cover png', m.picture?.mime === 'image/png' && m.picture.data[0] === 0x89)
// ID3v2.2: PIC
const f22 = (id, body) => cat(enc.encode(id), new Uint8Array([body.length >> 16 & 255, body.length >> 8 & 255, body.length & 255]), body)
const pic22 = cat(new Uint8Array([0]), enc.encode('JPG'), new Uint8Array([3, 0]), jpeg)
const body22 = cat(f22('TT2', cat(new Uint8Array([0]), enc.encode('Old'))), f22('PIC', pic22))
m = await readMetadata(b(cat(enc.encode('ID3'), new Uint8Array([2, 0, 0]), ss(body22.length), body22)))
ok('ID3v2.2 title+cover', m.title === 'Old' && m.picture?.data.length === jpeg.length)
// FLAC
const blk = (type, last, body) => cat(new Uint8Array([(last ? 128 : 0) | type, body.length >> 16 & 255, body.length >> 8 & 255, body.length & 255]), body)
const vc = (() => { const vendor = enc.encode('x'); const c = ['TITLE=Flac Song', 'ARTIST=Flac Artist'].map(s => enc.encode(s)); return cat(u32le(vendor.length), vendor, u32le(c.length), ...c.flatMap(x => [u32le(x.length), x])) })()
const pic = cat(u32(3), u32(9), enc.encode('image/png'), u32(0), u32(0), u32(0), u32(0), u32(0), u32(png.length), png)
m = await readMetadata(b(cat(enc.encode('fLaC'), blk(0, false, new Uint8Array(34)), blk(4, false, vc), blk(6, true, pic), new Uint8Array(50))))
ok('FLAC tags', m.title === 'Flac Song' && m.artist === 'Flac Artist', `${m.title}/${m.artist}`); ok('FLAC cover', m.picture?.mime === 'image/png' && m.picture.data.length === png.length)
// MP4
const atom = (t, ...c) => { const body = cat(...c); return cat(u32(body.length + 8), enc.encode(t), body) }
const dataAtom = (flags, payload) => atom('data', u32(flags), new Uint8Array(4), payload)
const nam = atom('\u00a9nam'.replace('\u00a9', '\u00a9'), dataAtom(1, enc.encode('M4A Song')))
const covr = atom('covr', dataAtom(13, jpeg))
// '©' в latin1 = 0xA9: собираем имя байтами
const namBytes = (() => { const d = dataAtom(1, enc.encode('M4A Song')); return cat(u32(d.length + 8), new Uint8Array([0xa9, 0x6e, 0x61, 0x6d]), d) })()
const artBytes = (() => { const d = dataAtom(1, enc.encode('M4A Artist')); return cat(u32(d.length + 8), new Uint8Array([0xa9, 0x41, 0x52, 0x54]), d) })()
void nam
const ilst = atom('ilst', namBytes, artBytes, covr)
const meta = atom('meta', new Uint8Array(4), ilst)
const moov = atom('moov', atom('mvhd', new Uint8Array(20)), atom('udta', meta))
m = await readMetadata(b(cat(atom('ftyp', enc.encode('M4A '), new Uint8Array(4)), atom('mdat', new Uint8Array(1000)), moov)))
ok('MP4 tags (moov после mdat)', m.title === 'M4A Song' && m.artist === 'M4A Artist', `${m.title}/${m.artist}`); ok('MP4 cover', m.picture?.data.length === jpeg.length)
// ID3v1 и мусор
const v1 = new Uint8Array(128); v1.set(enc.encode('TAG')); v1.set(enc.encode('V1 Title'), 3); v1.set(enc.encode('V1 Artist'), 33)
m = await readMetadata(b(cat(new Uint8Array(500), v1))); ok('ID3v1', m.title === 'V1 Title' && m.artist === 'V1 Artist')
m = await readMetadata(b(new Uint8Array(300).fill(1))); ok('Мусор без тегов', !m.title && !m.picture)
m = await readMetadata(b(id3v23.subarray(0, 60))); ok('Обрезанный файл не падает', true)
console.log(fails ? `провалено: ${fails}` : 'всё ок'); process.exit(fails ? 1 : 0)
