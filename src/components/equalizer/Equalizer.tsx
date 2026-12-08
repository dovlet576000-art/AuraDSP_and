import { useState } from 'react'
import { EQ_BANDS, bandLabel, EQ_BAND_DESCRIPTIONS } from '@/audio/params'
import { EQ_PRESETS, type EqPreset } from '@/audio/presets'
import { cn } from '@/utils/cn'
import { ResponseGraph } from './ResponseGraph'
import { AutoEq } from './AutoEq'

interface Props {
  gains: number[]
  activeSpatialPreset?: string | null
  onGain: (i: number, v: number) => void
  onSetAllGains: (gains: number[]) => void
  onReset: () => void
  /** остановить воспроизведение (перед измерением Авто-EQ) */
  onPause: () => void
  dsp: boolean
}

export function Equalizer({ gains, activeSpatialPreset, onGain, onSetAllGains, onReset, onPause, dsp }: Props) {
  const [hoveredBand, setHoveredBand] = useState<number | null>(null)
  const [hoveredPreset, setHoveredPreset] = useState<EqPreset | null>(null)

  const activeBandDesc = hoveredBand !== null ? EQ_BAND_DESCRIPTIONS[hoveredBand] : null

  // Проверка совпадения текущих гейнов с шаблоном
  const isPresetActive = (p: EqPreset) =>
    p.gains.every((v, i) => Math.abs((gains[i] ?? 0) - v) < 0.1)

  return (
    <section className="space-y-5 panel p-5 lg:p-6" aria-label="Эквалайзер">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">Эквалайзер · 13 полос</h2>
          <p className="min-h-5 text-xs text-brand-300/90 transition-all">
            {hoveredPreset
              ? hoveredPreset.desc
              : activeBandDesc
                ? activeBandDesc.role
                : 'Наведите на полосу или выберите готовый шаблон под акустику зала'}
          </p>
        </div>
        <button
          onClick={onReset}
          className="rounded-lg px-2.5 py-1 text-xs text-white/50 transition-colors hover:bg-white/5 hover:text-brand-300"
        >
          Сбросить всё (0 дБ)
        </button>
      </div>

      <ResponseGraph gains={gains} dsp={dsp} onGain={onGain} />

      <AutoEq gains={gains} onSetAllGains={onSetAllGains} onPause={onPause} />

      {/* Готовые шаблоны эквалайзера */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-white/50">
          <span>Шаблоны под акустику пространства:</span>
          {activeSpatialPreset && (
            <span className="text-[11px] text-brand-400">
              Текущий пресет зала: <span className="font-medium text-white">{activeSpatialPreset}</span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Шаблоны эквалайзера">
          {EQ_PRESETS.map(p => {
            const active = isPresetActive(p)
            const matchesSpace = activeSpatialPreset && p.matchingPresets?.includes(activeSpatialPreset)

            return (
              <button
                key={p.id}
                onClick={() => onSetAllGains([...p.gains])}
                onMouseEnter={() => setHoveredPreset(p)}
                onMouseLeave={() => setHoveredPreset(null)}
                aria-pressed={active}
                title={p.desc}
                className={cn(
                  'relative rounded-full border px-3 py-1 text-xs font-medium transition-all',
                  active
                    ? 'border-brand-400 bg-brand-500/25 text-brand-200 shadow-sm shadow-brand-500/20'
                    : 'border-white/10 text-white/70 hover:border-brand-500/40 hover:text-white',
                  matchesSpace && !active && 'border-brand-500/50 bg-brand-500/10 text-brand-300'
                )}
              >
                {matchesSpace && <span className="mr-1 text-brand-300">✨</span>}
                {p.name}
              </button>
            )
          })}
        </div>
      </div>

      {/* 13 слайдеров эквалайзера */}
      <div className="flex gap-1.5 overflow-x-auto pb-2">
        {EQ_BANDS.map((f, i) => {
          const desc = EQ_BAND_DESCRIPTIONS[f]
          return (
            <div
              key={f}
              className="flex min-w-[48px] flex-1 flex-col items-center gap-1.5 rounded-xl p-1 transition-colors hover:bg-white/5"
              onMouseEnter={() => setHoveredBand(f)}
              onMouseLeave={() => setHoveredBand(h => (h === f ? null : h))}
              title={desc ? `${bandLabel(f)} — ${desc.role}` : bandLabel(f)}
            >
              <span className="text-xs tabular-nums text-brand-300">
                {gains[i] > 0 ? '+' : ''}{gains[i]}
              </span>
              <input
                type="range"
                aria-label={`${bandLabel(f)}, дБ`}
                min={-12}
                max={12}
                step={0.5}
                value={gains[i]}
                onChange={e => onGain(i, Number(e.target.value))}
                onDoubleClick={() => onGain(i, 0)}
                className="!h-32 !w-1.5 [writing-mode:vertical-lr] [direction:rtl]"
              />
              <span className="text-[11px] font-medium text-white/70">{bandLabel(f)}</span>
              <span className="text-[9px] leading-tight text-white/40 text-center line-clamp-1">{desc?.short}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
