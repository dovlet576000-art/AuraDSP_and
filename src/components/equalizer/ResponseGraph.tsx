import { useEffect, useMemo, useRef, useState } from 'react'
import { EQ_BANDS, EQ_MAX_DB, EQ_MIN_DB, bandLabel } from '@/audio/params'
import { eqResponseDb, logFreqs } from '@/audio/eqResponse'
import { drawResponse, respBandX, respGainY, respRange, respYToDb, subscribePalette } from '@/components/visualizer/drawers'

interface Props {
  gains: number[]
  /** DSP выключен — эквалайзер не влияет на звук, кривая приглушается */
  dsp: boolean
  onGain: (i: number, v: number) => void
}

const FREQS = logFreqs(240)
const HIT = 22 // радиус захвата маркера, px

/**
 * Расчётная АЧХ эквалайзера (по коэффициентам фильтров, а не по измерению звука).
 * Маркеры полос можно тянуть вверх и вниз — то же, что ползунки ниже. Холст перехватывает касания (touch-action: none),
 * поэтому на телефоне страницу можно прокручивать, взявшись за область вне графика.
 */
export function ResponseGraph({ gains, dsp, onGain }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const size = useRef({ w: 1, h: 1 })
  const drag = useRef<{ band: number; range: number } | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const curve = useMemo(() => eqResponseDb(gains, FREQS), [gains])
  const peak = useMemo(() => curve.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0), [curve])
  const range = useMemo(() => respRange(curve), [curve])
  // держим свежие значения для обработчиков и перерисовки по смене размера/темы
  const latest = useRef({ gains, curve, range, active, dsp }); latest.current = { gains, curve, range, active, dsp }

  const draw = () => {
    const c = ref.current; const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const { w, h } = size.current
    const dpr = c.width / w
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const l = latest.current
    drawResponse(ctx, w, h, FREQS, l.curve, drag.current?.range ?? l.range, EQ_BANDS, l.gains, l.active, !l.dsp)
  }

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const ro = new ResizeObserver(entries => {
      const r = entries[0].contentRect
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height))
      size.current = { w, h }; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
      draw()
    })
    ro.observe(c)
    const off = subscribePalette(draw)
    return () => { ro.disconnect(); off() }
  }, [])
  useEffect(draw, [curve, range, active, dsp, gains])

  /** Ближайший к точке маркер в пределах HIT. */
  const pick = (x: number, y: number): number | null => {
    const { w, h } = size.current, r = drag.current?.range ?? latest.current.range
    let best: number | null = null, bd = HIT
    EQ_BANDS.forEach((f, i) => {
      const d = Math.hypot(respBandX(f, w) - x, respGainY(latest.current.gains[i] ?? 0, r, h) - y)
      if (d < bd) { bd = d; best = i }
    })
    return best
  }
  const local = (e: React.PointerEvent) => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top } }
  const setFromY = (band: number, y: number, r: number) => {
    const db = Math.round(respYToDb(y, r, size.current.h) * 2) / 2
    onGain(band, Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, db)))
  }

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = local(e)
    const band = pick(x, y)
    if (band === null) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { band, range: latest.current.range }
    setActive(band)
    setFromY(band, y, drag.current.range)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = local(e)
    if (drag.current) { setFromY(drag.current.band, y, drag.current.range); return }
    const hover = pick(x, y)
    if (hover !== latest.current.active) setActive(hover)
  }
  const onUp = () => { drag.current = null; draw() }

  const band = active !== null ? active : null
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="section-label">АЧХ эквалайзера (расчётная)</h3>
        <p className="min-h-4 text-xs tabular-nums text-brand-300/90" aria-live="off">
          {band !== null ? `${bandLabel(EQ_BANDS[band])}: ${gains[band] > 0 ? '+' : ''}${gains[band]} дБ` : `Максимум кривой: ${peak > 0 ? '+' : ''}${peak.toFixed(1)} дБ`}
        </p>
      </div>
      <canvas ref={ref} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => { if (!drag.current) setActive(null) }}
        role="img" aria-label="График амплитудно-частотной характеристики эквалайзера. Точки можно перетаскивать; те же полосы настраиваются ползунками ниже"
        style={{ touchAction: 'none' }} className="block h-44 w-full cursor-ns-resize rounded-xl bg-black/20 sm:h-52" />
      <p className="text-xs text-white/40">{dsp ? 'Кривая считается по фильтрам: соседние полосы складываются, поэтому пик может быть выше значения ползунка.' : 'DSP выключен: эквалайзер сейчас не влияет на звук (кривая приглушена).'} Шкала по высоте подстраивается ({-range}…+{range} дБ).</p>
    </div>
  )
}
