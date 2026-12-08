// Проверка BBE-подобного блока без браузера. Запуск: npm run check:enhancer (Node ≥ 22.6)
const M = await import('../src/audio/enhancerMath.ts')
let failed = 0
const check = (name, ok, info) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info ?? ''}`); if (!ok) failed++ }

const z = M.enhancerGains(0, 0)
check('Enhancer: нули дают прозрачную цепочку', z.lowDelay === 0 && z.lowGain === 1 && z.hfSend === 0)
const mx = M.enhancerGains(1, 1)
check('Enhancer: максимум в пределах', mx.lowDelay === M.MAX_LOW_DELAY_S && Math.abs(20 * Math.log10(mx.lowGain) - M.MAX_CONTOUR_DB) < 1e-9 && mx.hfSend === M.MAX_HF_SEND)
const bad = M.enhancerGains(NaN, 9), neg = M.enhancerGains(-3, -1)
check('Enhancer: NaN и значения вне диапазона ограничиваются', bad.lowDelay === 0 && bad.hfSend === 0 && bad.lowGain === mx.lowGain && neg.lowDelay === 0 && neg.lowGain === 1)

// Сумма полос с задержкой низа: провал на частоте раздела (LR4 даёт полосы в фазе, задержка d — поворот 2π·f·d)
const dipDb = d => 20 * Math.log10(Math.abs(Math.cos(Math.PI * M.LOW_XOVER_HZ * d)))
check('Enhancer: провал на 200 Гц при максимуме < 0,5 дБ', Math.abs(dipDb(M.MAX_LOW_DELAY_S)) < 0.5, `${dipDb(M.MAX_LOW_DELAY_S).toFixed(2)} дБ`)

console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены')
process.exit(failed ? 1 : 0)
