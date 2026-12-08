import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { cn } from '@/utils/cn'

/** Во сколько раз можно уменьшить шрифт длинного названия, прежде чем оно начнёт ездить. */
const MIN_SCALE = 0.5

/**
 * Однострочный текст: если помещается — стоит по центру; при `shrink` длинный текст сначала уменьшает шрифт
 * (до половины), а если и так не влезает — плавно ездит туда-обратно с паузами по краям.
 * Пересчитывается при смене текста, размера экрана (поворот планшета) и загрузке шрифтов.
 */
export function Marquee({ text, className, shrink = false }: { text: string; className?: string; shrink?: boolean }) {
  const wrap = useRef<HTMLSpanElement>(null)
  const inner = useRef<HTMLSpanElement>(null)
  const [shift, setShift] = useState(0)

  useLayoutEffect(() => {
    const w = wrap.current, i = inner.current
    if (!w || !i) return
    const measure = () => {
      const avail = w.clientWidth
      i.style.fontSize = '' // ширина при исходном размере
      const natural = i.scrollWidth
      let scale = 1
      if (shrink && avail > 0 && natural > avail) scale = Math.max(MIN_SCALE, (avail / natural) * 0.98)
      if (scale < 1) i.style.fontSize = `${scale}em`
      setShift(Math.max(0, Math.ceil(natural * scale - avail)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(w) // следим только за контейнером: размер самого текста меняем мы сами
    void document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [text, shrink])

  const moving = shift > 2
  // скорость ≈ 36 px/с плюс паузы по краям
  const style = moving ? ({ '--shift': `-${shift}px`, animationDuration: `${Math.max(7, (shift / 36) * 2 + 4)}s` } as CSSProperties) : undefined
  return (
    <span ref={wrap} className={cn('marquee-wrap block min-w-0 max-w-full overflow-hidden whitespace-nowrap text-center', moving && 'marquee-fade', className)} title={text}>
      <span ref={inner} style={style} className={cn('marquee-inner inline-block', moving && 'animate-marquee')}>{text}</span>
    </span>
  )
}
