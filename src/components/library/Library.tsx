import { useMemo, useState } from 'react'
import type { Track } from '@/types'
import type { CollectionsApi } from '@/hooks/useCollections'
import { MAX_PLAYLISTS, MAX_PLAYLIST_NAME, resolveQueue } from '@/utils/collections'
import { formatTime } from '@/utils/format'
import { cn } from '@/utils/cn'
import { TrackList, trackActionButton } from '@/components/player/TrackList'
import { Icon } from '@/components/ui/Icon'

interface Props {
  /** Треки, подходящие под поиск */
  tracks: Track[]
  /** Вся библиотека (для избранного и плейлистов) */
  allTracks: Track[]
  total: number
  currentId: string | null
  playing: boolean
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  onAdd: () => void
  query: string
  collections: CollectionsApi
  onPlayQueue: (ids: string[], label: string, startId?: string) => void
  onAddToPlaylist: (trackId: string) => void
}

type Tab = 'all' | 'fav' | 'lists'
const TABS: { id: Tab; label: string }[] = [{ id: 'all', label: 'Все' }, { id: 'fav', label: 'Избранное' }, { id: 'lists', label: 'Плейлисты' }]
const input = 'h-10 min-w-0 flex-1 rounded-full border border-white/10 bg-black/20 px-4 text-sm placeholder:text-white/35 focus:border-brand-500/60 focus:outline-none'
const pill = 'rounded-full border px-4 py-2 text-sm transition-colors'

