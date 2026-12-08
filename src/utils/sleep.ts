/** Таймер сна: когда начинать затухание и когда остановить воспроизведение. */

export type SleepMode = 'off' | 'time' | 'track'
export interface SleepState { mode: SleepMode; endsAt: number } // endsAt — миллисекунды (Date.now), для режима 'time'
export const SLEEP_OFF: SleepState = { mode: 'off', endsAt: 0 }
export const SLEEP_FADE_TIME = 20 // с: затухание в конце таймера по времени
export const SLEEP_FADE_TRACK = 8 // с: затухание в конце текущего трека
export const SLEEP_MINUTES = [15, 30, 45, 60] as const

export interface SleepStep {
  /** Сколько секунд осталось до остановки */
  remaining: number
  /** Пора ли уже затухать */
  inFade: boolean
  /** Время вышло (только для режима 'time'; режим 'track' заканчивается вместе с треком) */
  done: boolean
}

export function sleepStep(s: SleepState, nowMs: number, trackRemaining: number): SleepStep {
  if (s.mode === 'time') {
    const remaining = Math.max(0, (s.endsAt - nowMs) / 1000)
    return { remaining, inFade: remaining <= SLEEP_FADE_TIME, done: remaining <= 0 }
  }
  if (s.mode === 'track') {
    const remaining = Math.max(0, trackRemaining)
    return { remaining, inFade: remaining <= SLEEP_FADE_TRACK, done: false }
  }
  return { remaining: 0, inFade: false, done: false }
}
