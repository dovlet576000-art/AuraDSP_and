// Автопроверка FDN-реверберации без браузера. Запуск: npm run check:dsp (Node ≥ 22.6)
const SR = 48000
let Ctor
globalThis.sampleRate = SR
globalThis.AudioWorkletProcessor = class { constructor() { this.port = {} } }
globalThis.registerProcessor = (_n, c) => { Ctor = c }
await import('../src/audio/worklets/reverb-processor.ts')

const db = x => 20 * Math.log10(x + 1e-12)
let failed = 0
const check = (name, ok, info) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info ?? ''}`); if (!ok) failed++ }

function run(seconds, paramsAt, signal) {
  const proc = new Ctor()
  const blocks = Math.floor(seconds * SR / 128)
  const out = []
  let nan = false, peak = 0, maxStep = 0, prev = 0
  for (let b = 0; b < blocks; b++) {
    const p = paramsAt(b)
    const params = { decay: [p.decay], size: [p.size], damping: [p.damping], diffusion: [p.diffusion], preDelay: [p.pre] }
    const L = new Float32Array(128), R = new Float32Array(128)
    for (let i = 0; i < 128; i++) { const v = signal(b, i); L[i] = v; R[i] = v * 0.9 }
    const oL = new Float32Array(128), oR = new Float32Array(128)
    proc.process([[L, R]], [[oL, oR]], params)
    let s = 0
    for (let i = 0; i < 128; i++) {
      if (!Number.isFinite(oL[i]) || !Number.isFinite(oR[i])) nan = true
      peak = Math.max(peak, Math.abs(oL[i])); s += oL[i] * oL[i]
      maxStep = Math.max(maxStep, Math.abs(oL[i] - prev)); prev = oL[i]
    }
    out.push(Math.sqrt(s / 128))
  }
  return { out, nan, peak, maxStep }
}
const impulse = (b, i) => (b === 0 && i === 0 ? 1 : 0)
const noise = () => (Math.random() * 2 - 1) * 0.3

for (const p of [
  { name: 'Concert Hall Medium', decay: 2.4, size: 0.68, damping: 0.42, diffusion: 0.78, pre: 24 },
  { name: 'Cathedral', decay: 7.5, size: 1, damping: 0.3, diffusion: 0.9, pre: 45 },
  { name: 'Studio', decay: 0.6, size: 0.2, damping: 0.6, diffusion: 0.6, pre: 4 }
]) {
  const imp = run(Math.max(p.decay * 2.5, 4), () => p, impulse)
  check(`${p.name}: стабильность`, !imp.nan && imp.peak < 0.5, `peak=${imp.peak.toFixed(3)}`)
  const e = imp.out.map(x => x * x); const tot = e.reduce((a, b) => a + b, 0)
  let acc = tot; const edc = e.map(x => (acc -= x))
  const i5 = edc.findIndex(v => v < tot * 10 ** -0.5), i25 = edc.findIndex(v => v < tot * 10 ** -2.5)
  const t60 = ((i25 - i5) * 128 / SR) * 3
  check(`${p.name}: время затухания`, t60 > p.decay * 0.6 && t60 < p.decay * 1.1, `заданное ${p.decay} c, измеренное ${t60.toFixed(2)} c`)
  const nz = run(6, () => p, noise).out.slice(-200)
  const rel = db(nz.reduce((a, b) => a + b, 0) / nz.length) - db(0.173)
  check(`${p.name}: уровень хвоста`, rel > -12 && rel < -3, `${rel.toFixed(1)} дБ к входу`)
}

// резкая смена параметров посреди сигнала не должна давать NaN и скачков
const jump = run(6, b => (b < 1500 ? { decay: 0.5, size: 0, damping: 0.9, diffusion: 0, pre: 0 } : { decay: 12, size: 1, damping: 0, diffusion: 1, pre: 200 }), noise)
check('Резкая смена параметров: без NaN', !jump.nan && jump.peak < 2, `peak=${jump.peak.toFixed(2)}`)
check('Резкая смена параметров: без разрывов', jump.maxStep < 1.0, `max шаг между отсчётами=${jump.maxStep.toFixed(3)}`)

console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены')
process.exit(failed ? 1 : 0)
