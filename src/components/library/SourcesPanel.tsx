import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'
import { isNative } from '@/native/auraMedia'
import type { SourcesApi } from '@/hooks/useSources'

const MIN_OPTIONS = [0, 15, 30, 60]
const pill = 'min-h-11 rounded-full border px-4 text-sm transition-colors'

/** Откуда брать музыку: библиотека телефона и свои папки. Используется в «Настройках» и в окне «Источники». */
export function SourcesPanel({ s, trackCount }: { s: SourcesApi; trackCount: number }) {
  if (!isNative()) return <p className="text-sm text-white/50">Чтение музыки с телефона работает только в установленном приложении для Android.</p>
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm">Музыка телефона</p>
          <p className="text-xs text-white/50">
            Все песни, которые видит система. {s.access === 'granted' ? 'Доступ разрешён.' : s.access === 'denied' ? 'Доступ не разрешён.' : 'Нужно разрешение.'}
          </p>
        </div>
        <button role="switch" aria-checked={s.deviceLibrary} aria-label="Музыка телефона" onClick={() => s.setDeviceLibrary(!s.deviceLibrary)}
          className={cn('relative h-8 w-14 shrink-0 rounded-full transition-colors', s.deviceLibrary ? 'bg-brand-500' : 'bg-white/15')}>
          <span className={cn('absolute top-1 h-6 w-6 rounded-full bg-onbrand shadow transition-all', s.deviceLibrary ? 'left-[30px]' : 'left-1')} />
        </button>
      </div>

      {s.deviceLibrary && s.access !== 'granted' && (
        <div className="space-y-2 rounded-xl border border-amber-300/25 bg-amber-300/10 p-3 text-sm text-amber-200">
          <p>Чтобы показать песни с телефона, приложению нужно разрешение на доступ к музыке.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { void s.requestAccess() }} className={cn(pill, 'border-amber-300/60 bg-amber-300/10')}>Разрешить доступ</button>
            {s.access === 'denied' && <button onClick={s.openSettings} className={cn(pill, 'border-white/20 text-white/80')}>Открыть настройки приложения</button>}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">Папки с музыкой</p>
          <button onClick={() => { void s.addFolder() }} className={cn(pill, 'flex items-center gap-2 border-brand-500/50 bg-brand-600/20 text-brand-200')}><Icon name="plus" size={15} />Добавить папку</button>
        </div>
        {s.folders.length === 0
          ? <p className="text-xs text-white/50">Нужны, если музыка лежит там, где система её не ищет (например, на SD-карте или в папке загрузок). Вложенные папки просматриваются тоже.</p>
          : <ul className="space-y-1.5">
              {s.folders.map(f => (
                <li key={f.treeUri} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 px-3 py-1.5">
                  <span className="min-w-0 truncate text-sm">{f.name}</span>
                  <button onClick={() => s.removeFolder(f.treeUri)} aria-label={`Убрать папку ${f.name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/50 active:bg-white/10"><Icon name="x" size={15} /></button>
                </li>))}
            </ul>}
      </div>

      <div className="space-y-2">
        <p className="text-sm">Не показывать записи короче</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Минимальная длина">
          {MIN_OPTIONS.map(m => (
            <button key={m} aria-pressed={s.minSeconds === m} onClick={() => s.setMinSeconds(m)}
              className={cn(pill, s.minSeconds === m ? 'border-brand-400/70 bg-brand-600/25 text-brand-200' : 'border-white/15 text-white/70')}>{m === 0 ? 'Все' : `${m} с`}</button>))}
        </div>
        <p className="text-xs text-white/50">Отсекает звуки уведомлений и голосовые заметки. Применится при следующем обновлении списка.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => { void s.rescan() }} disabled={s.scanning} className={cn(pill, 'flex items-center gap-2 border-white/15 text-white/85 disabled:opacity-50')}>
          {s.scanning ? `Сканирую…${s.progress ? ` ${s.progress}` : ''}` : 'Обновить список'}
        </button>
        {s.hiddenCount > 0 && <button onClick={s.unhideAll} className={cn(pill, 'border-white/15 text-white/80')}>Вернуть скрытые ({s.hiddenCount})</button>}
        <span className="text-xs text-white/45">Треков: {trackCount}</span>
      </div>
      {s.message && <p role="status" className="text-xs text-amber-200">{s.message}</p>}
    </div>
  )
}
