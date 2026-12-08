import type { RepeatMode } from './storage'

export interface OrderState {
  ids: string[] // доступные (готовые) треки в порядке списка
  current: string | null
  shuffle: boolean
  repeat: RepeatMode
  played: ReadonlySet<string> // что уже играло в текущем круге (для shuffle)
  random: () => number
}

/**
 * Какой трек играть следом.
 * auto=true — трек закончился сам; false — нажата кнопка «Следующий».
 * Возвращает null, если воспроизведение должно остановиться.
 */
export function pickNext(s: OrderState, auto: boolean): string | null {
  const { ids, current } = s
  if (ids.length === 0) return null
  if (auto && s.repeat === 'one') return current
  if (s.shuffle) {
    let pool = ids.filter(id => id !== current && !s.played.has(id))
    if (pool.length === 0) {
      if (auto && s.repeat !== 'all') return null // круг закончился
      pool = ids.filter(id => id !== current) // новый круг
      if (pool.length === 0) return auto ? (s.repeat === 'all' ? current : null) : current
    }
    return pool[Math.floor(s.random() * pool.length)]
  }
  const i = current ? ids.indexOf(current) : -1
  if (i < 0) return ids[0]
  if (i < ids.length - 1) return ids[i + 1]
  return auto && s.repeat !== 'all' ? null : ids[0]
}
