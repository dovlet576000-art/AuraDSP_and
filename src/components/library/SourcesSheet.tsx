import { Icon } from '@/components/ui/Icon'
import { SourcesPanel } from './SourcesPanel'
import type { SourcesApi } from '@/hooks/useSources'

/** Окно «Источники»: на телефоне выезжает снизу, на планшете — по центру. */
export function SourcesSheet({ s, trackCount, onClose }: { s: SourcesApi; trackCount: number; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label="Источники музыки"
        className="max-h-[88dvh] w-full max-w-lg space-y-4 overflow-y-auto overscroll-contain rounded-t-3xl border border-white/10 bg-graphite-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-serif text-xl font-medium">Источники музыки</h3>
          <button onClick={onClose} aria-label="Закрыть" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/60 active:bg-white/10"><Icon name="x" size={18} /></button>
        </div>
        <SourcesPanel s={s} trackCount={trackCount} />
      </div>
    </div>
  )
}
