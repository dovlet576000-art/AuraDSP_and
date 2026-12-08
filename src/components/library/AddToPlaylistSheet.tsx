import { useEffect, useRef, useState } from 'react'
import type { Track } from '@/types'
import type { Playlist } from '@/utils/collections'
import { MAX_PLAYLISTS, MAX_PLAYLIST_NAME } from '@/utils/collections'
import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'

interface Props {
  track: Track
  playlists: Playlist[]
  onToggle: (playlistId: string, has: boolean) => void
  /** Создаёт плейлист с этим треком; возвращает текст ошибки или null */
  onCreate: (name: string) => string | null
  onClose: () => void
}

/** Окно «В плейлист»: на телефоне выезжает снизу, на широком экране — по центру. */
export function AddToPlaylistSheet({ track, playlists, onToggle, onCreate, onClose }: Props) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  // onClose приходит новой функцией при каждой перерисовке приложения (плеер обновляется 10 раз в секунду), поэтому держим её в ref:
  // иначе фокус возвращался бы на кнопку «Закрыть» посреди набора названия
  const closeFn = useRef(onClose); closeFn.current = onClose
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeFn.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const create = () => {
    const err = onCreate(name)
    if (err) setError(err); else onClose()
  }

  return (
    <div data-no-hotkeys className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label="Добавить в плейлист"
        className="max-h-[85dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl border border-white/10 bg-graphite-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-serif text-xl font-medium">В плейлист</h3>
            <p className="truncate text-sm text-white/50">{track.title}</p>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="Закрыть" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"><Icon name="x" size={17} /></button>
        </div>

        {playlists.length > 0 && (
          <ul className="space-y-1" aria-label="Плейлисты">
            {playlists.map(p => {
              const has = p.trackIds.includes(track.id)
              return (
                <li key={p.id}>
                  <button onClick={() => onToggle(p.id, has)} aria-pressed={has}
                    className={cn('flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors', has ? 'bg-brand-600/20 text-brand-200' : 'hover:bg-white/[0.06]')}>
                    <span className="min-w-0 truncate">{p.name}<span className="ml-2 text-xs text-white/40">{p.trackIds.length}</span></span>
                    {has && <Icon name="check" size={16} />}
                  </button>
                </li>)
            })}
          </ul>)}

        <form className="space-y-2" onSubmit={e => { e.preventDefault(); create() }}>
          <div className="flex gap-2">
            <input value={name} onChange={e => { setName(e.target.value); setError(null) }} maxLength={MAX_PLAYLIST_NAME} placeholder="Новый плейлист" aria-label="Название нового плейлиста" disabled={playlists.length >= MAX_PLAYLISTS}
              className="h-10 min-w-0 flex-1 rounded-full border border-white/10 bg-black/20 px-4 text-sm placeholder:text-white/35 focus:border-brand-500/60 focus:outline-none disabled:opacity-40" />
            <button type="submit" disabled={playlists.length >= MAX_PLAYLISTS} className="h-10 shrink-0 rounded-full border border-brand-500/50 bg-brand-600/25 px-4 text-sm text-brand-200 transition-colors hover:bg-brand-600/35 disabled:opacity-40">Создать</button>
          </div>
          {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
        </form>
      </div>
    </div>
  )
}
