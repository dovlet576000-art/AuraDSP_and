import { useEffect, useState } from 'react'
import { Logo } from './Icon'

const SHOW_MS = 2300
const FADE_MS = 500
const BARS = [0.35, 0.6, 0.85, 1, 0.7, 0.9, 0.5, 0.75, 0.4]

/** Анимированная заставка при запуске: логотип «прорисовывается», расходятся кольца-«аура», пульсирует эквалайзер. */
export function Splash({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const a = window.setTimeout(() => setLeaving(true), SHOW_MS)
    const b = window.setTimeout(onDone, SHOW_MS + FADE_MS)
    return () => { window.clearTimeout(a); window.clearTimeout(b) }
  }, [onDone])

  return (
    <div role="presentation" onClick={() => { setLeaving(true); window.setTimeout(onDone, FADE_MS) }}
      className="splash fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-ink"
      style={{ opacity: leaving ? 0 : 1, transition: `opacity ${FADE_MS}ms ease`, pointerEvents: leaving ? 'none' : 'auto' }}>
      <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(700px 520px at 50% 45%, rgb(var(--brand-600) / .38), transparent 70%)' }} />
      <div className="relative flex flex-col items-center">
        <div className="relative grid h-40 w-40 place-items-center">
          {[0, 1, 2].map(i => <span key={i} aria-hidden className="splash-ring absolute inset-0 rounded-full border border-brand-400/40" style={{ animationDelay: `${0.5 + i * 0.55}s` }} />)}
          <div className="splash-logo"><Logo size={104} animated /></div>
        </div>
        <h1 className="splash-word mt-6 text-2xl font-semibold tracking-[0.55em] pl-[0.55em]">AURA</h1>
        <p className="splash-word mt-1.5 text-[11px] tracking-[0.6em] pl-[0.6em] text-white/50" style={{ animationDelay: '1.25s' }}>DSP</p>
        <div aria-hidden className="mt-7 flex h-8 items-end gap-1.5">
          {BARS.map((h, i) => <span key={i} className="splash-bar w-1 rounded-full bg-brand-400/80" style={{ height: `${h * 100}%`, animationDelay: `${1 + i * 0.09}s` }} />)}
        </div>
      </div>
    </div>
  )
}
