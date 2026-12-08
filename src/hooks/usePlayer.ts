import { useCallback, useEffect, useRef, useState } from 'react'
import type { Track } from '@/types'
import { DecodeError, getEngine } from '@/audio/AudioEngine'
import { loadSettings, saveSettings, type RepeatMode } from '@/utils/storage'
import { pickNext } from '@/utils/playOrder'
import type { LibraryRecord } from '@/utils/libraryDb'
import { artUrl, isNative, remoteSource, saveBlobToMusic } from '@/native/auraMedia'
import { orderForPlayback } from '@/utils/collections'
import { MAX_RATE, MIN_RATE } from '@/audio/AudioEngine'
import type { SleepMode } from '@/utils/sleep'

export type { RepeatMode }

/** Очередь воспроизведения из избранного или плейлиста: следующий/предыдущий трек выбираются только из неё. */
export interface PlayQueue { ids: string[]; label: string }

export type PlayerApi = ReturnType<typeof usePlayer>

export function usePlayer() {
  const engine = getEngine()
  const [saved] = useState(loadSettings)
  const [tracks, setTracks] = useState<Track[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [volume, setVolumeState] = useState(saved.volume)
  const [shuffle, setShuffle] = useState(saved.shuffle)
  const [repeat, setRepeat] = useState<RepeatMode>(saved.repeat)
  const [notice, setNotice] = useState<string | null>(null)
  const [seekCount, setSeekCount] = useState(0)
  const [speed, setSpeedState] = useState(1)
  const [crossfade, setCrossfadeState] = useState(saved.crossfade)
  const [sleep, setSleepState] = useState<{ mode: SleepMode; remaining: number }>({ mode: 'off', remaining: 0 })
  const [exporting, setExporting] = useState<number | null>(null) // null — не идёт, 0..1 — прогресс
  const [queue, setQueueState] = useState<PlayQueue | null>(null)

  const tracksRef = useRef(tracks); tracksRef.current = tracks
  const currentRef = useRef(currentId); currentRef.current = currentId
  const playingRef = useRef(playing); playingRef.current = playing
  const shuffleRef = useRef(shuffle); shuffleRef.current = shuffle
  const repeatRef = useRef(repeat); repeatRef.current = repeat
  const queueRef = useRef<PlayQueue | null>(null)
  const playedRef = useRef(new Set<string>())
  const historyRef = useRef<string[]>([])
  const shuffleCache = useRef<{ from: string | null; to: string } | null>(null)

  const patch = useCallback((id: string, p: Partial<Track>) => setTracks(t => t.map(x => (x.id === id ? { ...x, ...p } : x))), [])
  const setPlayingBoth = (v: boolean) => { playingRef.current = v; setPlaying(v) }
  const setQueue = (q: PlayQueue | null) => { queueRef.current = q; setQueueState(q) }
  /** Готовые треки в порядке воспроизведения: вся библиотека или активная очередь (избранное / плейлист). */
  const readyIds = () => {
    return orderForPlayback(tracksRef.current.filter(t => t.status === 'ready').map(t => t.id), queueRef.current?.ids ?? null)
  }

  useEffect(() => { saveSettings({ lastTrack: currentId }) }, [currentId])

  useEffect(() => { engine.setVolume(volume / 100) }, [engine, volume])
  useEffect(() => { saveSettings({ volume, shuffle, repeat, crossfade }) }, [volume, shuffle, repeat, crossfade])
  useEffect(() => { engine.setCrossfade(crossfade) }, [engine, crossfade])
  useEffect(() => { engine.setRate(speed) }, [engine, speed])

  /** Какой трек играть следом (auto — трек закончился сам). В shuffle выбор запоминается, чтобы его можно было заранее декодировать. */
  const peekNext = useCallback((auto: boolean): string | null => {
    const ids = readyIds()
    const cur = currentRef.current
    if (auto && repeatRef.current === 'one') return cur
    const c = shuffleCache.current
    if (shuffleRef.current && c && c.from === cur && ids.includes(c.to)) return c.to
    const to = pickNext({ ids, current: cur, shuffle: shuffleRef.current, repeat: repeatRef.current, played: playedRef.current, random: Math.random }, auto)
    if (auto && shuffleRef.current && to && to !== cur) shuffleCache.current = { from: cur, to }
    return to
  }, [])

  const preloadNext = useCallback(() => {
    const to = peekNext(true)
    if (to && to !== currentRef.current) engine.preload(to)
  }, [engine, peekNext])

  const start = useCallback((id: string, from?: number, fadeSec?: number) => {
    setPlayingBoth(true)
    const ids = readyIds()
    if (ids.length > 0 && ids.every(x => playedRef.current.has(x))) playedRef.current.clear() // новый круг
    playedRef.current.add(id)
    engine.play(id, from, fadeSec !== undefined ? { fadeSec } : undefined).then(() => {
      if (currentRef.current !== id) return
      const known = tracksRef.current.find(t => t.id === id)
      const d = engine.getDuration()
      if (known && known.duration === null && d > 0) patch(id, { duration: d })
      preloadNext()
    }).catch((e: unknown) => {
      if (e instanceof DecodeError) { patch(id, { status: 'error', error: e.message }); setNotice(e.message) }
      else setNotice(e instanceof Error ? e.message : 'Не удалось начать воспроизведение')
      if (currentRef.current === id) setPlayingBoth(false)
    })
  }, [engine, patch, preloadNext])

  const goTo = useCallback((id: string, autoplay: boolean, fromHistory = false, fadeSec?: number) => {
    const prev = currentRef.current
    if (!fromHistory && prev && prev !== id) historyRef.current = [...historyRef.current.slice(-49), prev]
    shuffleCache.current = null
    setCurrentId(id); currentRef.current = id; setPosition(0)
    if (autoplay) start(id, 0, fadeSec)
    else { engine.cue(id); setPlayingBoth(false) }
  }, [engine, start])

  useEffect(() => {
    engine.onEnded = () => {
      const to = peekNext(true)
      if (to) goTo(to, true)
      else { setPlayingBoth(false); setPosition(0) }
    }
    engine.onError = msg => setNotice(msg)
    // кроссфейд: следующий трек стартует заранее, пока текущий ещё играет
    engine.onCrossfadeDue = fadeSec => { const to = peekNext(true); if (to) goTo(to, true, false, fadeSec) }
    engine.onSleepStop = () => { setPlayingBoth(false); setPosition(engine.getPosition()); setSleepState({ mode: 'off', remaining: 0 }) }
    return () => { engine.onEnded = null; engine.onError = null; engine.onCrossfadeDue = null; engine.onSleepStop = null }
  }, [engine, goTo, peekNext])

  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => setPosition(engine.getPosition()), 100)
    return () => window.clearInterval(t)
  }, [playing, engine])

  const exportingRef = useRef(false)

  /**
   * Подменяет состав библиотеки результатом сканирования. Треки с прежними id сохраняют состояние (в том числе ошибку декодирования),
   * исчезнувшие — выгружаются из движка; если исчез текущий — выбирается соседний.
   */
  const setLibrary = useCallback((records: LibraryRecord[]) => {
    const prev = new Map(tracksRef.current.map(t => [t.id, t]))
    const keep = new Set<string>()
    const next = records.map<Track>(r => {
      keep.add(r.id)
      const old = prev.get(r.id)
      if (old && old.uri === r.uri) return { ...old, title: r.title, artist: r.artist, album: r.album, size: r.size, key: r.key, duration: r.duration ?? old.duration }
      engine.register(r.id, remoteSource(r.uri), r.duration)
      return { id: r.id, key: r.key, uri: r.uri, album: r.album, size: r.size, addedAt: r.addedAt, title: r.title, artist: r.artist, duration: r.duration, status: 'ready', cover: artUrl(r.uri, 512) }
    })
    let lostCurrent = false
    for (const id of prev.keys()) {
      if (keep.has(id)) continue
      if (id === currentRef.current) lostCurrent = true
      engine.unload(id); playedRef.current.delete(id)
    }
    shuffleCache.current = null
    const q = queueRef.current
    if (q) { const ids = q.ids.filter(x => keep.has(x)); if (ids.length !== q.ids.length) setQueue(ids.length > 0 ? { ...q, ids } : null) }
    tracksRef.current = next
    setTracks(next)
    const ready = next.filter(t => t.status === 'ready')
    if (lostCurrent) {
      setPlayingBoth(false); setPosition(0)
      const nextId = ready[0]?.id ?? null
      currentRef.current = nextId; setCurrentId(nextId); engine.cue(nextId)
    } else if (!currentRef.current && ready.length > 0) {
      const id = ready.find(t => t.id === saved.lastTrack)?.id ?? ready[0].id
      currentRef.current = id; setCurrentId(id); engine.cue(id)
    }
  }, [engine, saved.lastTrack])

  /** Выбор трека из всей библиотеки: активная очередь сбрасывается. */
  const select = useCallback((id: string) => {
    const t = tracksRef.current.find(x => x.id === id)
    if (!t || t.status !== 'ready') return
    if (queueRef.current) { setQueue(null); playedRef.current = new Set(currentRef.current ? [currentRef.current] : []); shuffleCache.current = null }
    if (id === currentRef.current) return
    goTo(id, playingRef.current)
  }, [goTo])

  /** Выбор трека из поиска: сразу запускает воспроизведение, даже если плеер стоял на паузе. */
  const playNow = useCallback((id: string) => {
    const t = tracksRef.current.find(x => x.id === id)
    if (!t || t.status !== 'ready') return
    if (queueRef.current) { setQueue(null); playedRef.current = new Set(currentRef.current ? [currentRef.current] : []); shuffleCache.current = null }
    engine.init()
    if (id === currentRef.current) { if (!playingRef.current) start(id, engine.getPosition() || 0) }
    else goTo(id, true)
  }, [engine, goTo, start])

  /** Играть набор треков (избранное, плейлист) с выбранного (по умолчанию — первого готового); дальше — только из этого набора. */
  const playQueue = useCallback((ids: string[], label: string, startId?: string) => {
    const ready = new Set(tracksRef.current.filter(t => t.status === 'ready').map(t => t.id))
    const list = ids.filter(id => ready.has(id))
    if (list.length === 0) return
    const start0 = startId && list.includes(startId) ? startId : list[0]
    engine.init()
    setQueue({ ids: list, label })
    playedRef.current = new Set(); shuffleCache.current = null
    if (start0 === currentRef.current) { if (!playingRef.current) start(start0, engine.getPosition() || 0) }
    else goTo(start0, true)
  }, [engine, goTo, start])

  const clearQueue = useCallback(() => { setQueue(null); playedRef.current = new Set(currentRef.current ? [currentRef.current] : []); shuffleCache.current = null }, [])

  const togglePlay = useCallback(() => {
    const id = currentRef.current
    const t = tracksRef.current.find(x => x.id === id)
    if (!id || t?.status !== 'ready') return
    if (playingRef.current) { engine.pause(); setPlayingBoth(false); setPosition(engine.getPosition()) }
    else start(id)
  }, [engine, start])

  const next = useCallback(() => {
    const to = peekNext(false)
    if (to && to !== currentRef.current) goTo(to, playingRef.current)
    else { engine.seek(0); setPosition(0) }
  }, [engine, goTo, peekNext])

  const prev = useCallback(() => {
    if (engine.getPosition() > 3) { engine.seek(0); setPosition(0); return }
    const ids = readyIds()
    if (shuffleRef.current) {
      while (historyRef.current.length) {
        const id = historyRef.current[historyRef.current.length - 1]
        historyRef.current = historyRef.current.slice(0, -1)
        if (ids.includes(id)) { goTo(id, playingRef.current, true); return }
      }
      engine.seek(0); setPosition(0); return
    }
    const i = ids.indexOf(currentRef.current ?? '')
    if (i < 0 || ids.length < 2) { engine.seek(0); setPosition(0); return }
    goTo(ids[(i - 1 + ids.length) % ids.length], playingRef.current)
  }, [engine, goTo])

  const toggleShuffle = useCallback(() => {
    shuffleCache.current = null
    playedRef.current = new Set(currentRef.current ? [currentRef.current] : [])
    setShuffle(s => !s)
  }, [])
  const cycleRepeat = useCallback(() => setRepeat(r => (r === 'none' ? 'all' : r === 'all' ? 'one' : 'none')), [])

  const seek = useCallback((t: number) => { engine.seek(t); setPosition(t); setSeekCount(c => c + 1) }, [engine])
  const setVolume = useCallback((v: number) => setVolumeState(v), [])

  const dismissNotice = useCallback(() => setNotice(null), [])

  const setSpeed = useCallback((v: number) => setSpeedState(Math.min(Math.max(Math.round(v * 100) / 100, MIN_RATE), MAX_RATE)), [])
  const setCrossfade = useCallback((v: number) => setCrossfadeState(Math.min(Math.max(Math.round(v), 0), 12)), [])

  const setSleep = useCallback((mode: SleepMode, minutes = 0) => {
    engine.setSleepTimer(mode, minutes)
    setSleepState(engine.getSleep())
  }, [engine])
  // пока таймер идёт, раз в секунду обновляем остаток
  useEffect(() => {
    if (sleep.mode === 'off') return
    const t = window.setInterval(() => setSleepState(engine.getSleep()), 1000)
    return () => window.clearInterval(t)
  }, [sleep.mode, engine])

  /** Сохраняет текущий трек в WAV (16 бит) со всеми настройками зала и эквалайзера. */
  const exportWav = useCallback(async () => {
    const id = currentRef.current
    const t = tracksRef.current.find(x => x.id === id)
    if (!id || t?.status !== 'ready' || exportingRef.current) return
    exportingRef.current = true
    setExporting(0)
    try {
      const { blob, warnings } = await engine.exportProcessed(id, p => setExporting(p / 2))
      const name = `${t.artist} - ${t.title} (AURA)`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      if (!isNative()) throw new Error('сохранение работает только в приложении')
      const place = await saveBlobToMusic(blob, `${name}.wav`, p => setExporting(0.5 + p / 2))
      const base = `Сохранено: ${place}`
      setNotice(warnings.length ? `${base}. Без части обработки: ${warnings.join(', ')} недоступно на этом устройстве.` : base)
    } catch (e) {
      setNotice(`Не удалось сохранить WAV: ${e instanceof Error ? e.message : 'неизвестная ошибка'}`)
    } finally {
      exportingRef.current = false
      setExporting(null)
    }
  }, [engine])

  return { tracks, setLibrary, queue, playQueue, clearQueue, currentId, playing, position, volume, shuffle, repeat, notice, select, playNow, togglePlay, next, prev, toggleShuffle, cycleRepeat, seek, setVolume, dismissNotice, seekCount, speed, setSpeed, crossfade, setCrossfade, sleep, setSleep, exporting, exportWav }
}
