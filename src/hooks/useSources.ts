import { useCallback, useEffect, useRef, useState } from 'react'
import { AuraMedia, isNative, type DeviceTrack } from '@/native/auraMedia'
import { libraryDb, type LibraryRecord } from '@/utils/libraryDb'
import { loadSettings, saveSettings, type MusicFolder } from '@/utils/storage'

export type AccessState = 'unknown' | 'granted' | 'denied'
export type SourcesApi = ReturnType<typeof useSources>

const RESCAN_AFTER_MS = 90_000 // при возврате в приложение не сканируем чаще

const keyOf = (t: { title: string; duration: number | null; size: number }) => `${t.title.toLowerCase()}|${Math.round(t.duration ?? 0)}|${t.size}`
const byTitle = (a: LibraryRecord, b: LibraryRecord) => a.title.localeCompare(b.title, 'ru', { sensitivity: 'base', numeric: true })

function toRecord(t: DeviceTrack, source: 'device' | 'folder', treeUri?: string, old?: LibraryRecord): LibraryRecord {
  const title = t.title ?? old?.title ?? ''
  const duration = t.duration !== undefined ? (t.duration > 0 ? t.duration : null) : old?.duration ?? null
  const rec: LibraryRecord = {
    id: t.id, uri: t.uri, title: title || 'Без названия', artist: t.artist || old?.artist || 'Неизвестный исполнитель', album: t.album ?? old?.album ?? '',
    duration, size: t.size, addedAt: t.addedAt || old?.addedAt || 0, source, treeUri, key: ''
  }
  rec.key = keyOf(rec)
  return rec
}

/**
 * Источники музыки: библиотека телефона и выбранные папки.
 * Результат сканирования кэшируется (только описания треков), так что при запуске список появляется сразу,
 * а актуальный состав подтягивается в фоне. onRecords вызывается с готовым отсортированным списком без скрытых треков.
 */
