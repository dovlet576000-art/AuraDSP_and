import { useCallback, useEffect, useMemo, useRef } from 'react'
import { cn } from '@/utils/cn'
import { cardOpacity, frontIndex, normalizeAngle, radiusFor, snapTarget, targetFor } from '@/utils/carouselMath'

export interface CarouselItem { name: string; hint: string }
interface Props { items: CarouselItem[]; active: string | null; onSelect: (name: string) => void }

const CARD_W = 124
const CARD_H = 64
const DRAG_DEADZONE = 6 // пикселей до начала вращения (чтобы обычный тап оставался кликом)
const DEG_PER_PX = 0.45

/** 3D-карусель пресетов: кольцо карточек, которое вращается жестом, колесом, стрелками; тап выбирает пресет. */
export function PresetCarousel({ items, active, onSelect }: Props) {
  const n = items.length
  const step = 360 / Math.max(n, 1)
  const radius = useMemo(() => radiusFor(Math.max(n, 3), CARD_W, 20), [n])
  const ringRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([])
  const rot = useRef(0)
  const target = useRef<number | null>(null)
  const vel = useRef(0)
  const raf = useRef(0)
  const drag = useRef<{ last: number; moved: number; captured: boolean } | null>(null)
  const reduced = useRef(false)

  const render = useCallback(() => {
    const ring = ringRef.current
    if (!ring) return
    ring.style.transform = `translateZ(${-radius}px) rotateY(${rot.current}deg)`
    for (let i = 0; i < n; i++) {
      const el = cardRefs.current[i]
      if (!el) continue
      const rel = normalizeAngle(i * step + rot.current)
      el.style.opacity = String(cardOpacity(rel))
      el.style.pointerEvents = Math.abs(rel) > 100 ? 'none' : 'auto' // карточки «с обратной стороны» не кликаются
    }
  }, [n, radius, step])

  const tick = useCallback(() => {
    raf.current = 0
    if (drag.current) return
    if (target.current === null) {
      vel.current *= 0.94 // инерция после броска
      rot.current += vel.current
      if (Math.abs(vel.current) < 0.15) target.current = snapTarget(rot.current, n)
    } else {
      const diff = target.current - rot.current
      if (Math.abs(diff) < 0.05) { rot.current = target.current; target.current = null; vel.current = 0; render(); return }
      rot.current += diff * 0.16
    }
    render()
    raf.current = requestAnimationFrame(tick)
  }, [n, render])

  const kick = useCallback(() => { if (!raf.current) raf.current = requestAnimationFrame(tick) }, [tick])

  const goTo = useCallback((index: number) => {
    const i = ((index % n) + n) % n
    target.current = targetFor(rot.current, i, n)
    vel.current = 0
    if (reduced.current) { rot.current = target.current; target.current = null; render() } else kick()
  }, [n, kick, render])

  useEffect(() => { reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches }, [])
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current) }, [])

  // при смене набора карточек и при внешнем выборе пресета поворачиваем кольцо к активному
  useEffect(() => {
    const idx = items.findIndex(it => it.name === active)
    if (idx >= 0 && !drag.current && frontIndex(rot.current, n) !== idx) goTo(idx)
    else render()
  }, [items, active, n, goTo, render])

  // горизонтальное колесо / трекпад: один «щелчок» — одна карточка
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return // вертикальную прокрутку страницы не трогаем
      e.preventDefault()
      acc += e.deltaX
      if (Math.abs(acc) >= 60) { goTo(frontIndex(rot.current, n) + (acc > 0 ? 1 : -1)); acc = 0 }
    }
    scene.addEventListener('wheel', onWheel, { passive: false })
    return () => scene.removeEventListener('wheel', onWheel)
  }, [n, goTo])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { last: e.clientX, moved: 0, captured: false }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.last
    d.last = e.clientX
    d.moved += Math.abs(dx)
    if (!d.captured && d.moved > DRAG_DEADZONE) {
      d.captured = true
      e.currentTarget.setPointerCapture(e.pointerId)
      target.current = null; vel.current = 0
      if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0 }
    }
    if (d.captured) { rot.current += dx * DEG_PER_PX; vel.current = dx * DEG_PER_PX; render() }
  }
  const endDrag = () => {
    const d = drag.current
    drag.current = null
    if (d?.captured) { if (reduced.current) { rot.current = snapTarget(rot.current, n); render() } else kick() }
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(frontIndex(rot.current, n) + 1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(frontIndex(rot.current, n) - 1) }
  }

  const choose = (i: number) => { goTo(i); onSelect(items[i].name) }

  return (
    <div role="group" aria-label="Пресеты пространства — 3D-карусель" data-no-hotkeys onKeyDown={onKeyDown} className="select-none">
      <div ref={sceneRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
        className="relative mx-auto h-[140px] w-full max-w-[640px] cursor-grab touch-pan-y overflow-hidden active:cursor-grabbing" style={{ perspective: '900px' }}>
        <div ref={ringRef} className="absolute left-1/2 top-1/2"
          style={{ width: CARD_W, height: CARD_H, marginLeft: -CARD_W / 2, marginTop: -CARD_H / 2, transformStyle: 'preserve-3d' }}>
          {items.map((it, i) => {
            const isActive = it.name === active
            return (
              <button key={it.name} type="button" ref={el => { cardRefs.current[i] = el }} onClick={() => choose(i)} aria-pressed={isActive} aria-label={`${it.name}, ${it.hint}`}
                className={cn('absolute inset-0 flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 text-center [backface-visibility:hidden]',
                  isActive ? 'border-brand-400/80 bg-brand-600/35 text-brand-100 shadow-[0_0_22px_-4px_rgb(var(--brand-400)/0.55)]' : 'border-white/15 bg-graphite-800/90 text-white/85')}
                style={{ transform: `rotateY(${i * step}deg) translateZ(${radius}px)` }}>
                <span className="text-[13px] font-medium leading-tight">{it.name}</span>
                <span className="text-[10px] text-white/50">{it.hint}</span>
              </button>
            )
          })}
        </div>
      </div>
      <p className="mt-1 text-center text-[11px] text-white/35">Потяните, чтобы вращать · нажмите на карточку, чтобы применить</p>
    </div>
  )
}
