import type { ReactNode } from 'react'
import type { Track } from '@/types'
import { formatTime } from '@/utils/format'
import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'
import { Cover } from '@/components/ui/Cover'

interface Props {
  tracks: Track[]
  currentId: string | null
  playing: boolean
  onSelect: (id: string) => void
  onRemove?: (id: string) => void
  /** Избранное: отметки-сердечки */
  favorites?: ReadonlySet<string>
  onToggleFavorite?: (id: string) => void
  /** Открыть выбор плейлиста для трека */
  onAddToPlaylist?: (id: string) => void
  /** Свои кнопки справа (порядок в плейлисте и т. п.) */
  renderActions?: (t: Track, index: number) => ReactNode
  emptyText: string
  className?: string
}

const status = (t: Track): string => (t.status === 'decoding' ? 'Чтение файла…' : t.status === 'error' ? t.error ?? 'Ошибка' : t.artist)
const btn = 'grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/35 transition-colors hover:bg-white/10 hover:text-white'

export function TrackList({ tracks, currentId, playing, onSelect, onRemove, favorites, onToggleFavorite, onAddToPlaylist, renderActions, emptyText, className }: Props) {
  if (tracks.length === 0) return <p className="px-1 py-6 text-center text-sm text-white/40">{emptyText}</p>
  return (
    <ul className={cn('space-y-1.5 overflow-y-auto overscroll-contain pr-1', className)}>
      {tracks.map((t, i) => {
        const active = t.id === currentId
        const fav = favorites?.has(t.id) === true
        return (
          <li key={t.id} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 56px' }} className={cn('group flex items-center gap-1 rounded-xl px-2 py-1.5 transition-colors', active ? 'bg-brand-600/20 ring-1 ring-brand-500/30' : 'hover:bg-white/[0.05]')}>
            <button onClick={() => onSelect(t.id)} disabled={t.status !== 'ready'} className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:opacity-60">
              <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-graphite-700">
                <Cover src={t.cover} />
                {active && playing && <span className="absolute inset-0 grid place-items-center bg-black/40 text-brand-300"><Icon name="now" size={16} /></span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-sm', active && 'text-brand-200')}>{t.title}</span>
                <span className={cn('block truncate text-xs', t.status === 'error' ? 'text-amber-300' : 'text-white/45')}>{status(t)}</span>
              </span>
              <span className="text-xs tabular-nums text-white/45">{t.duration !== null ? formatTime(t.duration) : ''}</span>
            </button>
            {onToggleFavorite && t.status === 'ready' && (
              <button onClick={() => onToggleFavorite(t.id)} aria-pressed={fav} aria-label={fav ? `Убрать из избранного: ${t.title}` : `В избранное: ${t.title}`} title={fav ? 'Убрать из избранного' : 'В избранное'}
                className={cn(btn, fav && 'text-brand-300')}><Icon name={fav ? 'heart-fill' : 'heart'} size={16} /></button>)}
            {onAddToPlaylist && t.status === 'ready' && (
              <button onClick={() => onAddToPlaylist(t.id)} aria-label={`Добавить в плейлист: ${t.title}`} title="В плейлист" className={btn}><Icon name="list-plus" size={16} /></button>)}
            {renderActions?.(t, i)}
            {onRemove && <button onClick={() => onRemove(t.id)} aria-label={`Скрыть ${t.title}`} title="Скрыть из библиотеки приложения (файл на телефоне останется)" className={btn}><Icon name="x" size={14} /></button>}
          </li>
        )
      })}
    </ul>
  )
}

export const trackActionButton = btn
