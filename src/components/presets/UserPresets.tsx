import { useRef, useState } from 'react'
import type { UserPreset } from '@/utils/userPresets'
import { MAX_NAME_LENGTH, MAX_USER_PRESETS } from '@/utils/userPresets'
import { cn } from '@/utils/cn'
import { Icon } from '@/components/ui/Icon'

interface Props {
  presets: UserPreset[]
  activeName: string | null
  onApply: (p: UserPreset) => void
  onSave: (name: string) => string | null // текст ошибки или null
  onDelete: (id: string) => void
  onExport: () => void
  onImport: (file: File) => Promise<string>
}

export function UserPresets({ presets, activeName, onApply, onSave, onDelete, onExport, onImport }: Props) {
  const [name, setName] = useState('')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const save = () => {
    const err = onSave(name)
    if (err) setMessage({ text: err, error: true })
    else { setMessage({ text: 'Пресет сохранён', error: false }); setName('') }
  }

  return (
    <section className="panel space-y-4 p-5 lg:p-6" aria-label="Мои пресеты">
      <div>
        <h3 className="font-serif text-2xl font-medium">Мои пресеты</h3>
        <p className="text-sm text-white/50">Сохраняют параметры пространства и положение эквалайзера. {presets.length}/{MAX_USER_PRESETS}</p>
      </div>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); save() }}>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={MAX_NAME_LENGTH} placeholder="Название пресета" aria-label="Название пресета"
          className="h-10 min-w-0 flex-1 rounded-full border border-white/10 bg-black/20 px-4 text-sm placeholder:text-white/35 focus:border-brand-500/60 focus:outline-none" />
        <button type="submit" className="h-10 shrink-0 rounded-full border border-brand-500/50 bg-brand-600/25 px-4 text-sm text-brand-200 transition-colors hover:bg-brand-600/35">Сохранить текущие</button>
      </form>
      {presets.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Сохранённые пресеты">
          {presets.map(p => (
            <li key={p.id} className={cn('flex items-center rounded-full border text-sm', activeName === p.name ? 'border-brand-400/70 bg-brand-600/25 text-brand-200' : 'border-white/10 bg-white/[0.03] text-white/75')}>
              <button onClick={() => onApply(p)} className="rounded-l-full py-1.5 pl-3.5 pr-2 hover:text-white">{p.name}</button>
              <button onClick={() => onDelete(p.id)} aria-label={`Удалить пресет ${p.name}`} className="rounded-r-full py-1.5 pl-1 pr-2.5 text-white/40 hover:text-white"><Icon name="x" size={13} /></button>
            </li>))}
        </ul>)}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onExport} disabled={presets.length === 0} className="rounded-full border border-white/15 px-4 py-1.5 text-sm text-white/80 transition-colors hover:border-brand-500/50 disabled:opacity-35">Экспорт в файл</button>
        <button onClick={() => fileRef.current?.click()} className="rounded-full border border-white/15 px-4 py-1.5 text-sm text-white/80 transition-colors hover:border-brand-500/50">Импорт из файла</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async e => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) { const text = await onImport(f); setMessage({ text, error: text.startsWith('Не') || text.startsWith('Файл') }) }
        }} />
        {message && <span role="status" className={cn('text-xs', message.error ? 'text-amber-300' : 'text-brand-300')}>{message.text}</span>}
      </div>
    </section>
  )
}
