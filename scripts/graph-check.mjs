// Автопроверка графа обработки на модели Web Audio (без браузера): цепь сигнала, замена лимитера, Wet/Dry, DSP.
// Запуск: npm run check:graph (нужен установленный typescript — он уже есть в devDependencies)
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const root = join(fileURLToPath(import.meta.url), '..', '..')
const out = mkdtempSync(join(tmpdir(), 'aura-graph-'))
const r = spawnSync(process.execPath, [join(root, 'node_modules/typescript/lib/tsc.js'), join(root, 'src/audio/AudioGraph.ts'), '--outDir', out, '--target', 'es2022', '--module', 'es2022', '--moduleResolution', 'bundler', '--lib', 'es2022,dom', '--skipLibCheck'], { encoding: 'utf8' })
if (r.status !== 0) { console.log(r.stdout || r.stderr); process.exit(1) }
writeFileSync(join(out, 'package.json'), '{"type":"module"}')
const { AudioGraph } = await import(pathToFileURL(join(out, 'AudioGraph.js')).href)
// Мини-модель Web Audio: узлы, рёбра, проверка достижимости входа → выхода
const edges = new Set(); let id = 0
class Param { constructor(v = 1) { this.value = v } setTargetAtTime(v) { this.value = v } }
class Node {
  constructor(kind) { this.kind = kind; this.id = id++ }
  connect(dest) { edges.add(this.id + '>' + dest.id); (Node.all ??= new Map()).set(this.id, this); Node.all.set(dest.id, dest); return dest }
  disconnect(dest) {
    if (dest === undefined) { for (const e of [...edges]) if (e.startsWith(this.id + '>')) edges.delete(e); return }
    const k = this.id + '>' + dest.id
    if (!edges.has(k)) throw new Error('InvalidAccessError: не подключено') // как в браузере
    edges.delete(k)
  }
}
const ctx = {
  currentTime: 0, destination: new Node('destination'),
  createGain() { const n = new Node('gain'); n.gain = new Param(1); return n },
  createBiquadFilter() { const n = new Node('biquad'); n.frequency = new Param(); n.Q = new Param(); return n },
  createDynamicsCompressor() { const n = new Node('compressor'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(); n.reduction = -3; return n }
}
const g = new AudioGraph(ctx, { volume: 0.8, dsp: true, inputGainDb: 0, wetDry: 0.35 })
const reach = (from, to) => { const seen = new Set([from.id]); const q = [from.id]; while (q.length) { const c = q.shift(); if (c === to.id) return true; for (const e of edges) { const [a, b] = e.split('>').map(Number); if (a === c && !seen.has(b)) { seen.add(b); q.push(b) } } } return false }
const through = (from, via, to) => reach(from, via) && reach(via, to)
let failed = 0; const check = (n, ok, i = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${n} ${i}`); if (!ok) failed++ }

check('Сигнал доходит до выхода сразу (без воркеров)', reach(g.input, ctx.destination))
const comp = [...Node.all.values()].find(n => n.kind === 'compressor')
check('Запасной лимитер на пути сигнала', through(g.input, comp, ctx.destination))
check('limiterReduction берётся с компрессора', g.limiterReduction === -3, String(g.limiterReduction))
// подмена лимитера на воркер-слот
const fakeIn = new Node('gain'), fakeOut = fakeIn; let disposed = 0
const slot = { input: fakeIn, output: fakeOut, reduction: -7.5, dispose() { disposed++ } }
g.setSlot('limiter', slot)
check('После замены: путь идёт через воркер-лимитер', through(g.input, fakeIn, ctx.destination))
check('После замены: компрессор отключён от пути', !through(g.input, comp, ctx.destination))
check('limiterReduction берётся с воркера', g.limiterReduction === -7.5)
g.setSlot('limiter', null)
check('Возврат: компрессор снова на пути', through(g.input, comp, ctx.destination) && !through(g.input, fakeIn, ctx.destination))
check('Замена слота вызывает dispose старого', disposed === 1)
// эффекты в слотах
const erN = new Node('gain'); const er = { input: erN, output: erN, dispose() {} }
for (const name of ['equalizer', 'earlyReflections', 'reverb', 'stereo', 'virtualizer']) {
  if (name === 'stereo') g.setSlot('earlyReflections', er) // стерео стоит на «мокрой» шине: сигнал там появляется только после ER/реверберации
  const n = new Node('gain'); const s = { input: n, output: n, dispose() {} }
  const before = reach(g.input, ctx.destination)
  g.setSlot(name, s)
  check(`Слот ${name}: подключён и сигнал проходит`, reach(g.input, n) && reach(n, ctx.destination) && before)
  g.setSlot(name, null)
  check(`Слот ${name}: снятие не рвёт цепь`, reach(g.input, ctx.destination) && !reach(g.input, n))
  if (name === 'stereo') g.setSlot('earlyReflections', null)
}
// Wet/Dry
const mix = m => { g.setWetDry(m, true); const nodes = [...Node.all.values()].filter(n => n.gain); return null }
void mix
const ws = []
for (const m of [0, 0.25, 0.5, 0.75, 1]) { g.setWetDry(m, true); ws.push(m) }
const gains = m => { g.setWetDry(m, true); const d = g.direct ?? null; return d }
void gains
// прямое чтение через приватные поля (JS их не скрывает)
const dw = m => { g.setWetDry(m, true); return [g.direct.gain.value, g.wet.gain.value] }
const [d0, w0] = dw(0), [d5, w5] = dw(0.5), [d1, w1] = dw(1)
check('Wet/Dry 0%: только прямой сигнал', d0 === 1 && w0 === 0, `dry=${d0} wet=${w0}`)
check('Wet/Dry 50%: прямой на полном уровне', d5 === 1 && Math.abs(w5 - Math.SQRT1_2) < 1e-9, `dry=${d5} wet=${w5.toFixed(3)}`)
check('Wet/Dry 100%: прямого нет, только обработанный', Math.abs(d1) < 1e-9 && w1 === 1, `dry=${d1.toExponential(1)} wet=${w1}`)
let mono = true, prev = 2; for (let m = 0.5; m <= 1.0001; m += 0.05) { const [d] = dw(Math.min(m, 1)); if (d > prev + 1e-9) mono = false; prev = d }
check('Wet/Dry: прямой сигнал плавно убывает на 50…100%', mono)
// Компенсация громкости и точки измерения
check('Точки измерения громкости: исходный сигнал и обработанный', g.rawTap === g.input && reach(g.input, g.processedTap) && reach(g.processedTap, ctx.destination))
g.setCompensationDb(-6.0206); check('Компенсация −6 дБ → усиление ≈ 0.5', Math.abs(g.comp.gain.value - 0.5) < 1e-3, g.comp.gain.value.toFixed(4))
g.setCompensationDb(0); check('Компенсация 0 дБ → усиление 1', Math.abs(g.comp.gain.value - 1) < 1e-9)
check('Измерение стоит ДО переключателя DSP (работает и при DSP выкл)', (() => { g.setDsp(false); const ok = reach(g.processedTap, g.processed); g.setDsp(true); return ok })())
// Точка измерения LUFS: после лимитера, но до регулятора громкости (показания не зависят от ползунка громкости)
check('Точка LUFS: на пути сигнала от входа и дальше к выходу с громкостью', reach(g.input, g.loudnessTap) && reach(g.loudnessTap, g.output) && !reach(g.output, g.loudnessTap))
check('Точка LUFS: работает и при DSP выкл (идёт после лимитера)', (() => { g.setDsp(false); const ok = reach(g.input, g.loudnessTap); g.setDsp(true); return ok })())
g.setSlot('limiter', slot)
check('Точка LUFS: после замены лимитера на воркер сигнал в неё приходит через воркер', through(g.input, fakeIn, g.loudnessTap))
g.setSlot('limiter', null)
check('Точка LUFS: после возврата запасного лимитера сигнал идёт через компрессор', through(g.input, comp, g.loudnessTap))
// DSP bypass
g.setDsp(false); check('DSP выкл: путь через bypass сохраняется', g.bypass.gain.value === 1 && g.processed.gain.value === 0)
g.setDsp(true); check('DSP вкл: обработанный путь', g.bypass.gain.value === 0 && g.processed.gain.value === 1)
g.dispose(); check('dispose отключает все узлы', !reach(g.input, ctx.destination))
console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены'); process.exit(failed ? 1 : 0)
