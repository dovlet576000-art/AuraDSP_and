export type TrackStatus = 'ready' | 'decoding' | 'error'
export interface Track {
  id: string
  /** Ключ для поиска дубликатов (один файл может попасть и в библиотеку телефона, и в выбранную папку) */
  key: string
  /** content:// адрес файла на телефоне */
  uri: string
  album: string
  size: number
  addedAt: number
  title: string
  artist: string
  duration: number | null
  status: TrackStatus
  error?: string
  /** Адрес обложки, которую отдаёт Android-часть; если обложки нет — картинка не загрузится и показывается логотип */
  cover?: string
}
export type ReverbParamKey = 'amount' | 'decay' | 'preDelay' | 'roomSize' | 'diffusion' | 'damping' | 'width' | 'earlyReflections' | 'wetDry'
export type ReverbParams = Record<ReverbParamKey, number>
export interface ParamSpec { key: ReverbParamKey; label: string; min: number; max: number; step: number; unit: string; def: number }
