/** Виртуализация для наушников: режимы и баланс ветвей (чистая математика, проверяется без браузера). */
export type VirtMode = 'off' | 'crossfeed' | 'speakers'
export const VIRT_MODES: { id: VirtMode; label: string; hint: string }[] = [
  { id: 'off', label: 'Выкл', hint: 'Стерео как есть' },
  { id: 'crossfeed', label: 'Кроссфид', hint: 'Мягко смешивает каналы, как при прослушивании колонок: меньше «каши в голове»' },
  { id: 'speakers', label: 'Колонки (HRTF)', hint: 'Две виртуальные колонки перед вами под углом ±30°, звук обрабатывает HRTF браузера' }
]
export const isVirtMode = (v: unknown): v is VirtMode => v === 'off' || v === 'crossfeed' || v === 'speakers'

export const XF_CUTOFF_HZ = 700 // перекрёстный сигнал — только низ и середина (голова затеняет верха)
export const XF_DELAY_S = 0.00027 // межушная задержка ≈ 0,27 мс
export const XF_MAX_FEED = 0.5 // −6 дБ при 100%
export const SPEAKER_AZIMUTH_DEG = 30

export interface VirtGains {
  /** прямой путь без обработки */
  bypass: number
  /** прямой сигнал в ветви кроссфида */
  xfDry: number
  /** перекрёстный сигнал в ветви кроссфида */
  xfFeed: number
  /** ветвь HRTF-колонок */
  hrtf: number
}

/** Баланс ветвей для режима и силы эффекта 0…1. Сила 0 всегда даёт чистое стерео. */
export function virtGains(mode: VirtMode, amount: number): VirtGains {
  const a = Number.isFinite(amount) ? Math.min(Math.max(amount, 0), 1) : 0
  if (mode === 'crossfeed') {
    const feed = XF_MAX_FEED * a
    return { bypass: 0, xfDry: 1 / Math.sqrt(1 + feed * feed), xfFeed: feed, hrtf: 0 }
  }
  if (mode === 'speakers') return { bypass: 1 - a, xfDry: 0, xfFeed: 0, hrtf: a }
  return { bypass: 1, xfDry: 0, xfFeed: 0, hrtf: 0 }
}
