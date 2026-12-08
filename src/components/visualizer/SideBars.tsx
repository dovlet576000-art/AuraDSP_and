import { useEffect, useRef } from 'react'
import { subscribeFrames } from '@/audio/frameBus'
import { drawSideBars } from './drawers'

/** Полосы спектра по бокам обложки: данные берутся с реального выхода. */
export function SideBars({ mirror, className }: { mirror?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let w = 1, h = 1
    const ro = new ResizeObserver(entries => {
      const r = entries[0].contentRect
      w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height))
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
    })
    ro.observe(c)
    const unsub = subscribeFrames(f => {
      const ctx = c.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawSideBars(ctx, w, h, f.spectrum, f.binHz, mirror === true)
    })
    return () => { unsub(); ro.disconnect() }
  }, [mirror])
  return <canvas ref={ref} className={className} aria-hidden />
}
