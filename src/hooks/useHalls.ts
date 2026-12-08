import { useEffect, useState } from 'react'
import { SYNTH_ENTRIES, loadManifest } from '@/audio/halls'
import type { HallEntry } from '@/audio/irManifest'

export interface HallsState { halls: HallEntry[]; rejected: { id: string; reason: string }[]; ready: boolean }

/** Залы-модели доступны сразу; записи из манифеста подтягиваются асинхронно (ready — когда манифест прочитан). */
export function useHalls(): HallsState {
  const [state, setState] = useState<HallsState>({ halls: SYNTH_ENTRIES, rejected: [], ready: false })
  useEffect(() => {
    let alive = true
    void loadManifest().then(m => { if (alive) setState({ halls: [...SYNTH_ENTRIES, ...m.halls], rejected: m.rejected, ready: true }) })
    return () => { alive = false }
  }, [])
  return state
}
