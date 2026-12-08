/** Приветствие по времени суток и имя пользователя. */
export const MAX_USER_NAME = 24

/** Убирает лишние пробелы и обрезает имя; пустое имя → ''. */
export function cleanUserName(v: unknown): string {
  if (typeof v !== 'string') return ''
  return v.replace(/\s+/g, ' ').trim().slice(0, MAX_USER_NAME).trim()
}

export function greetingFor(hour: number, name?: string): string {
  const base = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер'
  const n = cleanUserName(name)
  return n ? `${base}, ${n}` : base
}
