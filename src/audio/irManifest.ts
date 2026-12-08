/**
 * Манифест залов свёртки (public/ir/manifest.json) и политика лицензий.
 * В проект можно встраивать только записи с лицензией, разрешающей распространение в составе приложения:
 * CC0 / CC BY (нужна атрибуция) / собственные записи. CC BY-SA, NC, «unknown» и любые другие — отклоняются.
 */
export type SpaceMode = 'algo' | 'conv'
export const isSpaceMode = (v: unknown): v is SpaceMode => v === 'algo' || v === 'conv'

export const ALLOWED_LICENSES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'own'] as const
export type AllowedLicense = (typeof ALLOWED_LICENSES)[number]
export const LICENSE_LABEL: Record<AllowedLicense, string> = { 'CC0-1.0': 'CC0 1.0', 'CC-BY-4.0': 'CC BY 4.0', 'CC-BY-3.0': 'CC BY 3.0', own: 'собственная запись' }

export interface HallEntry {
  id: string
  name: string
  kind: 'synthetic' | 'file'
  /** короткое описание */
  blurb: string
  /** оценка RT60, с (для моделей — заданная, для записей — если указана в манифесте) */
  rt60?: number
  file?: string
  license?: AllowedLicense
  author?: string
  source?: string
  attribution?: string
}

export interface ManifestResult { halls: HallEntry[]; rejected: { id: string; reason: string }[] }

const ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.(wav|flac|mp3|ogg)$/
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null)

/** Проверяет манифест: каждая запись обязана иметь допустимую лицензию, автора и (кроме своих записей) ссылку-источник. */
export function sanitizeManifest(raw: unknown, reservedIds: string[] = []): ManifestResult {
  const out: ManifestResult = { halls: [], rejected: [] }
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { halls?: unknown }).halls) ? ((raw as { halls: unknown[] }).halls) : null
  if (!list) return out
  const seen = new Set(reservedIds)
  for (const item of list) {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const id = typeof o.id === 'string' ? o.id : '?'
    const reject = (reason: string) => out.rejected.push({ id, reason })
    if (!ID_RE.test(id)) { reject('некорректный id'); continue }
    if (seen.has(id)) { reject('повторяющийся id'); continue }
    const name = str(o.name, 60); if (!name) { reject('нет названия'); continue }
    const file = typeof o.file === 'string' && FILE_RE.test(o.file) ? o.file : null; if (!file) { reject('некорректное имя файла'); continue }
    const license = ALLOWED_LICENSES.find(l => l === o.license)
    if (!license) { reject(`лицензия «${String(o.license)}» не разрешает встраивание`); continue }
    const author = str(o.author, 120); if (!author) { reject('не указан автор'); continue }
    let source: string | undefined
    if (license !== 'own') {
      const s = str(o.source, 300)
      if (!s || !/^https:\/\/[^\s]+$/.test(s)) { reject('нужна ссылка-источник https://'); continue }
      source = s
    }
    const rt60 = typeof o.rt60 === 'number' && Number.isFinite(o.rt60) && o.rt60 > 0 && o.rt60 < 30 ? o.rt60 : undefined
    const attribution = str(o.attribution, 300) ?? undefined
    seen.add(id)
    out.halls.push({ id, name, kind: 'file', blurb: 'Запись реального зала', rt60, file, license, author, source, attribution })
  }
  return out
}
