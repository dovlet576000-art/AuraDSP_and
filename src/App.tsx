import { useEffect, useMemo, useRef, useState } from 'react'
import { getEngine } from '@/audio/AudioEngine'
import { useTheme } from '@/hooks/useTheme'
import { useNativePlayback } from '@/hooks/useNativePlayback'
import { useSources } from '@/hooks/useSources'
import { AuraMedia, isNative } from '@/native/auraMedia'
import { SourcesSheet } from '@/components/library/SourcesSheet'
import { usePlayer } from '@/hooks/usePlayer'
import { Sidebar, BottomNav, type View } from '@/components/layout/Sidebar'
import { TopBar } from '@/components/layout/TopBar'
import { NowPlaying } from '@/components/player/NowPlaying'
import { Studio } from '@/components/studio/Studio'
import { SpaceEngine } from '@/components/studio/SpaceEngine'
import { useHalls } from '@/hooks/useHalls'
import type { SpaceMode } from '@/audio/irManifest'
import type { VirtMode } from '@/audio/virtMath'
import { UserPresets } from '@/components/presets/UserPresets'
import { setPalette } from '@/components/visualizer/drawers'
import { Equalizer } from '@/components/equalizer/Equalizer'
import { EqTemplates } from '@/components/equalizer/EqTemplates'
import { Library } from '@/components/library/Library'
import { AddToPlaylistSheet } from '@/components/library/AddToPlaylistSheet'
import { useCollections } from '@/hooks/useCollections'
import { SettingsView } from '@/components/settings/SettingsView'
import { Icon } from '@/components/ui/Icon'
import { Splash } from '@/components/ui/Splash'
import { DEFAULT_PARAMS, EQ_BANDS } from '@/audio/params'
import { PresetManager } from '@/audio/PresetManager'
import { PRESETS } from '@/audio/presets'
import { MAX_USER_PRESETS, cleanName, createPreset, parseImport, serialize, type UserPreset } from '@/utils/userPresets'
import { loadSettings, saveSettings } from '@/utils/storage'
import { canvasColors } from '@/utils/themes'
import { cleanUserName } from '@/utils/greeting'
import type { ReverbParams, ReverbParamKey } from '@/types'

