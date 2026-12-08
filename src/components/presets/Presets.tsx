import { PRESETS } from '@/audio/presets'
import { cn } from '@/utils/cn'

interface Props { active: string | null; onSelect: (name: string) => void; scroll?: boolean }

/** Акустические пресеты. scroll — одна прокручиваемая строка (как нижняя полоса в макете). */
export function Presets({ active, onSelect, scroll }: Props) {
  return (
    <div className={cn('flex gap-2', scroll ? 'overflow-x-auto pb-1 sm:justify-center' : 'flex-wrap')} role="group" aria-label="Пресеты пространства">
      {PRESETS.map(p => (
        <button key={p.name} onClick={() => onSelect(p.name)} aria-pressed={active === p.name}
          className={cn('shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors',
            active === p.name ? 'border-brand-400/70 bg-brand-600/25 text-brand-200' : 'border-white/10 bg-white/[0.03] text-white/70 hover:border-brand-500/50')}>{p.name}</button>))}
    </div>
  )
}
