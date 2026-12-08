export type ThemeId = 'forest' | 'emerald' | 'sapphire' | 'amber' | 'rose' | 'violet' | 'cyan' | 'orange' | 'lime'
type Shade = 300 | 400 | 500 | 600 | 800
export interface Theme { id: ThemeId; label: string; hue: number; shades: Record<Shade, string> } // цвета вида "R G B"; hue — оттенок тёмного фона

export const THEMES: Theme[] = [
  { id: 'forest', label: 'Лес', hue: 150, shades: { 300: '190 214 176', 400: '146 182 132', 500: '106 148 94', 600: '84 120 72', 800: '38 62 40' } },
  { id: 'emerald', label: 'Изумруд', hue: 160, shades: { 300: '110 231 183', 400: '52 211 153', 500: '16 185 129', 600: '11 143 100', 800: '6 78 59' } },
  { id: 'sapphire', label: 'Сапфир', hue: 215, shades: { 300: '147 197 253', 400: '96 165 250', 500: '59 130 246', 600: '37 99 235', 800: '30 58 138' } },
  { id: 'amber', label: 'Янтарь', hue: 38, shades: { 300: '252 211 77', 400: '251 191 36', 500: '245 158 11', 600: '202 120 6', 800: '120 53 15' } },
  { id: 'rose', label: 'Роза', hue: 345, shades: { 300: '253 164 175', 400: '251 113 133', 500: '244 63 94', 600: '225 29 72', 800: '159 18 57' } },
  { id: 'violet', label: 'Аметист', hue: 270, shades: { 300: '216 180 254', 400: '192 132 252', 500: '168 85 247', 600: '147 51 234', 800: '107 33 168' } },
  { id: 'cyan', label: 'Бирюза', hue: 190, shades: { 300: '103 232 249', 400: '34 211 238', 500: '6 182 212', 600: '8 145 178', 800: '21 94 117' } },
  { id: 'orange', label: 'Апельсин', hue: 24, shades: { 300: '253 186 116', 400: '251 146 60', 500: '249 115 22', 600: '234 88 12', 800: '154 52 18' } },
  { id: 'lime', label: 'Лайм', hue: 85, shades: { 300: '190 242 100', 400: '163 230 53', 500: '132 204 22', 600: '101 163 13', 800: '63 98 18' } }
]

export type ThemeMode = 'system' | 'light' | 'dark'
export type Scheme = 'light' | 'dark'
export const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'Как в системе' },
  { id: 'light', label: 'Светлая' },
  { id: 'dark', label: 'Тёмная' }
]
export const DEFAULT_THEME: ThemeId = 'forest'
const MODE_KEY = 'aura-mode'
const STORAGE_KEY = 'aura-theme'
const find = (id: ThemeId): Theme => THEMES.find(t => t.id === id) ?? THEMES[0]
export const toRgb = (v: string): string => `rgb(${v.split(' ').join(',')})`

/** HSL → "R G B" (для тёмных поверхностей, подкрашенных под тему). */
export function hslTriplet(h: number, s: number, l: number): string {
  const sat = s / 100, light = l / 100
  const k = (n: number) => (n + h / 30) % 12
  const a = sat * Math.min(light, 1 - light)
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0), f(8), f(4)].map(x => Math.round(x * 255)).join(' ')
}

/** Светлее на долю t (смешивание с белым) — оттенок 200 для акцентов. */
const lighten = (v: string, t: number): string => v.split(' ').map(x => Math.round(Number(x) + (255 - Number(x)) * t)).join(' ')
/** Темнее на долю t (смешивание с чёрным) — для текста-акцента на светлом фоне. */
const darken = (v: string, t: number): string => v.split(' ').map(x => Math.round(Number(x) * (1 - t))).join(' ')

export const resolveScheme = (mode: ThemeMode, systemDark: boolean): Scheme => (mode === 'system' ? (systemDark ? 'dark' : 'light') : mode)

export function surfaces(id: ThemeId, scheme: Scheme = 'dark'): Record<'950' | '900' | '800' | '700' | '600', string> {
  const { hue } = find(id)
  if (scheme === 'light') return { '950': hslTriplet(hue, 32, 97), '900': hslTriplet(hue, 30, 95), '800': hslTriplet(hue, 28, 92), '700': hslTriplet(hue, 26, 88), '600': hslTriplet(hue, 24, 82) }
  return { '950': hslTriplet(hue, 26, 5), '900': hslTriplet(hue, 24, 8), '800': hslTriplet(hue, 22, 11.5), '700': hslTriplet(hue, 20, 15.5), '600': hslTriplet(hue, 18, 21) }
}

/** Применяет акцент и поверхности; на светлом фоне акцентный текст (200/300) темнеет, чтобы читаться. */
export function applyTheme(id: ThemeId, scheme: Scheme = 'dark'): void {
  const t = find(id)
  const root = document.documentElement
  const light = scheme === 'light'
  ;(Object.keys(t.shades) as unknown as Shade[]).forEach(k => root.style.setProperty(`--brand-${k}`, t.shades[k]))
  root.style.setProperty('--brand-200', light ? darken(t.shades[600], 0.5) : lighten(t.shades[300], 0.45))
  if (light) {
    root.style.setProperty('--brand-300', darken(t.shades[600], 0.3))
    root.style.setProperty('--brand-800', lighten(t.shades[500], 0.7))
  }
  const s = surfaces(id, scheme)
  ;(Object.keys(s) as (keyof typeof s)[]).forEach(k => root.style.setProperty(`--g-${k}`, s[k]))
  root.style.setProperty('--fg', light ? '22 30 26' : '255 255 255')
  root.style.setProperty('--halo-a', light ? '0.22' : '0.38')
  root.style.setProperty('--halo-b', light ? '0.10' : '0.14')
  root.style.colorScheme = scheme
  root.dataset.theme = t.id
  root.dataset.scheme = scheme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', toRgb(s['950']))
}

export function loadMode(): ThemeMode {
  try {
    const v = localStorage.getItem(MODE_KEY)
    if (v === 'system' || v === 'light' || v === 'dark') return v
  } catch { /* хранилище недоступно */ }
  return 'system'
}

export function saveMode(m: ThemeMode): void {
  try { localStorage.setItem(MODE_KEY, m) } catch { /* хранилище недоступно */ }
}

export function loadTheme(): ThemeId {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (THEMES.some(t => t.id === v)) return v as ThemeId
  } catch { /* хранилище недоступно */ }
  return DEFAULT_THEME
}

export function saveTheme(id: ThemeId): void {
  try { localStorage.setItem(STORAGE_KEY, id) } catch { /* хранилище недоступно */ }
}

/** Цвета для canvas (CSS-переменные там не работают напрямую). */
export interface CanvasPalette { main: string; deep: string; bg: string; text: string; grid: string; row: string; mark: string }
export const canvasColors = (id: ThemeId, scheme: Scheme = 'dark'): CanvasPalette => {
  const t = find(id)
  const bg = surfaces(id, scheme)['900'].split(' ').join(',')
  if (scheme === 'light') {
    return { main: toRgb(t.shades[500]), deep: toRgb(lighten(t.shades[500], 0.6)), bg, text: 'rgba(22,30,26,0.6)', grid: 'rgba(22,30,26,0.12)', row: 'rgba(22,30,26,0.08)', mark: 'rgb(22,30,26)' }
  }
  return { main: toRgb(t.shades[400]), deep: toRgb(t.shades[800]), bg, text: 'rgba(255,255,255,0.35)', grid: 'rgba(255,255,255,0.07)', row: 'rgba(255,255,255,0.06)', mark: '#fff' }
}
