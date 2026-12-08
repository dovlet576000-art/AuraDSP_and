/** Пользовательские пресеты: проверка, импорт и экспорт (чистые функции). */
import type { ReverbParams } from '@/types'
import { PARAM_SPECS, EQ_BANDS, EQ_MIN_DB, EQ_MAX_DB } from '@/audio/params'

export interface UserPreset { id: string; name: string; params: ReverbParams; eq: number[] }
export const MAX_USER_PRESETS = 30
export const MAX_NAME_LENGTH = 40
const FORMAT = 'aura-dsp-presets'

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)
const newId = () => `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
  return name.length > 0 ? name : null
}

/** Свободное имя: «Зал», «Зал (2)», «Зал (3)»… */
export function uniqueName(name: string, taken: readonly string[]): string {
  const set = new Set(taken.map(t => t.toLowerCase()))
  if (!set.has(name.toLowerCase())) return name
  for (let i = 2; i < 1000; i++) {
    const candidate = `${name.slice(0, MAX_NAME_LENGTH - 6)} (${i})`
    if (!set.has(candidate.toLowerCase())) return candidate
  }
  return `${name.slice(0, 20)} ${newId()}`
}

/** Проверяет и ограничивает значения. Отсутствующие параметры берутся по умолчанию. */
export function sanitizePreset(raw: unknown): UserPreset | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = cleanName(r.name)
  if (!name) return null
  const rp = (r.params && typeof r.params === 'object' ? r.params : {}) as Record<string, unknown>
  const params = {} as ReverbParams
  for (const s of PARAM_SPECS) params[s.key] = isNum(rp[s.key]) ? clamp(rp[s.key] as number, s.min, s.max) : s.def
  const eqRaw = Array.isArray(r.eq) ? (r.eq as unknown[]) : []
  const eq = EQ_BANDS.map((_, i) => (isNum(eqRaw[i]) ? clamp(eqRaw[i] as number, EQ_MIN_DB, EQ_MAX_DB) : 0))
  return { id: typeof r.id === 'string' && r.id.length > 0 && r.id.length < 80 ? r.id : newId(), name, params, eq }
}

export function sanitizeList(raw: unknown): UserPreset[] {
  if (!Array.isArray(raw)) return []
  const out: UserPreset[] = []
  const names = new Set<string>()
  for (const item of raw) {
    const p = sanitizePreset(item)
    if (!p || names.has(p.name.toLowerCase())) continue
    names.add(p.name.toLowerCase()); out.push(p)
    if (out.length >= MAX_USER_PRESETS) break
  }
  return out
}

export function createPreset(name: string, params: ReverbParams, eq: number[]): UserPreset {
  return { id: newId(), name, params: { ...params }, eq: [...eq] }
}

export function serialize(list: readonly UserPreset[]): string {
  return JSON.stringify({ format: FORMAT, version: 1, presets: list.map(({ name, params, eq }) => ({ name, params, eq })) }, null, 2)
}

export interface ImportResult { presets: UserPreset[]; skipped: number }

/** Разбирает файл импорта. Имена, занятые в `taken` (встроенные и уже сохранённые), получают суффикс. */
export function parseImport(text: string, taken: readonly string[]): ImportResult | null {
  let data: unknown
  try { data = JSON.parse(text) } catch { return null }
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (d.format !== FORMAT || !Array.isArray(d.presets)) return null
  const used = [...taken]
  const presets: UserPreset[] = []
  let skipped = 0
  for (const item of d.presets) {
    const p = sanitizePreset(item)
    if (!p || presets.length + taken.length >= MAX_USER_PRESETS + 100) { skipped++; continue }
    const name = uniqueName(p.name, used)
    used.push(name)
    presets.push({ ...p, id: newId(), name })
  }
  return { presets, skipped }
}