export function useSources(onRecords: (records: LibraryRecord[]) => void) {
  const [saved] = useState(loadSettings)
  const [access, setAccess] = useState<AccessState>('unknown')
  const [deviceLibrary, setDeviceLibraryState] = useState(saved.deviceLibrary)
  const [folders, setFolders] = useState<MusicFolder[]>(saved.folders)
  const [minSeconds, setMinSecondsState] = useState(saved.minSeconds)
  const [hidden, setHidden] = useState<string[]>(saved.hidden)
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const all = useRef<LibraryRecord[]>([]) // всё найденное, включая скрытое
  const hiddenRef = useRef(new Set(hidden)); hiddenRef.current = new Set(hidden)
  const foldersRef = useRef(folders); foldersRef.current = folders
  const deviceRef = useRef(deviceLibrary); deviceRef.current = deviceLibrary
  const minRef = useRef(minSeconds); minRef.current = minSeconds
  const accessRef = useRef<AccessState>('unknown')
  const scanningRef = useRef(false)
  const lastScan = useRef(0)
  const emitRef = useRef(onRecords); emitRef.current = onRecords

  const emit = useCallback(() => {
    emitRef.current(all.current.filter(r => !hiddenRef.current.has(r.id)))
  }, [])

  const setAccessBoth = (a: AccessState) => { accessRef.current = a; setAccess(a) }

  const persist = useCallback(() => {
    if (libraryDb.available) void libraryDb.replaceAll(all.current).catch(() => undefined)
  }, [])

  /** Полное сканирование. quiet — без сообщений (фоновое обновление при запуске и возврате в приложение). */
  const rescan = useCallback(async (quiet = false): Promise<void> => {
    if (!isNative() || scanningRef.current) return
    scanningRef.current = true; setScanning(true); setProgress(null)
    if (!quiet) setMessage(null)
    const sub = await AuraMedia.addListener('scanProgress', e => setProgress(e.seen)).catch(() => null)
    try {
      const prev = new Map(all.current.map(r => [r.uri, r]))
      const found: LibraryRecord[] = []
      const notes: string[] = []
      if (deviceRef.current) {
        if (accessRef.current !== 'granted') {
          const st = await AuraMedia.audioAccess().catch(() => ({ granted: false }))
          setAccessBoth(st.granted ? 'granted' : 'denied')
        }
        if (accessRef.current === 'granted') {
          const { tracks } = await AuraMedia.scanDevice({ minSeconds: minRef.current })
          for (const t of tracks) found.push(toRecord(t, 'device', undefined, prev.get(t.uri)))
        }
      }
      const deviceKeys = new Set(found.map(r => r.key))
      for (const f of foldersRef.current) {
        const ok = await AuraMedia.folderAvailable({ treeUri: f.treeUri }).then(r => r.available).catch(() => false)
        if (!ok) { notes.push(`Нет доступа к папке «${f.name}». Выберите её заново.`); for (const r of all.current) if (r.treeUri === f.treeUri) found.push(r); continue }
        const known = all.current.filter(r => r.treeUri === f.treeUri).map(r => r.uri)
        try {
          const { tracks } = await AuraMedia.scanFolder({ treeUri: f.treeUri, minSeconds: minRef.current, known })
          for (const t of tracks) {
            const old = prev.get(t.uri)
            if (t.known && !old) continue // файл «уже известен», но в кэше записи нет — пропускаем до следующего полного скана
            const rec = toRecord(t, 'folder', f.treeUri, old)
            if (deviceKeys.has(rec.key)) continue // этот же файл уже есть в библиотеке телефона
            found.push(rec)
          }
        } catch (e) {
          notes.push(`Папка «${f.name}»: ${e instanceof Error ? e.message : 'не удалось прочитать'}`)
          for (const r of all.current) if (r.treeUri === f.treeUri) found.push(r)
        }
      }
      // один файл — одна запись, даже если пользователь выбрал вложенные папки
      const uniq = new Map<string, LibraryRecord>()
      for (const r of found) if (!uniq.has(r.id)) uniq.set(r.id, r)
      all.current = [...uniq.values()].sort(byTitle)
      lastScan.current = Date.now()
      persist(); emit()
      if (!quiet) setMessage(notes.length ? notes.join(' ') : null)
      else if (notes.length) setMessage(notes.join(' '))
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'NO_PERMISSION') setAccessBoth('denied')
      else setMessage(e instanceof Error ? e.message : 'Не удалось прочитать библиотеку')
    } finally {
      void sub?.remove()
      scanningRef.current = false; setScanning(false); setProgress(null)
    }
  }, [emit, persist])

  // запуск: сначала показываем кэш, затем тихо обновляем
  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (libraryDb.available) {
        try {
          const cached = await libraryDb.all()
          if (!cancelled && cached.length > 0) { all.current = cached.sort(byTitle); emit() }
        } catch { /* кэша нет — не страшно */ }
      }
      if (cancelled) return
      setReady(true)
      if (!isNative()) return
      const st = await AuraMedia.audioAccess().catch(() => ({ granted: false }))
      if (cancelled) return
      setAccessBoth(st.granted ? 'granted' : 'unknown')
      if (st.granted || foldersRef.current.length > 0) void rescan(true)
    })()
    return () => { cancelled = true }
  }, [emit, rescan])

  // вернулись в приложение — подхватываем новые файлы
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastScan.current > RESCAN_AFTER_MS && (accessRef.current === 'granted' || foldersRef.current.length > 0)) void rescan(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [rescan])

  /** Запрос доступа к музыке телефона (системный диалог) и сканирование. */
  const requestAccess = useCallback(async () => {
    if (!isNative()) return
    const st = await AuraMedia.requestAudioAccess().catch(() => ({ granted: false }))
    setAccessBoth(st.granted ? 'granted' : 'denied')
    if (st.granted) { if (!deviceRef.current) { deviceRef.current = true; setDeviceLibraryState(true); saveSettings({ deviceLibrary: true }) } await rescan() }
  }, [rescan])

  const openSettings = useCallback(() => { void AuraMedia.openAppSettings().catch(() => undefined) }, [])

  const setDeviceLibrary = useCallback((on: boolean) => {
    deviceRef.current = on; setDeviceLibraryState(on); saveSettings({ deviceLibrary: on })
    if (!on) { all.current = all.current.filter(r => r.source !== 'device'); persist(); emit() }
    else if (accessRef.current === 'granted') void rescan()
    else void requestAccess()
  }, [emit, persist, rescan, requestAccess])

  const setMinSeconds = useCallback((v: number) => {
    const s = Math.min(Math.max(Math.round(v), 0), 600)
    minRef.current = s; setMinSecondsState(s); saveSettings({ minSeconds: s })
  }, [])

  const addFolder = useCallback(async () => {
    if (!isNative()) return
    try {
      const r = await AuraMedia.pickFolder()
      if (r.cancelled || !r.treeUri) return
      if (foldersRef.current.some(f => f.treeUri === r.treeUri)) { setMessage('Эта папка уже добавлена'); return }
      const next = [...foldersRef.current, { treeUri: r.treeUri, name: r.name || 'Папка' }]
      foldersRef.current = next; setFolders(next); saveSettings({ folders: next })
      await rescan()
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Не удалось добавить папку') }
  }, [rescan])

  const removeFolder = useCallback((treeUri: string) => {
    const next = foldersRef.current.filter(f => f.treeUri !== treeUri)
    foldersRef.current = next; setFolders(next); saveSettings({ folders: next })
    void AuraMedia.releaseFolder({ treeUri }).catch(() => undefined)
    all.current = all.current.filter(r => r.treeUri !== treeUri)
    persist(); emit()
  }, [emit, persist])

  /** Убрать трек из библиотеки приложения (сам файл на телефоне не трогаем). */
  const hide = useCallback((id: string) => {
    const next = [...hiddenRef.current, id]
    hiddenRef.current = new Set(next); setHidden(next); saveSettings({ hidden: next }); emit()
  }, [emit])
  const unhideAll = useCallback(() => { hiddenRef.current = new Set(); setHidden([]); saveSettings({ hidden: [] }); emit() }, [emit])
  const dismissMessage = useCallback(() => setMessage(null), [])

  return { access, deviceLibrary, folders, minSeconds, hiddenCount: hidden.length, scanning, progress, message, ready, rescan, requestAccess, openSettings, setDeviceLibrary, setMinSeconds, addFolder, removeFolder, hide, unhideAll, dismissMessage }
}