export default function App() {
  const { theme, setTheme, mode, setMode, scheme } = useTheme()
  const [view, setView] = useState<View>('now')
  const [saved] = useState(loadSettings)
  const [dsp, setDsp] = useState(saved.dsp)
  const [params, setParams] = useState<ReverbParams>(saved.params)
  const [preset, setPreset] = useState<string | null>(saved.preset)
  const [eq, setEq] = useState<number[]>(saved.eq)
  const [userPresets, setUserPresets] = useState<UserPreset[]>(saved.userPresets)
  const [loudnessMatch, setLoudnessMatch] = useState(saved.loudnessMatch)
  const [userName, setUserName] = useState(saved.userName)
  const [spaceMode, setSpaceMode] = useState<SpaceMode>(saved.spaceMode)
  const [hallId, setHallId] = useState<string | null>(saved.hallId)
  const [virtMode, setVirtMode] = useState<VirtMode>(saved.virtMode)
  const [virtAmount, setVirtAmount] = useState(saved.virtAmount)
  const [enhProcess, setEnhProcess] = useState(saved.enhProcess)
  const [enhContour, setEnhContour] = useState(saved.enhContour)
  const { halls, ready: hallsReady } = useHalls()
  // пока каталог не прочитан, зал не выбираем: сохранённая запись может оказаться в манифесте
  const hall = useMemo(() => (hallsReady ? halls.find(h => h.id === hallId) ?? halls[0] ?? null : null), [halls, hallsReady, hallId])
  const [query, setQuery] = useState('')
  const [splash, setSplash] = useState(true)
  const player = usePlayer()
  const collections = useCollections()
  const [sheetTrackId, setSheetTrackId] = useState<string | null>(null)
  const sources = useSources(player.setLibrary)
  const [sourcesOpen, setSourcesOpen] = useState(false)

  useEffect(() => { setPalette(canvasColors(theme, scheme)) }, [theme, scheme])
  // цвет фона под системными панелями и светлые/тёмные значки в них — под тему приложения
  useEffect(() => {
    if (!isNative()) return
    const t = window.setTimeout(() => {
      const bg = getComputedStyle(document.documentElement).backgroundColor
      const n = (bg.match(/\d+/g) ?? []).slice(0, 3).map(Number)
      const hex = n.length === 3 ? `#${n.map(x => x.toString(16).padStart(2, '0')).join('')}` : scheme === 'dark' ? '#091007' : '#f4f7f4'
      void AuraMedia.setChrome({ background: hex, darkIcons: scheme === 'light' }).catch(() => undefined)
    }, 50)
    return () => window.clearTimeout(t)
  }, [theme, scheme])
  useEffect(() => { getEngine().setDsp(dsp) }, [dsp])
  useEffect(() => { getEngine().setReverbParams(params) }, [params])
  useEffect(() => { getEngine().setEqGains(eq) }, [eq])
  useEffect(() => { getEngine().setLoudnessMatch(loudnessMatch) }, [loudnessMatch])
  useEffect(() => { saveSettings({ userName: cleanUserName(userName) }) }, [userName])
  useEffect(() => { getEngine().setSpaceMode(spaceMode) }, [spaceMode])
  useEffect(() => { getEngine().setHall(hall) }, [hall])
  useEffect(() => { getEngine().setVirtualizer(virtMode, virtAmount / 100) }, [virtMode, virtAmount])
  useEffect(() => { saveSettings({ spaceMode, hallId, virtMode, virtAmount }) }, [spaceMode, hallId, virtMode, virtAmount])
  useEffect(() => { getEngine().setEnhancer(enhProcess / 100, enhContour / 100) }, [enhProcess, enhContour])
  useEffect(() => { saveSettings({ enhProcess, enhContour }) }, [enhProcess, enhContour])
  useEffect(() => { saveSettings({ dsp, params, eq, preset, userPresets, loudnessMatch }) }, [dsp, params, eq, preset, userPresets, loudnessMatch])

  const presets = useRef(new PresetManager())
  const paramsRef = useRef(params); paramsRef.current = params
  const eqRef = useRef(eq); eqRef.current = eq
  useEffect(() => { const m = presets.current; return () => m.cancel() }, [])

  const onParam = (k: ReverbParamKey, v: number) => { presets.current.cancel(); setParams(p => ({ ...p, [k]: v })); setPreset(null) }
  const onPreset = (n: string) => { if (presets.current.apply(n, paramsRef.current, setParams)) setPreset(n) }
  const builtinNames = useMemo(() => PRESETS.map(p => p.name), [])
  const presetItems = useMemo(() => [
    ...PRESETS.map(p => ({ name: p.name, hint: `RT60 ${p.params.decay} с` })),
    ...userPresets.map(u => ({ name: u.name, hint: 'мой пресет' }))
  ], [userPresets])

  const applyUserPreset = (u: UserPreset) => { presets.current.applyTo(u.params, paramsRef.current, setParams); setEq([...u.eq]); setPreset(u.name) }
  const onPresetByName = (name: string) => {
    const u = userPresets.find(x => x.name === name)
    if (u) applyUserPreset(u); else onPreset(name)
  }
  const savePreset = (raw: string): string | null => {
    const name = cleanName(raw)
    if (!name) return 'Введите название'
    if (builtinNames.some(b => b.toLowerCase() === name.toLowerCase())) return 'Это имя занято встроенным пресетом'
    const existing = userPresets.find(x => x.name.toLowerCase() === name.toLowerCase())
    if (!existing && userPresets.length >= MAX_USER_PRESETS) return `Не больше ${MAX_USER_PRESETS} пресетов`
    const created = createPreset(name, paramsRef.current, eqRef.current)
    setUserPresets(list => (existing ? list.map(x => (x.id === existing.id ? { ...created, id: existing.id } : x)) : [...list, created]))
    setPreset(name)
    return null
  }
  const deleteUserPreset = (id: string) => {
    const removed = userPresets.find(x => x.id === id)
    setUserPresets(list => list.filter(x => x.id !== id))
    if (removed && removed.name === preset) setPreset(null)
  }
  const exportPresets = () => {
    const url = URL.createObjectURL(new Blob([serialize(userPresets)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = 'aura-dsp-presets.json'; a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const importPresets = async (file: File): Promise<string> => {
    const res = parseImport(await file.text(), [...builtinNames, ...userPresets.map(x => x.name)])
    if (!res) return 'Файл не похож на пресеты AURA DSP'
    const room = Math.max(MAX_USER_PRESETS - userPresets.length, 0)
    const take = res.presets.slice(0, room)
    setUserPresets(list => [...list, ...take])
    const skipped = res.skipped + (res.presets.length - take.length)
    return `Добавлено пресетов: ${take.length}${skipped ? `, пропущено: ${skipped}` : ''}`
  }

  const resetAudio = () => { presets.current.cancel(); setParams(DEFAULT_PARAMS); setPreset(null); setEq(EQ_BANDS.map(() => 0)); setDsp(true) }

  const q = query.trim().toLowerCase()
  const filtered = useMemo(() => (q ? player.tracks.filter(t => `${t.title} ${t.artist}`.toLowerCase().includes(q)) : player.tracks), [player.tracks, q])
  const current = player.tracks.find(t => t.id === player.currentId)
  const sheetTrack = player.tracks.find(t => t.id === sheetTrackId) ?? null
  const openPicker = () => setSourcesOpen(true)

  useNativePlayback(player, current)

  return (
    <div className="min-h-[100dvh] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex min-h-[100dvh] max-w-[1500px] gap-5 md:p-5">
        <Sidebar view={view} onView={setView} track={current} playing={player.playing} />
        <div className="flex min-w-0 flex-1 flex-col gap-5 p-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:p-0 md:pb-0">
          <TopBar userName={userName} query={query} onQuery={setQuery} dsp={dsp} onDsp={setDsp} onAdd={openPicker}
            tracks={player.tracks} currentId={player.currentId} playing={player.playing} onPlay={player.playNow} />
          {player.notice && (
            <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-amber-300/25 bg-amber-300/10 px-4 py-2.5 text-sm text-amber-200">
              <span>{player.notice}</span>
              <button onClick={player.dismissNotice} aria-label="Закрыть сообщение" className="shrink-0 text-amber-200/70 hover:text-amber-100"><Icon name="x" size={15} /></button>
            </div>
          )}
          {isNative() && sources.ready && player.tracks.length === 0 && !sources.scanning && sources.deviceLibrary && sources.access !== 'granted' && (
            <div role="status" className="space-y-3 rounded-2xl border border-brand-500/30 bg-brand-600/10 p-4 text-sm">
              <p>Чтобы играть музыку с телефона, разрешите приложению доступ к ней. Файлы никуда не загружаются.</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => { void sources.requestAccess() }} className="min-h-11 rounded-full bg-brand-500 px-5 text-onbrand">Разрешить доступ</button>
                {sources.access === 'denied' && <button onClick={sources.openSettings} className="min-h-11 rounded-full border border-white/20 px-4 text-white/80">Настройки приложения</button>}
                <button onClick={() => setSourcesOpen(true)} className="min-h-11 rounded-full border border-white/20 px-4 text-white/80">Выбрать папку</button>
              </div>
            </div>
          )}
          {sources.scanning && player.tracks.length === 0 && <p role="status" className="text-center text-sm text-white/50">Ищу музыку на телефоне…{sources.progress ? ` ${sources.progress}` : ''}</p>}
          <main key={view} className="min-w-0 flex-1 animate-view-in">
            {view === 'now' && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
                <NowPlaying player={player} dsp={dsp} preset={preset} presetItems={presetItems} onPreset={onPresetByName} onAdd={openPicker} onOpenEq={() => setView('eq')}
                  favorite={current ? collections.favSet.has(current.id) : false} onToggleFavorite={() => { if (current) collections.toggleFav(current.id) }} onAddToPlaylist={() => { if (current) setSheetTrackId(current.id) }} />
                <aside className="min-w-0 space-y-5">
                  <EqTemplates gains={eq} onSetAllGains={setEq} />
                </aside>
              </div>
            )}
            {view === 'studio' && (
              <div className="space-y-5">
                <Studio params={params} preset={preset} onParam={onParam} onPreset={onPreset} />
                <SpaceEngine mode={spaceMode} onMode={setSpaceMode} halls={halls} hallId={hall?.id ?? null} onHall={setHallId}
                  virtMode={virtMode} onVirtMode={setVirtMode} virtAmount={virtAmount} onVirtAmount={setVirtAmount}
                  enhProcess={enhProcess} onEnhProcess={setEnhProcess} enhContour={enhContour} onEnhContour={setEnhContour} />
                <UserPresets presets={userPresets} activeName={preset} onApply={applyUserPreset} onSave={savePreset} onDelete={deleteUserPreset} onExport={exportPresets} onImport={importPresets} />
              </div>
            )}
            {view === 'eq' && (
              <Equalizer gains={eq} activeSpatialPreset={preset} dsp={dsp}
                onGain={(i, v) => setEq(g => g.map((x, j) => (j === i ? v : x)))} onSetAllGains={setEq} onReset={() => setEq(EQ_BANDS.map(() => 0))}
                onPause={() => { if (player.playing) player.togglePlay() }} />
            )}
            {view === 'library' && (
              <Library tracks={filtered} allTracks={player.tracks} total={player.tracks.length} currentId={player.currentId} playing={player.playing}
                onSelect={player.select} onRemove={sources.hide} onAdd={openPicker} query={q}
                collections={collections} onPlayQueue={player.playQueue} onAddToPlaylist={setSheetTrackId} />
            )}
            {view === 'settings' && (
              <SettingsView theme={theme} onTheme={setTheme} mode={mode} onMode={setMode} scheme={scheme} loudnessMatch={loudnessMatch} onLoudnessMatch={setLoudnessMatch} userName={userName} onUserName={setUserName}
                trackCount={player.tracks.length} sources={sources} onReset={resetAudio} />
            )}
          </main>
        </div>
      </div>
      <BottomNav view={view} onView={setView} />
      {sheetTrack && (
        <AddToPlaylistSheet track={sheetTrack} playlists={collections.playlists} onClose={() => setSheetTrackId(null)}
          onToggle={(pid, has) => (has ? collections.take(pid, sheetTrack.id) : collections.add(pid, sheetTrack.id))}
          onCreate={name => { const r = collections.create(name, sheetTrack.id); return 'error' in r ? r.error : null }} />)}
      {splash && <Splash onDone={() => setSplash(false)} />}
      {sourcesOpen && <SourcesSheet s={sources} trackCount={player.tracks.length} onClose={() => setSourcesOpen(false)} />}
    </div>
  )
}
