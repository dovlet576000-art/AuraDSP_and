import { useEffect, useMemo, useRef, useState } from 'react'
import { EQ_BANDS, bandLabel } from '@/audio/params'
import { TARGETS, autoEq, type TargetId } from '@/audio/autoEqMath'
import { measureRoom, micSupported, MeasureError, NOISE_S, type MeasureProgress, type MeasureResult } from '@/audio/AutoEqMeasure'
import { cn } from '@/utils/cn'

interface Props {
  gains: number[]
  onSetAllGains: (gains: number[]) => void
  /** остановить плеер перед измерением */
  onPause: () => void
}

type State = { kind: 'idle' } | { kind: 'measuring'; p: MeasureProgress } | { kind: 'done'; r: MeasureResult } | { kind: 'error'; msg: string }

const PHASE_TEXT = { prepare: 'Подготовка…', floor: 'Слушаю тишину — не шумите', noise: 'Играет шум — не двигайте микрофон' }
const fmt = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}`

/** Мини-график: отклонение от цели по полосам до (серым) и после (цветом) коррекции. */
function DeviationChart({ before, after }: { before: (number | null)[]; after: (number | null)[] }) {
  const W = 320, H = 110, pad = 14, R = 12
  const x = (i: number) => pad + (i / (EQ_BANDS.length - 1)) * (W - 2 * pad)
  const y = (v: number) => H / 2 - (Math.max(-R, Math.min(R, v)) / R) * (H / 2 - 8)
  const path = (v: (number | null)[]) => {
    let d = '', pen = false
    v.forEach((m, i) => { if (m === null) { pen = false; return } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(m).toFixed(1)} `; pen = true })
    return d
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" role="img" aria-label="Отклонение АЧХ от цели до и после коррекции">
      <line x1={pad} x2={W - pad} y1={H / 2} y2={H / 2} stroke="currentColor" className="text-white/25" strokeDasharray="3 3" />
      <path d={path(before)} fill="none" stroke="currentColor" className="text-white/40" strokeWidth={1.5} />
      <path d={path(after)} fill="none" stroke="currentColor" className="text-brand-300" strokeWidth={2} />
      {EQ_BANDS.map((f, i) => (i % 2 === 0 ? <text key={f} x={x(i)} y={H - 1} textAnchor="middle" className="fill-white/40" fontSize={8}>{f >= 1000 ? `${f / 1000}k` : f}</text> : null))}
      <text x={pad} y={9} className="fill-white/40" fontSize={8}>+{R} дБ</text>
      <text x={pad} y={H - 12} className="fill-white/40" fontSize={8}>−{R} дБ</text>
    </svg>
  )
}

