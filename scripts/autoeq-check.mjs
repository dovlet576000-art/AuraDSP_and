// Проверка Авто-EQ без браузера. Запуск: npm run check:autoeq (Node ≥ 22.6)
import { register } from 'node:module'
register('./ts-resolve.mjs', import.meta.url)
const M = await import('../src/audio/autoEqMath.ts')
const { EQ_BANDS } = await import('../src/audio/params.ts')
const { eqResponseDb } = await import('../src/audio/eqResponse.ts')
const { pinkNoise } = await import('../src/audio/AutoEqMeasure.ts')
let failed = 0
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++ }

// Синтетический спектр: розовый шум (мощность ∝ 1/f), умноженный на «комнату» (кусочно-линейная по log f)
const SR = 48000, FFT = 8192, binHz = SR / FFT, N = FFT / 2
const room = (curve) => { // curve: gain по полосам EQ_BANDS, дБ → линейная интерполяция по log f
  return f => {
    const x = EQ_BANDS.map(Math.log), lf = Math.log(f)
    if (lf <= x[0]) return curve[0]
    if (lf >= x[x.length - 1]) return curve[curve.length - 1]
    let i = 0; while (x[i + 1] < lf) i++
    const t = (lf - x[i]) / (x[i + 1] - x[i]); return curve[i] * (1 - t) + curve[i + 1] * t
  }
}
const spectrum = (roomDb, offset = 0) => { const p = new Float64Array(N); for (let k = 1; k < N; k++) p[k] = Math.pow(10, (roomDb(k * binHz) + offset) / 10) / (k * binHz); return p }
const silence = (db) => { const p = new Float64Array(N); p.fill(Math.pow(10, db / 10)); return p }

const flatRoom = room(EQ_BANDS.map(() => 0))
const lvFlat = M.bandLevelsDb(spectrum(flatRoom), binHz)
const finite = lvFlat.every(Number.isFinite)
const spread = Math.max(...lvFlat) - Math.min(...lvFlat)
check('Розовый шум даёт ровные уровни полос (разброс < 1 дБ)', finite && spread < 1, `${spread.toFixed(2)} дБ`)

const floorLow = M.bandLevelsDb(silence(-70), binHz) // тишина намного ниже сигнала (белый шум комнаты: в верхних полосах бинов больше, поэтому запас большой)
const flat = M.autoEq(lvFlat, floorLow, 'flat', 1)
check('Ровная комната → нулевые гейны', flat.gains.every(g => Math.abs(g) <= 0.5), flat.gains.join(' '))

// Комната со «знакомыми» отклонениями: подъём баса, провал в середине, спад верха
const bad = [5, 4, 2, 0, -1, -3, -4, -2, 0, 1, 0, -3, -6]
const lvBad = M.bandLevelsDb(spectrum(room(bad)), binHz)
const res = M.autoEq(lvBad, floorLow, 'flat', 1)
check('Коррекция уменьшает отклонение от цели вдвое и больше', res.rmsAfter < res.rmsBefore * 0.5, `${res.rmsBefore.toFixed(2)} → ${res.rmsAfter.toFixed(2)} дБ`)
check('Излишки режутся, нехватка поднимается', res.gains[0] < -1 && res.gains[6] > 1, res.gains.join(' '))
const maxBoostOk = res.gains.every((g, i) => g <= M.maxBoostDb(EQ_BANDS[i]) + 1e-9 && g >= -12)
check('Подъёмы не выше лимитов (+6 дБ, +3 дБ на ≤ 80 Гц), срезы не глубже −12 дБ', maxBoostOk)
check('Гейны кратны 0,5 дБ', res.gains.every(g => Math.abs(g * 2 - Math.round(g * 2)) < 1e-9))

// Предсказание совпадает с реальным откликом каскада
const resp = eqResponseDb(res.gains, EQ_BANDS)
check('Предсказанная АЧХ = измеренная + отклик эквалайзера', res.predicted.every((p, i) => p === null || Math.abs(p - (res.measured[i] + resp[i])) < 1e-6))

// Абсолютный уровень не важен: громче/тише в комнате — те же гейны
const loud = M.autoEq(M.bandLevelsDb(spectrum(room(bad), 17), binHz), M.bandLevelsDb(silence(-53), binHz), 'flat', 1)
check('Общая громкость измерения не влияет на гейны', loud.gains.every((g, i) => g === res.gains[i]))

// Глубокий провал (интерференция) не поднимаем
const nullRoom = EQ_BANDS.map(() => 0); nullRoom[4] = nullRoom[5] = nullRoom[6] = -20 // широкий глубокий провал (полосы 2/3 окт. сглаживают узкие)
const rn = M.autoEq(M.bandLevelsDb(spectrum(room(nullRoom)), binHz), floorLow, 'flat', 1)
check('Провал глубже 10 дБ не заливается подъёмом', rn.gains[5] <= 1 && rn.gains.every(g => Math.abs(g) <= 3.5), rn.gains.join(" "))

// Шум комнаты: полосы с малым запасом над шумом не трогаем
const noisy = M.bandLevelsDb(silence(0), binHz) // шум ≈ уровень сигнала
const rs = M.autoEq(lvBad, noisy.map((v, i) => (i === 0 ? v + 100 : v - 100)), 'flat', 1)
check('Ненадёжные полосы (SNR < 10 дБ) не корректируются', rs.reliable[0] === false && rs.gains[0] === 0 && rs.measured[0] === null)
const dead = M.autoEq(lvBad, lvBad, 'flat', 1)
check('Если все полосы тонут в шуме — гейны нулевые, без NaN', dead.gains.every(g => g === 0) && Number.isFinite(dead.rmsAfter))

// Сила коррекции и целевые кривые
const half = M.autoEq(lvBad, floorLow, 'flat', 0.5)
check('Сила 50% даёт примерно половину коррекции', Math.abs(half.gains[0]) < Math.abs(res.gains[0]) * 0.75 && Math.abs(half.gains[0]) > Math.abs(res.gains[0]) * 0.25)
check('Сила 0 — нулевые гейны; NaN трактуется как 0', M.autoEq(lvBad, floorLow, 'flat', 0).gains.every(g => g === 0) && M.autoEq(lvBad, floorLow, 'flat', NaN).gains.every(g => g === 0))
const tilted = M.autoEq(lvFlat, floorLow, 'warm', 1)
check('Цель «Тёплая»: на ровной комнате верх срезается, низ поднимается', tilted.gains[12] < -1 && tilted.gains[0] > 0.5, `${tilted.gains[0]} / ${tilted.gains[12]}`)
check('Опорная область 400 Гц…4 кГц остаётся примерно на месте', Math.abs(tilted.gains[EQ_BANDS.indexOf(1250)]) <= 1)

// Пустая полоса и мусор во входных данных
const e = M.bandLevelsDb(new Float64Array(4), binHz)
check('Пустой спектр → −Infinity, расчёт не падает', e.every(v => v === -Infinity) && M.autoEq(e, e, 'flat', 1).gains.every(g => g === 0))

// Розовый шум: детерминирован, в пределах ±1, наклон ≈ −3 дБ/окт
const a = pinkNoise(48000), b = pinkNoise(48000)
check('Розовый шум детерминирован и нормирован по пику', a.every((v, i) => v === b[i]) && Math.max(...a.map(Math.abs)) === 1)
check('Целевые кривые: id проверяется', M.isTargetId('room') && !M.isTargetId('x') && M.TARGETS.length === 3)

console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены')
process.exit(failed ? 1 : 0)
