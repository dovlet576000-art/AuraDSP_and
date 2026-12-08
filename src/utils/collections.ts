/** Избранное и плейлисты: чистая логика (без React и браузера), проверяется в Node. */
export interface Playlist { id: string; name: string; trackIds: string[] }

export const MAX_PLAYLISTS = 30
export const MAX_PLAYLIST_NAME = 40
export const MAX_PLAYLIST_TRACKS = 200

const ID_RE = /^[\w-]{1,80}$/
const isId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v)

export function cleanPlaylistName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYLIST_NAME)
  return s.length > 0 ? s : null
}

const uniqueIds = (v: unknown, max: number): string[] => {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>(); const out: string[] = []
  for (const x of v) { if (isId(x) && !seen.has(x)) { seen.add(x); out.push(x); if (out.length >= max) break } }
  return out
}

export const sanitizeFavorites = (raw: unknown): string[] => uniqueIds(raw, 5000)

/** Читает плейлисты из сохранённых настроек: мусор отбрасывается, повторы имён и id убираются, длины ограничиваются. */
export function sanitizePlaylists(raw: unknown): Playlist[] {
  if (!Array.isArray(raw)) return []
  const out: Playlist[] = []
  const ids = new Set<string>(); const names = new Set<string>()
  for (const item of raw) {
    if (out.length >= MAX_PLAYLISTS) break
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const name = cleanPlaylistName(o.name)
    if (!isId(o.id) || ids.has(o.id) || !name || names.has(name.toLowerCase())) continue
    ids.add(o.id); names.add(name.toLowerCase())
    out.push({ id: o.id, name, trackIds: uniqueIds(o.trackIds, MAX_PLAYLIST_TRACKS) })
  }
  return out
}

export const isFavorite = (favs: readonly string[], id: string): boolean => favs.includes(id)
export const toggleFavorite = (favs: readonly string[], id: string): string[] => (favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id])

/** Создание: пустое/занятое имя — ошибка. */
export function addPlaylist(list: readonly Playlist[], rawName: unknown, id: string): { list: Playlist[]; error: string | null } {
  const name = cleanPlaylistName(rawName)
  if (!name) return { list: [...list], error: 'Введите название' }
  if (list.length >= MAX_PLAYLISTS) return { list: [...list], error: `Не больше ${MAX_PLAYLISTS} плейлистов` }
  if (list.some(p => p.name.toLowerCase() === name.toLowerCase())) return { list: [...list], error: 'Плейлист с таким названием уже есть' }
  return { list: [...list, { id, name, trackIds: [] }], error: null }
}

export function renamePlaylist(list: readonly Playlist[], id: string, rawName: unknown): { list: Playlist[]; error: string | null } {
  const name = cleanPlaylistName(rawName)
  if (!name) return { list: [...list], error: 'Введите название' }
  if (list.some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) return { list: [...list], error: 'Плейлист с таким названием уже есть' }
  return { list: list.map(p => (p.id === id ? { ...p, name } : p)), error: null }
}

export const deletePlaylist = (list: readonly Playlist[], id: string): Playlist[] => list.filter(p => p.id !== id)

/** Добавляет трек в конец плейлиста (повтор игнорируется; лимит длины соблюдается). */
export function addToPlaylist(list: readonly Playlist[], id: string, trackId: string): Playlist[] {
  return list.map(p => (p.id !== id || p.trackIds.includes(trackId) || p.trackIds.length >= MAX_PLAYLIST_TRACKS ? p : { ...p, trackIds: [...p.trackIds, trackId] }))
}

export const removeFromPlaylist = (list: readonly Playlist[], id: string, trackId: string): Playlist[] =>
  list.map(p => (p.id === id ? { ...p, trackIds: p.trackIds.filter(t => t !== trackId) } : p))

/**
 * Сдвигает трек на одну позицию вверх (delta < 0) или вниз (delta > 0), перешагивая через записи,
 * которых уже нет в библиотеке (exists), чтобы на экране трек действительно менял место. За границы списка не выходит.
 */
export function moveInPlaylist(list: readonly Playlist[], id: string, trackId: string, delta: number, exists: (trackId: string) => boolean = () => true): Playlist[] {
  return list.map(p => {
    if (p.id !== id) return p
    const i = p.trackIds.indexOf(trackId)
    if (i < 0 || delta === 0) return p
    const dir = delta < 0 ? -1 : 1
    let j = i + dir
    while (j >= 0 && j < p.trackIds.length && !exists(p.trackIds[j])) j += dir
    if (j < 0 || j >= p.trackIds.length) return p
    const next = [...p.trackIds]; [next[i], next[j]] = [next[j], next[i]]
    return { ...p, trackIds: next }
  })
}

/** Трек удалён из библиотеки — убираем его отовсюду. */
export function forgetTrack(favs: readonly string[], list: readonly Playlist[], trackId: string): { favorites: string[]; playlists: Playlist[] } {
  return { favorites: favs.filter(x => x !== trackId), playlists: list.map(p => (p.trackIds.includes(trackId) ? { ...p, trackIds: p.trackIds.filter(t => t !== trackId) } : p)) }
}

/** Порядок воспроизведения для набора id: только существующие готовые треки, в порядке набора. */
export function resolveQueue<T extends { id: string; status: string }>(ids: readonly string[], tracks: readonly T[]): T[] {
  const byId = new Map(tracks.map(t => [t.id, t]))
  const out: T[] = []
  for (const id of ids) { const t = byId.get(id); if (t) out.push(t) }
  return out
}

/** Порядок воспроизведения: вся библиотека (queue = null) или очередь — только её готовые треки, в порядке очереди. */
export function orderForPlayback(ready: readonly string[], queue: readonly string[] | null): string[] {
  if (!queue) return [...ready]
  const ok = new Set(ready)
  return queue.filter(id => ok.has(id))
}
