import { cn } from '@/utils/cn'
import { Slider } from '@/components/ui/Slider'
import { LICENSE_LABEL, type HallEntry, type SpaceMode } from '@/audio/irManifest'
import { VIRT_MODES, type VirtMode } from '@/audio/virtMath'

interface Props {
  mode: SpaceMode; onMode: (m: SpaceMode) => void
  halls: HallEntry[]; hallId: string | null; onHall: (id: string) => void
  virtMode: VirtMode; onVirtMode: (m: VirtMode) => void
  virtAmount: number; onVirtAmount: (v: number) => void
  enhProcess: number; onEnhProcess: (v: number) => void
  enhContour: number; onEnhContour: (v: number) => void
}

const MODES: { id: SpaceMode; label: string; hint: string }[] = [
  { id: 'algo', label: 'Алгоритм', hint: 'Все ползунки Студии: время затухания, размер, диффузия' },
  { id: 'conv', label: 'Свёртка', hint: 'Звук реального или смоделированного зала; действуют количество, пре-задержка, демпфирование и баланс' }
]

const seg = (active: boolean) => cn('rounded-xl px-2 py-2.5 text-sm transition-colors', active ? 'bg-brand-600/25 text-brand-200' : 'text-white/70 hover:bg-white/[0.06]')

export function SpaceEngine({ mode, onMode, halls, hallId, onHall, virtMode, onVirtMode, virtAmount, onVirtAmount, enhProcess, onEnhProcess, enhContour, onEnhContour }: Props) {
  const current = halls.find(h => h.id === hallId) ?? null
  const vHint = VIRT_MODES.find(m => m.id === virtMode)?.hint
  return (
    <section className="panel space-y-5 p-5 lg:p-6" aria-label="Свёртка и наушники">
      <div>
        <h2 className="font-serif text-2xl font-medium">Зал и наушники</h2>
        <p className="text-sm text-white/50">Движок пространства и виртуализация звука для наушников.</p>
      </div>

      <div className="space-y-2">
        <h3 className="section-label">Движок пространства</h3>
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-white/10 p-1" role="group" aria-label="Движок пространства">
          {MODES.map(m => <button key={m.id} onClick={() => onMode(m.id)} aria-pressed={mode === m.id} className={seg(mode === m.id)}>{m.label}</button>)}
        </div>
        <p className="text-xs text-white/50">{MODES.find(m => m.id === mode)?.hint}</p>
      </div>

      {mode === 'conv' && (
        <div className="space-y-3">
          <h3 className="section-label">Зал</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Выбор зала">
            {halls.map(h => {
              const active = h.id === hallId
              return (
                <button key={h.id} onClick={() => onHall(h.id)} aria-pressed={active}
                  className={cn('rounded-2xl border p-3 text-left transition-colors', active ? 'border-white/60 bg-brand-600/15' : 'border-white/10 hover:border-white/30')}>
                  <span className="block text-sm">{h.name}</span>
                  <span className="block text-xs text-white/50">{h.kind === 'file' ? 'запись' : 'модель'}{h.rt60 ? ` · RT60 ${h.rt60} с` : ''}</span>
                </button>)
            })}
          </div>
          {current && (
            <p className="text-xs text-white/50">
              {current.blurb}.
              {current.kind === 'file' && <> Автор: {current.author}, {current.license ? LICENSE_LABEL[current.license] : ''}.
                {current.source && <> <a href={current.source} target="_blank" rel="noopener noreferrer" className="text-brand-300 underline-offset-2 hover:underline">Источник</a>.</>}</>}
            </p>)}
        </div>
      )}

      <div className="space-y-3">
        <h3 className="section-label">Enhancer (в духе BBE)</h3>
        <p className="text-xs text-white/50">Process: фазовая коррекция низа и динамический подъём верха. Lo Contour: мягкий бас. Нули — звук не меняется.</p>
        <Slider label="Process" value={enhProcess} min={0} max={100} step={1} unit="%" def={0} onChange={onEnhProcess} />
        <Slider label="Lo Contour" value={enhContour} min={0} max={100} step={1} unit="%" def={0} onChange={onEnhContour} />
      </div>

      <div className="space-y-3">
        <h3 className="section-label">Виртуализация для наушников</h3>
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 p-1" role="group" aria-label="Режим виртуализации">
          {VIRT_MODES.map(m => <button key={m.id} onClick={() => onVirtMode(m.id)} aria-pressed={virtMode === m.id} className={seg(virtMode === m.id)}>{m.label}</button>)}
        </div>
        <p className="text-xs text-white/50">{vHint}. Включайте только в наушниках: на колонках эффект не нужен.</p>
        {virtMode !== 'off' && <Slider label="Сила эффекта" value={virtAmount} min={0} max={100} step={1} unit="%" def={60} onChange={onVirtAmount} />}
      </div>
    </section>
  )
}
