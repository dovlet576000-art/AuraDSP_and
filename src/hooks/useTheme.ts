import { useCallback, useLayoutEffect, useState } from 'react'
import { applyTheme, loadMode, loadTheme, resolveScheme, saveMode, saveTheme, type Scheme, type ThemeId, type ThemeMode } from '@/utils/themes'

const query = '(prefers-color-scheme: dark)'
const systemDark = (): boolean => typeof matchMedia === 'function' && matchMedia(query).matches

export interface ThemeState { theme: ThemeId; setTheme: (id: ThemeId) => void; mode: ThemeMode; setMode: (m: ThemeMode) => void; scheme: Scheme }

export function useTheme(): ThemeState {
  const [theme, setThemeState] = useState<ThemeId>(loadTheme)
  const [mode, setModeState] = useState<ThemeMode>(loadMode)
  const [dark, setDark] = useState(systemDark)
  const scheme = resolveScheme(mode, dark)

  // в режиме «как в системе» следим за переключением темы в ОС
  useLayoutEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia(query)
    const on = () => setDark(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useLayoutEffect(() => { applyTheme(theme, scheme) }, [theme, scheme])

  const setTheme = useCallback((id: ThemeId) => { setThemeState(id); saveTheme(id) }, [])
  const setMode = useCallback((m: ThemeMode) => { setModeState(m); saveMode(m) }, [])
  return { theme, setTheme, mode, setMode, scheme }
}
