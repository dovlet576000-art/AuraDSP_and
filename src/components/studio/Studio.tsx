import type { ReverbParams, ReverbParamKey } from '@/types'
import { PARAM_SPECS } from '@/audio/params'
import { Slider } from '@/components/ui/Slider'
import { Presets } from '@/components/presets/Presets'
interface Props { params: ReverbParams; preset: string | null; onParam: (k: ReverbParamKey, v: number) => void; onPreset: (n: string) => void }
export function Studio({ params, preset, onParam, onPreset }: Props) {
  return (
    <section className="space-y-6 panel p-5 lg:p-6" aria-label="Aura Studio">
      <div><h2 className="font-serif text-2xl font-medium">Aura Studio</h2><p className="text-sm text-white/50">Пространственная обработка · Concert Hall</p></div>
      <Presets active={preset} onSelect={onPreset} />
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
        {PARAM_SPECS.map(s => <Slider key={s.key} label={s.label} value={params[s.key]} min={s.min} max={s.max} step={s.step} unit={s.unit} def={s.def} onChange={v => onParam(s.key, v)} />)}
      </div>
    </section>
  )
}
