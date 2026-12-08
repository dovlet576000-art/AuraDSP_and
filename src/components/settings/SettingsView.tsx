import { THEMES, MODES, toRgb, surfaces, type Scheme, type ThemeId, type ThemeMode } from '@/utils/themes'
import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'
import { MAX_USER_NAME, greetingFor } from '@/utils/greeting'
import { SourcesPanel } from '@/components/library/SourcesPanel'
import type { SourcesApi } from '@/hooks/useSources'

interface Props {
  theme: ThemeId
  onTheme: (t: ThemeId) => void
  mode: ThemeMode
  onMode: (m: ThemeMode) => void
  scheme: Scheme
  loudnessMatch: boolean
  onLoudnessMatch: (on: boolean) => void
  trackCount: number
  sources: SourcesApi
  onReset: () => void
  userName: string
  onUserName: (v: string) => void
}

export function SettingsView({ theme, onTheme, mode, onMode, scheme, loudnessMatch, onLoudnessMatch, trackCount, sources, onReset, userName, onUserName }: Props) {
  return (
    <div className="space-y-5">
      <section className="panel space-y-3 p-5 lg:p-6" aria-label="Имя">
        <div>
          <h2 className="font-serif text-2xl font-medium">Ваше имя</h2>
          <p className="text-sm text-white/50">Появится в приветствии наверху: «{greetingFor(new Date().getHours(), userName || 'Анна')}».</p>
        </div>
        <input value={userName} onChange={e => onUserName(e.target.value)} maxLength={MAX_USER_NAME} type="text" autoComplete="given-name" enterKeyHint="done"
          placeholder="Как к вам обращаться?" aria-label="Ваше имя"
          className="h-11 w-full max-w-sm rounded-xl border border-white/10 bg-black/20 px-4 text-sm text-white placeholder:text-white/35 focus:border-brand-500/60 focus:outline-none" />
      </section>

      <section className="panel space-y-3 p-5 lg:p-6" aria-label="Режим оформления">
        <div>
          <h2 className="font-serif text-2xl font-medium">Оформление</h2>
          <p className="text-sm text-white/50">Светлая или тёмная тема. «Как в системе» следует настройке телефона и меняется сама.</p>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 p-1" role="group" aria-label="Режим оформления">
          {MODES.map(m => (
            <button key={m.id} onClick={() => onMode(m.id)} aria-pressed={mode === m.id}
              className={cn('rounded-xl px-2 py-2.5 text-sm transition-colors', mode === m.id ? 'bg-brand-600/25 text-brand-200' : 'text-white/70 active:bg-white/[0.06]')}>{m.label}</button>))}
        </div>
      </section>

      <section className="panel space-y-4 p-5 lg:p-6" aria-label="Цветовая палитра">
        <div>
          <h2 className="font-serif text-2xl font-medium">Цветовая палитра</h2>
          <p className="text-sm text-white/50">Меняет акцент и оттенок фона во всём приложении, включая графики.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" role="group" aria-label="Цветовая тема">
          {THEMES.map(t => {
            const s = surfaces(t.id, scheme)
            const active = theme === t.id
            return (
              <button key={t.id} onClick={() => onTheme(t.id)} aria-pressed={active}
                className={cn('relative overflow-hidden rounded-2xl border p-3 text-left transition-colors', active ? 'border-white/60' : 'border-white/10 hover:border-white/30')}
                style={{ backgroundColor: toRgb(s['900']) }}>
                <span className="mb-3 flex gap-1.5">
                  {([300, 400, 500, 600] as const).map(k => <span key={k} className="h-5 w-5 rounded-full" style={{ backgroundColor: toRgb(t.shades[k]) }} />)}
                </span>
                <span className="flex items-center justify-between text-sm">{t.label}{active && <Icon name="check" size={15} />}</span>
              </button>)
          })}
        </div>
      </section>

      <section className="panel space-y-3 p-5 lg:p-6" aria-label="Звук">
        <h2 className="font-serif text-2xl font-medium">Звук</h2>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm">Выравнивать громкость при сравнении DSP</p>
            <p className="text-xs text-white/50">Обработанный звук обычно громче оригинала, а ухо принимает громкость за качество. Включённое выравнивание делает сравнение честным.</p>
          </div>
          <button role="switch" aria-checked={loudnessMatch} aria-label="Выравнивать громкость" onClick={() => onLoudnessMatch(!loudnessMatch)}
            className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', loudnessMatch ? 'bg-brand-500' : 'bg-white/15')}>
            <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-onbrand shadow transition-all', loudnessMatch ? 'left-[22px]' : 'left-0.5')} />
          </button>
        </div>
      </section>

      <section className="panel space-y-4 p-5 lg:p-6" aria-label="Источники музыки">
        <div>
          <h2 className="font-serif text-2xl font-medium">Источники музыки</h2>
          <p className="text-sm text-white/50">Файлы остаются на телефоне и никуда не загружаются.</p>
        </div>
        <SourcesPanel s={sources} trackCount={trackCount} />
      </section>

      <section className="panel space-y-3 p-5 lg:p-6" aria-label="Сброс">
        <h2 className="font-serif text-2xl font-medium">Сброс</h2>
        <button onClick={onReset} className="min-h-11 rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 transition-colors active:border-amber-300/60 active:text-amber-200">Сбросить настройки звука</button>
      </section>
    </div>
  )
}
