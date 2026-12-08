import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadSettings, saveSettings } from '@/utils/storage'
import { newId } from '@/utils/id'
import { addPlaylist, addToPlaylist, deletePlaylist, forgetTrack, moveInPlaylist, removeFromPlaylist, renamePlaylist, toggleFavorite, type Playlist } from '@/utils/collections'

export type CollectionsApi = ReturnType<typeof useCollections>

/** Избранное и плейлисты: хранятся в localStorage (по id треков библиотеки). */
export function useCollections() {
  const [saved] = useState(loadSettings)
  const [favorites, setFavorites] = useState<string[]>(saved.favorites)
  const [playlists, setPlaylists] = useState<Playlist[]>(saved.playlists)
  const listRef = useRef(playlists); listRef.current = playlists
  const favRef = useRef(favorites); favRef.current = favorites
  useEffect(() => { saveSettings({ favorites, playlists }) }, [favorites, playlists])

  const favSet = useMemo(() => new Set(favorites), [favorites])
  const commit = (list: Playlist[]) => { listRef.current = list; setPlaylists(list) }

  const toggleFav = useCallback((id: string) => { const next = toggleFavorite(favRef.current, id); favRef.current = next; setFavorites(next) }, [])

  /** Создаёт плейлист (и сразу кладёт в него трек, если указан). Возвращает текст ошибки или id нового плейлиста. */
  const create = useCallback((name: string, firstTrackId?: string): { error: string } | { id: string } => {
    const id = newId()
    const res = addPlaylist(listRef.current, name, id)
    if (res.error) return { error: res.error }
    commit(firstTrackId ? addToPlaylist(res.list, id, firstTrackId) : res.list)
    return { id }
  }, [])
  const rename = useCallback((id: string, name: string): string | null => {
    const res = renamePlaylist(listRef.current, id, name)
    if (!res.error) commit(res.list)
    return res.error
  }, [])
  const remove = useCallback((id: string) => commit(deletePlaylist(listRef.current, id)), [])
  const add = useCallback((id: string, trackId: string) => commit(addToPlaylist(listRef.current, id, trackId)), [])
  const take = useCallback((id: string, trackId: string) => commit(removeFromPlaylist(listRef.current, id, trackId)), [])
  const move = useCallback((id: string, trackId: string, delta: number, exists?: (trackId: string) => boolean) => commit(moveInPlaylist(listRef.current, id, trackId, delta, exists)), [])
  /** Трек удалён из библиотеки. */
  const forget = useCallback((trackId: string) => {
    const r = forgetTrack(favRef.current, listRef.current, trackId)
    favRef.current = r.favorites; setFavorites(r.favorites); commit(r.playlists)
  }, [])
  /** Библиотека очищена: избранное пусто, плейлисты остаются пустыми. */
  const forgetAll = useCallback(() => { favRef.current = []; setFavorites([]); commit(listRef.current.map(p => ({ ...p, trackIds: [] }))) }, [])

  return { favorites, favSet, playlists, toggleFav, create, rename, remove, add, take, move, forget, forgetAll }
}
