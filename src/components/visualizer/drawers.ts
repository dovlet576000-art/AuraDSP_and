
const C = { text: 'rgba(255,255,255,0.35)', grid: 'rgba(255,255,255,0.07)', em: 'rgb(52,211,153)', emDeep: 'rgb(6,78,59)', amber: '#fbbf24', red: '#f87171', bg: '13,16,15', row: 'rgba(255,255,255,0.06)', mark: '#fff' }

/** Акцентные цвета холстов следуют теме интерфейса. */
const paletteListeners = new Set<() => void>()
export function setPalette(p: { main: string; deep: string; bg: string; text: string; grid: string; row: string; mark: string }): void {
  C.em = p.main; C.emDeep = p.deep; C.bg = p.bg; C.text = p.text; C.grid = p.grid; C.row = p.row; C.mark = p.mark
  paletteListeners.forEach(f => f())
}
/** Статичные графики (АЧХ) перерисовываются при смене темы. */
export function subscribePalette(cb: () => void): () => void { paletteListeners.add(cb); return () => { paletteListeners.delete(cb) } }
const DB_MIN = -90, DB_RANGE = 80

/** Тонкие вертикальные полосы по краям обложки (реальный спектр). k=0 у обложки — там басы. */
export function drawSideBars(ctx: CanvasRenderingContext2D, w: number, h: number, freq: Float32Array | null, binHz: number, mirror: boolean): void {
  ctx.clearRect(0, 0, w, h)
  const step = 5
  const bars = Math.max(1, Math.floor(w / step))
  const mid = h / 2
  ctx.fillStyle = C.em
  for (let k = 0; k < bars; k++) {
    let norm = 0
    if (freq) {
      const f0 = 40 * Math.pow(9000 / 40, k / bars)
      const f1 = 40 * Math.pow(9000 / 40, (k + 1) / bars)
      const i0 = Math.max(1, Math.floor(f0 / binHz))
      const i1 = Math.min(freq.length - 1, Math.max(i0, Math.ceil(f1 / binHz)))
      let db = -140
      for (let i = i0; i <= i1; i++) if (freq[i] > db) db = freq[i]
      norm = Math.min(Math.max((db - DB_MIN) / DB_RANGE, 0), 1)
    }
    const bh = Math.max(3, norm * h * 0.9)
    const x = mirror ? w - (k + 1) * step + 1 : k * step + 1
    ctx.globalAlpha = 0.25 + 0.75 * norm
    ctx.fillRect(x, mid - bh / 2, 2, bh)
  }
  ctx.globalAlpha = 1
}

// ---------------------------------------------------------------- АЧХ эквалайзера
export const RESP = { padL: 34, padR: 10, padT: 10, padB: 18, fMin: 20, fMax: 20000, minRange: 12, maxRange: 36 }
const respX = (f: number, w: number) => RESP.padL + (Math.log(f / RESP.fMin) / Math.log(RESP.fMax / RESP.fMin)) * (w - RESP.padL - RESP.padR)
const respY = (db: number, range: number, h: number) => RESP.padT + (1 - (db + range) / (2 * range)) * (h - RESP.padT - RESP.padB)
export const respBandX = respX
export const respGainY = respY
/** Обратное преобразование: положение по вертикали → дБ. */
export const respYToDb = (y: number, range: number, h: number): number => (1 - (y - RESP.padT) / (h - RESP.padT - RESP.padB)) * 2 * range - range
/** Масштаб по вертикали: ±12 дБ, а при сложении соседних полос — шире (шаг 6 дБ). */
export function respRange(curveDb: ArrayLike<number>): number {
  let m = 0
  for (let i = 0; i < curveDb.length; i++) m = Math.max(m, Math.abs(curveDb[i]))
  return Math.min(RESP.maxRange, Math.max(RESP.minRange, Math.ceil(m / 6) * 6))
}

/** Кривая АЧХ (curveDb по логарифмической сетке freqs) и маркеры полос (bandFreqs / gains). */
export function drawResponse(ctx: CanvasRenderingContext2D, w: number, h: number, freqs: number[], curveDb: ArrayLike<number>, range: number, bandFreqs: number[], gains: number[], active: number | null, dim: boolean): void {
  ctx.clearRect(0, 0, w, h)
  const right = w - RESP.padR, zero = respY(0, range, h)
  ctx.font = '10px system-ui'
  // горизонтальная сетка по 6 дБ
  ctx.textAlign = 'right'
  for (let db = -range; db <= range; db += 6) {
    const y = respY(db, range, h)
    ctx.fillStyle = db === 0 ? C.text : C.grid; ctx.fillRect(RESP.padL, y, right - RESP.padL, db === 0 ? 1.5 : 1)
    ctx.fillStyle = C.text; ctx.fillText(`${db > 0 ? '+' : ''}${db}`, RESP.padL - 5, y + 3)
  }
  // вертикальная сетка по частотам
  ctx.textAlign = 'center'
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    const x = respX(f, w)
    ctx.fillStyle = C.grid; ctx.fillRect(x, RESP.padT, 1, h - RESP.padT - RESP.padB)
    ctx.fillStyle = C.text; ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x, h - 4)
  }
  ctx.globalAlpha = dim ? 0.35 : 1
  // заливка между кривой и нулём
  const grad = ctx.createLinearGradient(0, RESP.padT, 0, h - RESP.padB)
  grad.addColorStop(0, C.em); grad.addColorStop(0.5, `rgba(${C.bg},0)`); grad.addColorStop(1, C.em)
  ctx.beginPath(); ctx.moveTo(respX(freqs[0], w), zero)
  freqs.forEach((f, i) => ctx.lineTo(respX(f, w), respY(Math.max(-range, Math.min(range, curveDb[i])), range, h)))
  ctx.lineTo(respX(freqs[freqs.length - 1], w), zero); ctx.closePath()
  ctx.globalAlpha = dim ? 0.08 : 0.22; ctx.fillStyle = grad; ctx.fill()
  ctx.globalAlpha = dim ? 0.35 : 1
  ctx.beginPath()
  freqs.forEach((f, i) => { const x = respX(f, w), y = respY(Math.max(-range, Math.min(range, curveDb[i])), range, h); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) })
  ctx.strokeStyle = C.em; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke()
  // маркеры полос: их можно тянуть
  bandFreqs.forEach((f, i) => {
    const x = respX(f, w), y = respY(gains[i] ?? 0, range, h)
    ctx.beginPath(); ctx.arc(x, y, i === active ? 6 : 4, 0, Math.PI * 2)
    ctx.fillStyle = i === active ? C.mark : C.em; ctx.fill()
    ctx.lineWidth = 1.5; ctx.strokeStyle = `rgb(${C.bg})`; ctx.stroke()
  })
  ctx.globalAlpha = 1
}
