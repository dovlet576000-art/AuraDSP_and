/** Сохранение настроек в localStorage: изменения копятся и записываются одним пакетом, ничего не теряется. */
import type { ReverbParams } from '@/types'
import { PARAM_SPECS, EQ_BANDS, EQ_MIN_DB, EQ_MAX_DB } from '@/audio/params'
import { PRESETS } from '@/audio/presets'
import { sanitizeList, type UserPreset } from './userPresets'
import { cleanUserName } from './greeting'
import { isSpaceMode, type SpaceMode } from '@/audio/irManifest'
import { isVirtMode, type VirtMode } from '@/audio/virtMath'
import { sanitizeFavorites, sanitizePlaylists, type Playlist } from './collections'

export type RepeatMode = 'none' | 'all' | 'one'
/** Папка, выбранная пользователем как источник музыки. */
export interface MusicFolder { treeUri: string; name: string }
export interface Settings {
  params: ReverbParams
  eq: number[]
  preset: string | null
  dsp: boolean
  volume: number
  shuffle: boolean
  repeat: RepeatMode
  /** Выравнивать громкость обработанного сигнала с оригиналом при сравнении DSP */
  loudnessMatch: boolean
  /** Длина кроссфейда между треками, с (0 — выключен) */
  crossfade: number
  userPresets: UserPreset[]
  /** Последний выбранный трек библиотеки */
  lastTrack: string | null
  /** Имя пользователя для приветствия ('' — не задано) */
  userName: string
  /** Движок пространства: алгоритмический или свёртка */
  spaceMode: SpaceMode
  /** Выбранный зал свёртки */
  hallId: string | null
  virtMode: VirtMode
  /** Сила виртуализации, % */
  virtAmount: number
  /** BBE-подобный блок: «Process» и «Lo Contour», % (0 — выключено) */
  enhProcess: number
  enhContour: number
  /** id избранных треков */
  favorites: string[]
  playlists: Playlist[]
  /** Брать музыку из библиотеки телефона */
  deviceLibrary: boolean
  /** Дополнительные папки с музыкой */
  folders: MusicFolder[]
  /** Не показывать записи короче N секунд (звуки уведомлений, голосовые) */
  minSeconds: number
  /** Треки, скрытые из библиотеки пользователем */
  hidden: string[]
}

const KEY = 'aura-settings'
const DEBOUNCE_MS = 300
let pending: Partial<Settings> = {}
let timer: ReturnType<typeof setTimeout> | null = null

const inRange = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

function readRaw(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch { return {} }
}

/** Читает настройки; каждое значение проверяется, неверные заменяются значениями по умолчанию. */
export function loadSettings(): Settings {
  const raw = readRaw()
  const rp = (raw.params && typeof raw.params === 'object' ? raw.params : {}) as Record<string, unknown>
  const params = {} as ReverbParams
  for (const s of PARAM_SPECS) params[s.key] = inRange(rp[s.key], s.min, s.max) ? (rp[s.key] as number) : s.def
  const eqRaw = Array.isArray(raw.eq) ? (raw.eq as unknown[]) : []
  const userPresets = sanitizeList(raw.userPresets).filter(p => !PRESETS.some(b => b.name.toLowerCase() === p.name.toLowerCase()))
  return {
    params,
    eq: EQ_BANDS.map((_, i) => (inRange(eqRaw[i], EQ_MIN_DB, EQ_MAX_DB) ? (eqRaw[i] as number) : 0)),
    preset: typeof raw.preset === 'string' && (PRESETS.some(p => p.name === raw.preset) || userPresets.some(p => p.name === raw.preset)) ? raw.preset : null,
    dsp: typeof raw.dsp === 'boolean' ? raw.dsp : true,
    volume: inRange(raw.volume, 0, 100) ? (raw.volume as number) : 80,
    shuffle: raw.shuffle === true,
    repeat: raw.repeat === 'all' || raw.repeat === 'one' ? raw.repeat : 'none',
    loudnessMatch: typeof raw.loudnessMatch === 'boolean' ? raw.loudnessMatch : true,
    crossfade: inRange(raw.crossfade, 0, 12) ? (raw.crossfade as number) : 0,
    userPresets,
    lastTrack: typeof raw.lastTrack === 'string' && raw.lastTrack.length < 80 ? raw.lastTrack : null,
    userName: cleanUserName(raw.userName),
    spaceMode: isSpaceMode(raw.spaceMode) ? raw.spaceMode : 'algo',
    hallId: typeof raw.hallId === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(raw.hallId) ? raw.hallId : null,
    virtMode: isVirtMode(raw.virtMode) ? raw.virtMode : 'off',
    virtAmount: inRange(raw.virtAmount, 0, 100) ? (raw.virtAmount as number) : 60,
    enhProcess: inRange(raw.enhProcess, 0, 100) ? (raw.enhProcess as number) : 0,
    enhContour: inRange(raw.enhContour, 0, 100) ? (raw.enhContour as number) : 0,
    favorites: sanitizeFavorites(raw.favorites),
    playlists: sanitizePlaylists(raw.playlists),
    deviceLibrary: raw.deviceLibrary !== false,
    folders: sanitizeFolders(raw.folders),
    minSeconds: inRange(raw.minSeconds, 0, 600) ? Math.round(raw.minSeconds as number) : 30,
    hidden: Array.isArray(raw.hidden) ? (raw.hidden as unknown[]).filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 80).slice(0, 20000) : []
  }
}

function sanitizeFolders(v: unknown): MusicFolder[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  const out: MusicFolder[] = []
  for (const x of v as unknown[]) {
    const o = x as { treeUri?: unknown; name?: unknown }
    if (typeof o?.treeUri !== 'string' || !o.treeUri.startsWith('content://') || o.treeUri.length > 600 || seen.has(o.treeUri)) continue
    seen.add(o.treeUri)
    out.push({ treeUri: o.treeUri, name: typeof o.name === 'string' && o.name ? o.name.slice(0, 80) : 'Папка' })
    if (out.length >= 30) break
  }
  return out
}

function flush(): void {
  if (timer) { clearTimeout(timer); timer = null }
  if (Object.keys(pending).length === 0) return
  const patch = pending
  pending = {}
  try { localStorage.setItem(KEY, JSON.stringify({ ...readRaw(), ...patch })) } catch { /* хранилище недоступно */ }
}

/** Добавляет изменения к отложенной записи (патчи объединяются, а не затирают друг друга). */
export function saveSettings(patch: Partial<Settings>): void {
  pending = { ...pending, ...patch }
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, DEBOUNCE_MS)
}

export function clearSettings(): void {
  pending = {}
  if (timer) { clearTimeout(timer); timer = null }
  try { localStorage.removeItem(KEY) } catch { /* хранилище недоступно */ }
}

// не теряем последние изменения при закрытии вкладки
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}