export function Library({ tracks, allTracks, total, currentId, playing, onSelect, onRemove, onAdd, query, collections: c, onPlayQueue, onAddToPlaylist }: Props) {
  const [tab, setTab] = useState<Tab>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const visible = useMemo(() => new Set(tracks.map(t => t.id)), [tracks])
  const known = useMemo(() => new Set(allTracks.map(t => t.id)), [allTracks])
  const favTracks = useMemo(() => resolveQueue([...c.favorites].reverse(), allTracks), [c.favorites, allTracks])
  const playlist = c.playlists.find(p => p.id === openId) ?? null
  const listTracks = useMemo(() => (playlist ? resolveQueue(playlist.trackIds, allTracks) : []), [playlist, allTracks])
  const ready = (list: Track[]) => list.filter(t => t.status === 'ready').map(t => t.id)
  const dur = (list: Track[]) => list.reduce((s, t) => s + (t.duration ?? 0), 0)

  const switchTab = (t: Tab) => { setTab(t); setOpenId(null); setMessage(null); setRenaming(null); setConfirmDelete(false) }
  const createList = () => {
    const res = c.create(newName)
    if ('error' in res) { setMessage(res.error); return }
    setNewName(''); setMessage(null); setOpenId(res.id)
  }

  const header = (title: string, sub: string) => (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="truncate font-serif text-2xl font-medium">{title}</h2>
        <p className="text-sm text-white/50">{sub}</p>
      </div>
      <button onClick={onAdd} className="flex shrink-0 items-center gap-2 rounded-full border border-brand-500/50 bg-brand-600/20 px-4 py-2 text-sm text-brand-200 transition-colors hover:bg-brand-600/30">
        <Icon name="plus" size={16} />Источники</button>
    </div>
  )

  const common = { currentId, playing, favorites: c.favSet, onToggleFavorite: c.toggleFav, onAddToPlaylist }
  const shown = (list: Track[]) => (query ? list.filter(t => visible.has(t.id)) : list)

  return (
    <section className="panel space-y-4 p-5 lg:p-6" aria-label="Библиотека">
      {header('Библиотека', total === 0 ? 'Пока пусто' : query && tab === 'all' ? `Найдено ${tracks.length} из ${total}` : `Треков: ${total} · избранных: ${favTracks.length} · плейлистов: ${c.playlists.length}`)}

      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 p-1" role="tablist" aria-label="Разделы библиотеки">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => switchTab(t.id)}
            className={cn('rounded-xl px-2 py-2.5 text-sm transition-colors', tab === t.id ? 'bg-brand-600/25 text-brand-200' : 'text-white/70 hover:bg-white/[0.06]')}>{t.label}</button>))}
      </div>

      {tab === 'all' && (
        <TrackList tracks={tracks} onSelect={onSelect} onRemove={onRemove} {...common}
          emptyText={total === 0 ? 'Музыка не найдена. Откройте «Источники»: разрешите доступ к музыке телефона или добавьте папку.' : 'Ничего не найдено'} className="max-h-[60vh]" />)}

      {tab === 'fav' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-white/50">{favTracks.length > 0 ? `${favTracks.length} · ${formatTime(dur(favTracks))}` : ''}</p>
            <button onClick={() => onPlayQueue(ready(shown(favTracks)), 'Избранное')} disabled={ready(shown(favTracks)).length === 0}
              className={cn(pill, 'flex items-center gap-2 border-brand-500/50 bg-brand-600/20 text-brand-200 hover:bg-brand-600/30 disabled:opacity-35')}><Icon name="play" size={14} />Играть избранное</button>
          </div>
          <TrackList tracks={shown(favTracks)} onSelect={id => onPlayQueue(ready(shown(favTracks)), 'Избранное', id)} {...common}
            emptyText={favTracks.length === 0 ? 'Нажмите на сердечко у трека, чтобы добавить его сюда. Клавиша L — для текущего трека.' : 'Ничего не найдено'} className="max-h-[60vh]" />
        </div>)}

      {tab === 'lists' && !playlist && (
        <div className="space-y-4">
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); createList() }}>
            <input value={newName} onChange={e => { setNewName(e.target.value); setMessage(null) }} maxLength={MAX_PLAYLIST_NAME} placeholder="Название нового плейлиста" aria-label="Название нового плейлиста" className={input} />
            <button type="submit" className="h-10 shrink-0 rounded-full border border-brand-500/50 bg-brand-600/25 px-4 text-sm text-brand-200 transition-colors hover:bg-brand-600/35">Создать</button>
          </form>
          {message && <p role="alert" className="text-xs text-amber-300">{message}</p>}
          {c.playlists.length === 0
            ? <p className="px-1 py-6 text-center text-sm text-white/40">Плейлистов пока нет. Создайте первый или добавьте трек кнопкой «В плейлист» (до {MAX_PLAYLISTS}).</p>
            : <ul className="space-y-1.5" aria-label="Плейлисты">
                {c.playlists.map(p => {
                  const list = resolveQueue(p.trackIds, allTracks)
                  return (
                    <li key={p.id} className="flex items-center gap-1 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/[0.05]">
                      <button onClick={() => { setOpenId(p.id); setMessage(null) }} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-graphite-700 text-brand-300"><Icon name="list" size={20} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{p.name}</span>
                          <span className="block text-xs text-white/45">{list.length === 0 ? 'Пусто' : `Треков: ${list.length} · ${formatTime(dur(list))}`}</span>
                        </span>
                      </button>
                      <button onClick={() => onPlayQueue(ready(list), p.name)} disabled={ready(list).length === 0} aria-label={`Играть плейлист ${p.name}`} title="Играть" className={cn(trackActionButton, 'disabled:opacity-30')}><Icon name="play" size={15} /></button>
                    </li>)
                })}
              </ul>}
        </div>)}

      {tab === 'lists' && playlist && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => { setOpenId(null); setRenaming(null); setConfirmDelete(false); setMessage(null) }} aria-label="К списку плейлистов" className={cn(trackActionButton, 'border border-white/10')}><Icon name="back" size={16} /></button>
            {renaming === playlist.id
              ? <form className="flex min-w-0 flex-1 gap-2" onSubmit={e => { e.preventDefault(); const err = c.rename(playlist.id, newName); if (err) setMessage(err); else { setRenaming(null); setMessage(null) } }}>
                  <input autoFocus value={newName} onChange={e => { setNewName(e.target.value); setMessage(null) }} maxLength={MAX_PLAYLIST_NAME} aria-label="Новое название плейлиста" className={input} />
                  <button type="submit" className="h-10 shrink-0 rounded-full border border-brand-500/50 bg-brand-600/25 px-4 text-sm text-brand-200">Готово</button>
                  <button type="button" onClick={() => { setRenaming(null); setMessage(null) }} className="h-10 shrink-0 rounded-full border border-white/15 px-4 text-sm text-white/70">Отмена</button>
                </form>
              : <>
                  <h3 className="min-w-0 flex-1 truncate font-serif text-xl font-medium">{playlist.name}</h3>
                  <button onClick={() => { setRenaming(playlist.id); setNewName(playlist.name); setMessage(null) }} aria-label="Переименовать плейлист" title="Переименовать" className={trackActionButton}><Icon name="pencil" size={15} /></button>
                </>}
          </div>
          {message && <p role="alert" className="text-xs text-amber-300">{message}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => onPlayQueue(ready(shown(listTracks)), playlist.name)} disabled={ready(shown(listTracks)).length === 0}
              className={cn(pill, 'flex items-center gap-2 border-brand-500/50 bg-brand-600/20 text-brand-200 hover:bg-brand-600/30 disabled:opacity-35')}><Icon name="play" size={14} />Играть</button>
            <span className="text-sm text-white/50">{listTracks.length > 0 ? `${listTracks.length} · ${formatTime(dur(listTracks))}` : ''}</span>
            <span className="flex-1" />
            {confirmDelete
              ? <>
                  <button onClick={() => { c.remove(playlist.id); setOpenId(null); setConfirmDelete(false) }} className={cn(pill, 'border-amber-300/60 bg-amber-300/10 text-amber-200')}>Да, удалить плейлист</button>
                  <button onClick={() => setConfirmDelete(false)} className={cn(pill, 'border-white/15 text-white/70')}>Отмена</button>
                </>
              : <button onClick={() => setConfirmDelete(true)} className={cn(pill, 'flex items-center gap-2 border-white/15 text-white/80 hover:border-amber-300/60 hover:text-amber-200')}><Icon name="trash" size={14} />Удалить</button>}
          </div>
          <TrackList tracks={shown(listTracks)} onSelect={id => onPlayQueue(ready(shown(listTracks)), playlist.name, id)} {...common}
            renderActions={(t, i) => {
              return (
                <>
                  {!query && <>
                    <button onClick={() => c.move(playlist.id, t.id, -1, id => known.has(id))} disabled={i === 0} aria-label={`Выше: ${t.title}`} title="Выше" className={cn(trackActionButton, 'disabled:opacity-25')}><Icon name="up" size={16} /></button>
                    <button onClick={() => c.move(playlist.id, t.id, 1, id => known.has(id))} disabled={i === listTracks.length - 1} aria-label={`Ниже: ${t.title}`} title="Ниже" className={cn(trackActionButton, 'disabled:opacity-25')}><Icon name="down" size={16} /></button>
                  </>}
                  <button onClick={() => c.take(playlist.id, t.id)} aria-label={`Убрать из плейлиста: ${t.title}`} title="Убрать из плейлиста" className={trackActionButton}><Icon name="x" size={14} /></button>
                </>)
            }}
            emptyText={listTracks.length === 0 ? 'Плейлист пуст. Добавляйте треки кнопкой «В плейлист» в библиотеке или в очереди.' : 'Ничего не найдено'} className="max-h-[60vh]" />
        </div>)}
    </section>
  )
}
