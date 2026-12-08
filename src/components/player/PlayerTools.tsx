import type { PlayerApi } from '@/hooks/usePlayer'
import { SLEEP_MINUTES, SLEEP_FADE_TIME } from '@/utils/sleep'
import { formatTime } from '@/utils/format'
import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'

const SPEEDS = [0.75, 1, 1.25, 1.5]
const chip = (on: boolean) => cn('min-h-9 rounded-full border px-3 py-1.5 text-xs transition-colors', on ? 'border-brand-400/70 bg-brand-600/25 text-brand-200' : 'border-white/15 text-white/70 hover:bg-white/[0.06]')
const fmtSpeed = (v: number) => `${Number.isInteger(v * 10) ? v.toFixed(1) : v.toFixed(2)}×`

/** Скорость, кроссфейд, таймер сна и экспорт в WAV — свёрнуты, чтобы не загромождать экран телефона. */
export function PlayerTools({ player: p, canPlay }: { player: PlayerApi; canPlay: boolean }) {
  const { sleep, exporting } = p
  const summary = [
    p.speed !== 1 ? fmtSpeed(p.speed) : null,
    p.crossfade > 0 ? `кроссфейд ${p.crossfade} с` : null,
    sleep.mode === 'time' ? `сон ${formatTime(sleep.remaining)}` : sleep.mode === 'track' ? 'сон до конца трека' : null
  ].filter(Boolean).join(' · ')

  return (
    <details className="panel group mx-auto w-full max-w-xl p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm">
        <span>Скорость, таймер сна, экспорт</span>
        <span className="flex items-center gap-2 text-xs text-brand-300">{summary}<span className="text-white/40 transition-transform group-open:rotate-90">›</span></span>
      </summary>

      <div className="mt-4 space-y-5">
        <section aria-label="Скорость">
          <div className="mb-2 flex items-center justify-between"><h3 className="section-label">Скорость</h3><span className="text-xs tabular-nums text-brand-300">{fmtSpeed(p.speed)}</span></div>
          <div className="flex flex-wrap gap-2">
            {SPEEDS.map(s => <button key={s} onClick={() => p.setSpeed(s)} aria-pressed={p.speed === s} className={chip(p.speed === s)}>{fmtSpeed(s)}</button>)}
          </div>
          <input type="range" aria-label="Скорость воспроизведения" min={0.5} max={2} step={0.05} value={p.speed} onChange={e => p.setSpeed(Number(e.target.value))} className="mt-3" />
          <p className="mt-1.5 text-[11px] text-white/45">Меняет и высоту тона, как у пластинки. Сбрасывается при перезагрузке.</p>
        </section>

        <section aria-label="Кроссфейд">
          <div className="mb-2 flex items-center justify-between"><h3 className="section-label">Кроссфейд</h3><span className="text-xs tabular-nums text-brand-300">{p.crossfade === 0 ? 'выкл' : `${p.crossfade} с`}</span></div>
          <input type="range" aria-label="Длина кроссфейда" min={0} max={12} step={1} value={p.crossfade} onChange={e => p.setCrossfade(Number(e.target.value))} />
          <p className="mt-1.5 text-[11px] text-white/45">Следующий трек плавно вступает, пока текущий затухает. При ручной переключении переход не длиннее 3 с.</p>
        </section>

        <section aria-label="Таймер сна">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="section-label">Таймер сна</h3>
            {sleep.mode === 'time' && <span className="text-xs tabular-nums text-brand-300">{sleep.remaining <= SLEEP_FADE_TIME ? 'затухание…' : `осталось ${formatTime(sleep.remaining)}`}</span>}
            {sleep.mode === 'track' && <span className="text-xs text-brand-300">до конца трека</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => p.setSleep('off')} aria-pressed={sleep.mode === 'off'} className={chip(sleep.mode === 'off')}>Выкл</button>
            {SLEEP_MINUTES.map(m => <button key={m} onClick={() => p.setSleep('time', m)} className={chip(false)}>{m} мин</button>)}
            <button onClick={() => p.setSleep('track')} aria-pressed={sleep.mode === 'track'} className={chip(sleep.mode === 'track')}>До конца трека</button>
          </div>
          <p className="mt-1.5 text-[11px] text-white/45">Музыка плавно затихает и останавливается сама.</p>
        </section>

        <section aria-label="Экспорт">
          <h3 className="section-label mb-2">Экспорт</h3>
          <button onClick={() => { void p.exportWav() }} disabled={!canPlay || exporting !== null}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-brand-400/60 bg-brand-600/20 px-4 py-2.5 text-sm text-brand-200 transition-colors hover:bg-brand-600/30 disabled:opacity-40">
            <Icon name="download" size={16} />{exporting === null ? 'Сохранить трек с эффектами (WAV)' : `Рендер… ${Math.round(exporting * 100)}%`}
          </button>
          {exporting !== null && <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-brand-400 transition-[width]" style={{ width: `${Math.round(exporting * 100)}%` }} /></div>}
          <p className="mt-1.5 text-[11px] text-white/45">Берутся текущие настройки зала, эквалайзера и лимитер; WAV 16 бит, в исходной скорости. Хвост реверберации дописывается в конец.</p>
        </section>
      </div>
    </details>
  )
}