export function AutoEq({ gains, onSetAllGains, onPause }: Props) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [target, setTarget] = useState<TargetId>('room')
  const [strength, setStrength] = useState(80)
  const [undo, setUndo] = useState<number[] | null>(null)
  const abort = useRef<AbortController | null>(null)
  const supported = micSupported()

  useEffect(() => () => abort.current?.abort(), [])

  const start = async () => {
    onPause()
    setUndo(null)
    const ac = new AbortController(); abort.current = ac
    setState({ kind: 'measuring', p: { phase: 'prepare', fraction: 0, micDb: -120 } })
    try {
      const r = await measureRoom(p => { if (!ac.signal.aborted) setState({ kind: 'measuring', p }) }, ac.signal)
      setState({ kind: 'done', r })
    } catch (e) {
      if (e instanceof MeasureError && e.code === 'aborted') setState({ kind: 'idle' })
      else setState({ kind: 'error', msg: e instanceof MeasureError ? e.message : 'Измерение не удалось' })
    }
  }
  const cancel = () => abort.current?.abort()

  // Пересчёт мгновенный: цель и силу можно менять без повторного измерения
  const result = useMemo(() => (state.kind === 'done' ? autoEq(state.r.levels, state.r.floor, target, strength / 100) : null), [state, target, strength])
  const before = useMemo(() => (result ? result.measured.map((m, i) => (m === null ? null : m - result.target[i])) : []), [result])
  const after = useMemo(() => (result ? result.predicted.map((m, i) => (m === null ? null : m - result.target[i])) : []), [result])
  const weak = result ? EQ_BANDS.filter((_, i) => !result.reliable[i]) : []

  const apply = () => { if (!result) return; setUndo(gains); onSetAllGains(result.gains) }

  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4" aria-label="Авто-EQ">
      <div>
        <h3 className="text-sm font-semibold">Авто-EQ · измерение микрофоном</h3>
        <p className="mt-0.5 text-xs text-white/50">
          Для реальных колонок. Поставьте микрофон (телефон или ноутбук) на место слушателя, воспроизведение остановится, колонки сыграют розовый шум ≈ {Math.round(NOISE_S)} с.
          В наушниках не работает — микрофон в комнате их не слышит.
        </p>
      </div>

      {!supported && <p className="text-xs text-amber-300/90">Микрофон недоступен: откройте приложение по https или через localhost.</p>}

      {state.kind !== 'measuring' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Целевая кривая">
            {TARGETS.map(t => (
              <button key={t.id} onClick={() => setTarget(t.id)} aria-pressed={target === t.id} title={t.hint}
                className={cn('rounded-full border px-3 py-1 text-xs font-medium transition-all',
                  target === t.id ? 'border-brand-400 bg-brand-500/25 text-brand-200' : 'border-white/10 text-white/70 hover:border-brand-500/40 hover:text-white')}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="space-y-1">
            <div className="flex items-baseline justify-between text-xs"><span className="text-white/70">Сила коррекции</span><span className="tabular-nums text-brand-300">{strength}%</span></div>
            <input type="range" aria-label="Сила коррекции, %" min={0} max={100} step={5} value={strength} onChange={e => setStrength(Number(e.target.value))} />
          </div>
        </div>
      )}

      {state.kind === 'measuring' && (
        <div className="space-y-2" role="status" aria-live="polite">
          <p className="text-sm text-white/80">{PHASE_TEXT[state.p.phase]}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-brand-400 transition-[width]" style={{ width: `${state.p.fraction * 100}%` }} /></div>
          <div className="flex items-center gap-2 text-[11px] text-white/50">
            <span>Микрофон</span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400/80" style={{ width: `${Math.max(0, Math.min(1, (state.p.micDb + 80) / 80)) * 100}%` }} /></div>
            <span className="w-14 text-right tabular-nums">{state.p.micDb > -119 ? `${state.p.micDb.toFixed(0)} дБ` : '—'}</span>
          </div>
        </div>
      )}

      {state.kind === 'error' && <p className="text-xs text-red-300" role="alert">{state.msg}</p>}

      {result && (
        <div className="space-y-2">
          <DeviationChart before={before} after={after} />
          <div className="flex items-center gap-3 text-[11px] text-white/50">
            <span className="flex items-center gap-1"><i className="inline-block h-0.5 w-4 bg-white/40" />до</span>
            <span className="flex items-center gap-1"><i className="inline-block h-0.5 w-4 bg-brand-300" />после</span>
            <span className="ml-auto tabular-nums">отклонение от цели: {result.rmsBefore.toFixed(1).replace('.', ',')} → <span className="text-brand-300">{result.rmsAfter.toFixed(1).replace('.', ',')} дБ</span></span>
          </div>
          <div className="flex gap-1 overflow-x-auto pb-1 text-center text-[10px] tabular-nums text-white/60">
            {EQ_BANDS.map((f, i) => (
              <div key={f} className="min-w-[38px] flex-1">
                <div className={cn('text-xs', result.reliable[i] ? 'text-brand-300' : 'text-white/30')}>{result.reliable[i] ? fmt(result.gains[i]) : '—'}</div>
                <div>{bandLabel(f).replace(' кГц', 'к').replace(' Гц', '')}</div>
              </div>
            ))}
          </div>
          {weak.length > 0 && <p className="text-[11px] text-amber-300/90">Полосы {weak.map(bandLabel).join(', ')} тише шума комнаты — их не трогаем (стоят «—»).</p>}
          {result.peakBoost > 3 && <p className="text-[11px] text-white/50">Подъём до +{result.peakBoost.toFixed(1).replace('.', ',')} дБ: уровень может вырасти, выходной лимитер защитит от клиппинга.</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {state.kind === 'measuring' ? (
          <button onClick={cancel} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:border-brand-500/40">Отмена</button>
        ) : (
          <>
            <button onClick={start} disabled={!supported}
              className="rounded-lg bg-brand-500/90 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-40">
              {state.kind === 'done' ? 'Измерить заново' : 'Измерить комнату'}
            </button>
            {result && <button onClick={apply} className="rounded-lg border border-brand-400 px-3 py-1.5 text-xs font-semibold text-brand-200 hover:bg-brand-500/20">Применить к эквалайзеру</button>}
            {undo && <button onClick={() => { onSetAllGains(undo); setUndo(null) }} className="rounded-lg px-3 py-1.5 text-xs text-white/60 hover:text-brand-300">Вернуть как было</button>}
          </>
        )}
      </div>
    </div>
  )
}
