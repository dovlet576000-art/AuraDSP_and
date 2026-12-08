import type { Track } from '@/types'
import { cn } from '@/utils/cn'
import { Icon, Logo, type IconName } from '@/components/ui/Icon'
import { Cover } from '@/components/ui/Cover'

export type View = 'now' | 'studio' | 'eq' | 'library' | 'settings'
export const NAV: { id: View; label: string; icon: IconName }[] = [
  { id: 'now', label: 'Сейчас играет', icon: 'now' },
  { id: 'studio', label: 'Студия', icon: 'studio' },
  { id: 'eq', label: 'Эквалайзер', icon: 'eq' },
  { id: 'library', label: 'Библиотека', icon: 'library' },
  { id: 'settings', label: 'Настройки', icon: 'settings' }
]

interface Props { view: View; onView: (v: View) => void; track: Track | undefined; playing: boolean }

/** Левая панель для широких экранов. */
export function Sidebar({ view, onView, track, playing }: Props) {
  return (
    <aside className="hidden w-52 shrink-0 flex-col gap-4 md:flex lg:w-56">
      <div className="panel flex flex-col items-center gap-1.5 py-5">
        <Logo size={34} />
        <span className="text-sm font-semibold tracking-[0.35em]">AURA</span>
        <span className="text-[10px] tracking-[0.4em] text-white/45">DSP</span>
      </div>
      <nav className="panel space-y-1 p-2" aria-label="Разделы">
        {NAV.map(n => (
          <button key={n.id} onClick={() => onView(n.id)} aria-current={view === n.id ? 'page' : undefined}
            className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors', view === n.id ? 'bg-brand-600/25 text-brand-200' : 'text-white/70 hover:bg-white/[0.06] hover:text-white')}>
            <Icon name={n.icon} size={17} />{n.label}
          </button>))}
      </nav>
      <div className="flex-1" />
      <div className="panel flex items-center gap-3 p-3">
        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-graphite-700">
          <Cover src={track?.cover} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium">{track?.title ?? 'Нет трека'}</span>
          <span className="block text-[11px] text-white/45">{track ? (playing ? 'Играет' : 'Пауза') : 'Нет музыки'}</span>
        </span>
      </div>
    </aside>
  )
}

/**
 * Нижняя навигация для телефона и планшета: плавающая капсула из тёмного стекла с тонкой светлой окантовкой.
 * Активная вкладка — своя «таблетка», которая плавно скользит между пунктами; значок над подписью.
 * Капсула стоит над зоной жестов системы (safe-area), на планшете не растягивается на весь экран.
 */
export function BottomNav({ view, onView }: Pick<Props, 'view' | 'onView'>) {
  const index = Math.max(0, NAV.findIndex(n => n.id === view))
  return (
    <nav aria-label="Разделы" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[calc(env(safe-area-inset-bottom)+0.5rem)] md:hidden">
      <div className="nav-capsule pointer-events-auto relative mx-auto flex max-w-xl rounded-full p-1.5 [@media(max-height:480px)]:p-1">
        <span aria-hidden className="pointer-events-none absolute inset-y-1.5 left-1.5 right-1.5 [@media(max-height:480px)]:inset-y-1 [@media(max-height:480px)]:left-1 [@media(max-height:480px)]:right-1">
          <span className="nav-pill block h-full rounded-full transition-transform duration-300 ease-[cubic-bezier(.3,.9,.3,1)]"
            style={{ width: `${100 / NAV.length}%`, transform: `translate3d(${index * 100}%,0,0)` }} />
        </span>
        {NAV.map(n => {
          const active = view === n.id
          return (
            <button key={n.id} onClick={() => onView(n.id)} aria-current={active ? 'page' : undefined}
              className={cn('relative z-10 flex min-h-[3.75rem] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full px-0.5 text-[11px] font-medium leading-none transition-colors duration-300 sm:text-xs [@media(max-height:480px)]:min-h-[2.4rem] [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-2', active ? 'nav-active' : 'text-white')}>
              <Icon name={n.icon} size={24} />
              <span className="max-w-full truncate [@media(max-height:480px)]:hidden sm:[@media(max-height:480px)]:inline">{n.label === 'Сейчас играет' ? 'Плеер' : n.label}</span>
            </button>)
        })}
      </div>
    </nav>
  )
}
