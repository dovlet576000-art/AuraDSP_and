/** Мост к Android-части (android/app/src/main/java/com/auradsp/player/AuraMediaPlugin.java). */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export interface DeviceTrack {
  id: string
  uri: string
  title?: string
  artist?: string
  album?: string
  /** секунды */
  duration?: number
  size: number
  /** мс с 1970 */
  addedAt: number
  mime?: string
  /** только для scanFolder: файл уже известен, метаданные не перечитывались */
  known?: boolean
}

export type MediaAction = 'play' | 'pause' | 'next' | 'prev' | 'seekTo'

export interface AuraMediaPlugin {
  audioAccess(): Promise<{ granted: boolean }>
  requestAudioAccess(): Promise<{ granted: boolean }>
  requestNotifications(): Promise<void>
  openAppSettings(): Promise<void>
  scanDevice(o: { minSeconds: number }): Promise<{ tracks: DeviceTrack[] }>
  pickFolder(): Promise<{ cancelled: boolean; treeUri?: string; name?: string }>
  releaseFolder(o: { treeUri: string }): Promise<void>
  folderAvailable(o: { treeUri: string }): Promise<{ available: boolean }>
  scanFolder(o: { treeUri: string; minSeconds: number; known: string[] }): Promise<{ tracks: DeviceTrack[] }>
  setNowPlaying(o: { title: string; artist: string; uri: string | null; playing: boolean; position: number; duration: number; rate: number }): Promise<void>
  stopNowPlaying(): Promise<void>
  beginExport(o: { name: string }): Promise<{ id: string }>
  writeExport(o: { id: string; data: string }): Promise<void>
  finishExport(o: { id: string; cancel?: boolean }): Promise<{ location: string }>
  setChrome(o: { background: string; darkIcons: boolean }): Promise<void>
  addListener(event: 'mediaAction', cb: (e: { action: MediaAction; position: number }) => void): Promise<PluginListenerHandle>
  addListener(event: 'scanProgress', cb: (e: { found: number; seen: number }) => void): Promise<PluginListenerHandle>
}

export const isNative = (): boolean => Capacitor.isNativePlatform()
export const AuraMedia = registerPlugin<AuraMediaPlugin>('AuraMedia')

/** Адрес файла, который отдаёт WebView (см. serve() в плагине). */
export const mediaUrl = (uri: string): string => `/_aura/audio?u=${encodeURIComponent(uri)}`
/** Обложка: встроенная в файл или миниатюра системы; 404, если обложки нет. */
export const artUrl = (uri: string, size = 512): string => `/_aura/art?u=${encodeURIComponent(uri)}&s=${size}`

/** Источник для движка: читает файл целиком через WebView (decodeAudioData нужен весь файл). */
export function remoteSource(uri: string): { arrayBuffer(): Promise<ArrayBuffer> } {
  return {
    async arrayBuffer() {
      const res = await fetch(mediaUrl(uri))
      if (!res.ok) throw new Error('Файл недоступен')
      return res.arrayBuffer()
    }
  }
}

/** Сохраняет Blob в «Музыка/AURA DSP» кусками (WAV может быть в десятки мегабайт). Возвращает место сохранения. */
export async function saveBlobToMusic(blob: Blob, name: string, onProgress?: (p: number) => void): Promise<string> {
  const { id } = await AuraMedia.beginExport({ name })
  const CHUNK = 3 * 512 * 1024 // кратно 3 — base64 без «хвостов» между кусками
  try {
    for (let pos = 0; pos < blob.size; pos += CHUNK) {
      const bytes = new Uint8Array(await blob.slice(pos, pos + CHUNK).arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
      await AuraMedia.writeExport({ id, data: btoa(bin) })
      onProgress?.(Math.min(1, (pos + CHUNK) / blob.size))
    }
  } catch (e) {
    await AuraMedia.finishExport({ id, cancel: true }).catch(() => undefined)
    throw e
  }
  return (await AuraMedia.finishExport({ id })).location
}
