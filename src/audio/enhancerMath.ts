/**
 * Enhancer — «BBE-подобная» обработка в духе DEH-P919 (не лицензионный алгоритм BBE):
 *  • фазовая коррекция: низ (< 200 Гц) слегка задерживается относительно середины и верха;
 *  • «Process»: параллельный динамический подъём верха (> 3,5 кГц) — тихие обертоны поднимаются сильнее громких;
 *  • «Lo Contour»: мягкий подъём баса.
 * Чистая математика — проверяется без браузера.
 */
export const LOW_XOVER_HZ = 200
export const HF_CORNER_HZ = 3500
export const MAX_LOW_DELAY_S = 0.0005 // 0,5 мс: на 200 Гц это 36°, провал суммы полос < 0,5 дБ
export const MAX_HF_SEND = 0.35
export const MAX_CONTOUR_DB = 3

export interface EnhancerGains {
  /** задержка низкой полосы, с */
  lowDelay: number
  /** уровень низкой полосы (линейный) */
  lowGain: number
  /** уровень параллельной ветки верха (линейный) */
  hfSend: number
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0)

/** process и contour — 0…1. Ноль и ноль дают полностью прозрачную цепочку (задержка 0, усиление 1, ветка верха молчит). */
export function enhancerGains(process: number, contour: number): EnhancerGains {
  const p = clamp01(process), c = clamp01(contour)
  return { lowDelay: MAX_LOW_DELAY_S * p, lowGain: Math.pow(10, (MAX_CONTOUR_DB * c) / 20), hfSend: MAX_HF_SEND * p }
}
