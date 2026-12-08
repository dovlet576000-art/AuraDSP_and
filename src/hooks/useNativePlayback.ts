import { useEffect, useRef } from 'react'
import type { Track } from '@/types'
import type { PlayerApi } from '@/hooks/usePlayer'
import { AuraMedia, isNative } from '@/native/auraMedia'

/**
 * Связь с Android: уведомление с кнопками, экран блокировки, гарнитура и фоновое воспроизведение.
 * Состояние отправляется только при смене трека, паузе/старте, перемотке и скорости — система сама считает позицию.
 */
export function useNativePlayback(player: PlayerApi, track: Track | undefined): void {
  const ref = useRef(player); ref.current = player
  const asked = useRef(false)

  useEffect(() => {
    if (!isNative()) return
    const sub = AuraMedia.addListener('mediaAction', e => {
      const p = ref.current
      switch (e.action) {
        case 'play': if (!p.playing) p.togglePlay(); break
        case 'pause': if (p.playing) p.togglePlay(); break
        case 'next': p.next(); break
        case 'prev': p.prev(); break
        case 'seekTo': p.seek(e.position); break
      }
    })
    return () => { void sub.then(h => h.remove()) }
  }, [])

  const duration = track?.duration ?? 0
  useEffect(() => {
    if (!isNative()) return
    if (!track) { void AuraMedia.stopNowPlaying().catch(() => undefined); return }
    if (player.playing && !asked.current) { asked.current = true; void AuraMedia.requestNotifications().catch(() => undefined) }
    void AuraMedia.setNowPlaying({
      title: track.title, artist: track.artist, uri: track.uri, playing: player.playing,
      position: ref.current.position, duration, rate: player.speed
    }).catch(() => undefined)
  }, [track?.id, track?.title, track?.artist, player.playing, player.seekCount, player.speed, duration]) // eslint-disable-line react-hooks/exhaustive-deps
}
