import { useState } from 'react'
import type { PlayerApi } from '@/hooks/usePlayer'
import { formatTime } from '@/utils/format'
import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'
import { Cover } from '@/components/ui/Cover'
import { Marquee } from '@/components/ui/Marquee'
import { useCoverGestures } from '@/hooks/useCoverGestures'
import { PlayerTools } from './PlayerTools'
import { SideBars } from '@/components/visualizer/SideBars'
import { PresetCarousel, type CarouselItem } from '@/components/presets/PresetCarousel'

interface Props {
  player: PlayerApi
  dsp: boolean
  preset: string | null
  presetItems: CarouselItem[]
  onPreset: (name: string) => void
  onAdd: () => void
  onOpenEq: () => void
  favorite: boolean
  onToggleFavorite: () => void
  onAddToPlaylist: () => void
}

export function NowPlaying({ player: p, dsp, preset, presetItems, onPreset, onAdd, onOpenEq, favorite, onToggleFavorite, onAddToPlaylist }: Props) {
  const [scrub, setScrub] = useState<number | null>(null)
  const track = p.tracks.find(t => t.id === p.currentId)
  const duration = track?.duration ?? 0
  const canPlay = track?.status === 'ready'
  const shown = scrub ?? p.position
  const commit = () => { if (scrub !== null) { p.seek(scrub); setScrub(null) } }
  const repeatLabel = p.repeat === 'none' ? 'выкл' : p.repeat === 'all' ? 'все треки' : 'один трек'
  const cover = useCoverGestures({ enabled: canPlay, onTap: () => (track ? (canPlay ? p.togglePlay() : undefined) : onAdd()), onNext: p.next, onPrev: p.prev })
  const small = 'grid h-12 w-12 place-items-center rounded-full transition-colors disabled:opacity-30'

  return (
    <section className="min-w-0 max-w-full space-y-5 py-1" aria-label="Сейчас играет">
      <div className="flex items-center justify-center gap-2 sm:gap-6">
        <SideBars mirror className="h-24 w-12 sm:h-40 sm:w-28 md:w-40" />
        <button {...cover} aria-label={track ? `Обложка: ${track.title}. Нажмите, чтобы ${p.playing ? 'поставить на паузу' : 'играть'}; свайп — смена трека` : 'Добавить музыку'}
          style={{ touchAction: 'pan-y' }}
          className={cn('relative aspect-square w-52 shrink-0 select-none overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-brand-800 via-graphite-800 to-ink shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] sm:w-72', !track && 'cursor-pointer')}>
          {track
            ? <Cover key={track.id} src={track.cover} size={72} className="pointer-events-none h-full w-full object-cover" />
            : <span className="grid h-full place-items-center"><span className="flex flex-col items-center gap-3 text-white/50"><Cover size={72} /><span className="text-sm">Добавьте музыку</span></span></span>}
        </button>
        <SideBars className="h-24 w-12 sm:h-40 sm:w-28 md:w-40" />
      </div>

      <div className="min-w-0 text-center">
        <h2 className="min-w-0 px-4 font-serif text-3xl font-medium tracking-wide sm:text-4xl"><Marquee shrink text={track?.title ?? 'Нет трека'} /></h2>
        <p className="mt-1 px-4 text-sm text-brand-300/90"><Marquee text={track?.artist ?? 'Разрешите доступ к музыке телефона'} /></p>
        {canPlay && (
          <div className="mt-2 flex justify-center gap-2">
            <button onClick={onToggleFavorite} aria-pressed={favorite} aria-label={favorite ? 'Убрать из избранного' : 'В избранное'} title={favorite ? 'Убрать из избранного' : 'В избранное'}
              className={cn('grid h-10 w-10 place-items-center rounded-full transition-colors hover:bg-white/10', favorite ? 'text-brand-300' : 'text-white/50 hover:text-white')}><Icon name={favorite ? 'heart-fill' : 'heart'} size={19} /></button>
            <button onClick={onAddToPlaylist} aria-label="Добавить в плейлист" title="В плейлист"
              className="grid h-10 w-10 place-items-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white"><Icon name="list-plus" size={19} /></button>
          </div>)}
      </div>

      <div className="mx-auto flex w-full max-w-xl items-center gap-3">
        <span className="w-10 text-right text-xs tabular-nums text-white/50">{formatTime(shown)}</span>
        <input type="range" aria-label="Перемотка" min={0} max={duration || 1} step={0.1} value={Math.min(shown, duration || 1)} disabled={!canPlay}
          onChange={e => setScrub(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
        <span className="w-10 text-xs tabular-nums text-white/50">{formatTime(duration)}</span>
      </div>

      <div className="flex items-start justify-center gap-4 sm:gap-7">
        <div className="flex flex-col items-center gap-1">
          <button onClick={p.toggleShuffle} aria-pressed={p.shuffle} aria-label="Перемешать"
            className={cn(small, p.shuffle ? 'bg-brand-600/30 text-brand-200' : 'text-white/50 hover:text-white')}><Icon name="shuffle" size={19} /></button>
          <span className="text-[10px] text-white/40">Перемешать</span>
        </div>
        <button className={cn(small, 'mt-2 text-white/80 hover:bg-white/10')} disabled={!canPlay} onClick={p.prev} aria-label="Предыдущий"><Icon name="prev" size={22} /></button>
        <button className="glow grid h-[4.5rem] w-[4.5rem] place-items-center rounded-full bg-brand-500 text-onbrand transition-transform disabled:opacity-40 disabled:shadow-none"
          disabled={!canPlay} onClick={p.togglePlay} aria-label={p.playing ? 'Пауза' : 'Играть'}><Icon name={p.playing ? 'pause' : 'play'} size={26} /></button>
        <button className={cn(small, 'mt-2 text-white/80 hover:bg-white/10')} disabled={!canPlay} onClick={p.next} aria-label="Следующий"><Icon name="next" size={22} /></button>
        <div className="flex flex-col items-center gap-1">
          <button onClick={p.cycleRepeat} aria-pressed={p.repeat !== 'none'} aria-label={`Повтор: ${repeatLabel}`} title={`Повтор: ${repeatLabel}`}
            className={cn(small, p.repeat !== 'none' ? 'bg-brand-600/30 text-brand-200' : 'text-white/50 hover:text-white')}><Icon name={p.repeat === 'one' ? 'repeat-one' : 'repeat'} size={19} /></button>
          <span className="text-[10px] text-white/40">Повтор</span>
        </div>
      </div>

      <p className="text-center text-xs text-white/45">
        {dsp ? `Пространство: ${preset ?? 'свои настройки'}` : 'DSP выключен — оригинальный звук'}{p.queue ? ` · играет: ${p.queue.label}` : ''}
      </p>

      <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-white/50">
          <Icon name="volume" size={16} />
          <input type="range" aria-label="Громкость" min={0} max={100} value={p.volume} onChange={e => p.setVolume(Number(e.target.value))} />
          <span className="w-7 text-right text-xs tabular-nums text-brand-300">{p.volume}</span>
        </div>
        <button onClick={onOpenEq} aria-label="Открыть эквалайзер" title="Эквалайзер" className="rounded-full p-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white"><Icon name="eq" size={18} /></button>
      </div>

      <PlayerTools player={p} canPlay={canPlay} />

      <PresetCarousel items={presetItems} active={preset} onSelect={onPreset} />
    </section>
  )
}
