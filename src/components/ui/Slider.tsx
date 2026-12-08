import { cn } from '@/utils/cn'
interface Props { label: string; value: number; min: number; max: number; step: number; unit: string; def: number; onChange: (v: number) => void; className?: string }
export function Slider({ label, value, min, max, step, unit, def, onChange, className }: Props) {
  const changed = value !== def
  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-white/80">{label}</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-sm text-brand-300">{value}{unit && ` ${unit}`}</span>
          <button type="button" disabled={!changed} onClick={() => onChange(def)} aria-label={`Сбросить: ${label}`}
            className="text-xs text-white/40 transition-colors hover:text-brand-300 disabled:opacity-0">Сброс</button>
        </div>
      </div>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </div>
  )
}
