import { EQ_PRESETS } from '@/audio/presets'
import { cn } from '@/utils/cn'

interface Props { gains: number[]; onSetAllGains: (gains: number[]) => void }

/** Вертикальный список шаблонов эквалайзера (правая колонка). */
export function EqTemplates({ gains, onSetAllGains }: Props) {
  const isActive = (g: number[]) => g.every((v, i) => Math.abs((gains[i] ?? 0) - v) < 0.1)
  return (
    <section className="panel p-4" aria-label="Шаблоны эквалайзера">
      <h3 className="section-label mb-3">Шаблоны эквалайзера</h3>
      <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
        {EQ_PRESETS.map(p => {
          const active = isActive(p.gains)
          return (
            <li key={p.id}>
              <button onClick={() => onSetAllGains([...p.gains])} aria-pressed={active} title={p.desc}
                className={cn('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors', active ? 'bg-brand-600/25 text-brand-200 ring-1 ring-brand-500/30' : 'text-white/75 hover:bg-white/[0.06]')}>
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', active ? 'bg-brand-300' : 'bg-white/20')} />
                <span className="truncate">{p.name}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
