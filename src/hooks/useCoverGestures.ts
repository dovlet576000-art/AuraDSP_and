import { useCallback, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'

interface Handlers { onTap: () => void; onNext: () => void; onPrev: () => void; enabled: boolean }

const SWIPE_PX = 56 // порог смещения для смены трека
const TAP_PX = 10 // сдвиг меньше этого считается нажатием
const TAP_MS = 600

/**
 * Жесты обложки: нажатие — пауза/играть, свайп влево — следующий, вправо — предыдущий.
 * Обложка следует за пальцем напрямую через style (без перерисовки React на каждое движение),
 * поэтому жест остаётся плавным даже на слабом телефоне.
 */
export function useCoverGestures({ onTap, onNext, onPrev, enabled }: Handlers) {
  const el = useRef<HTMLButtonElement | null>(null)
  const start = useRef<{ x: number; y: number; t: number; id: number } | null>(null)
  const handled = useRef(false)

  const reset = useCallback((animate: boolean) => {
    const n = el.current
    if (!n) return
    n.style.transition = animate ? 'transform 220ms cubic-bezier(.2,.8,.2,1), opacity 220ms' : 'none'
    n.style.transform = ''; n.style.opacity = ''
  }, [])

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    start.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
    handled.current = false
    el.current?.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current, n = el.current
    if (!s || !n || !enabled) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (Math.abs(dx) < TAP_PX || Math.abs(dx) < Math.abs(dy)) return
    const k = Math.min(Math.abs(dx) / 220, 1)
    n.style.transition = 'none'
    n.style.transform = `translate3d(${dx * 0.6}px,0,0) rotate(${dx * 0.02}deg)`
    n.style.opacity = String(1 - k * 0.35)
  }
  const finish = (e: PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const s = start.current
    start.current = null
    if (!s) return
    el.current?.releasePointerCapture?.(s.id)
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    const swipe = !cancelled && enabled && Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5
    const tap = !cancelled && Math.hypot(dx, dy) < TAP_PX && performance.now() - s.t < TAP_MS
    handled.current = swipe || tap
    reset(true)
    if (swipe) (dx < 0 ? onNext : onPrev)()
    else if (tap) onTap()
  }
  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => finish(e, false)
  const onPointerCancel = (e: PointerEvent<HTMLButtonElement>) => finish(e, true)

  // клавиатура и скринридеры вызывают click без указателя (detail === 0)
  const onClick = (e: MouseEvent<HTMLButtonElement>) => { if (e.detail === 0 && !handled.current) onTap() }
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!enabled) return
    if (e.key === 'ArrowLeft') { e.preventDefault(); onPrev() } else if (e.key === 'ArrowRight') { e.preventDefault(); onNext() }
  }

  return { ref: el, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClick, onKeyDown }
}
