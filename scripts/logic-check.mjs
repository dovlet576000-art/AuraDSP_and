// Автопроверка логики без браузера: порядок воспроизведения, сохранение настроек, темы. Запуск: npm run check:logic
import { register } from 'node:module'
register('./ts-resolve.mjs', import.meta.url)
const { pickNext } = await import('../src/utils/playOrder.ts')
let failed = 0
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++ }

// --- порядок воспроизведения ---
const ids = ['a', 'b', 'c', 'd']
const st = o => ({ ids, current: 'a', shuffle: false, repeat: 'none', played: new Set(['a']), random: Math.random, ...o })
check('Обычный порядок: a → b', pickNext(st({}), true) === 'b')
check('Конец списка, повтор выкл: остановка', pickNext(st({ current: 'd' }), true) === null)
check('Конец списка, кнопка «Следующий»: в начало', pickNext(st({ current: 'd' }), false) === 'a')
check('Повтор всего: после d → a', pickNext(st({ current: 'd', repeat: 'all' }), true) === 'a')
check('Повтор одного: тот же трек', pickNext(st({ repeat: 'one' }), true) === 'a')
check('Повтор одного + кнопка «Следующий»: следующий', pickNext(st({ repeat: 'one' }), false) === 'b')
// shuffle: за один круг каждый трек ровно один раз, затем остановка
for (const repeat of ['none', 'all']) {
  const played = new Set(['a']); let cur = 'a'; const order = ['a']; let stopped = false
  for (let i = 0; i < 10; i++) {
    const nxt = pickNext({ ids, current: cur, shuffle: true, repeat, played, random: Math.random }, true)
    if (nxt === null) { stopped = true; break }
    if (played.size === ids.length) played.clear()
    played.add(nxt); order.push(nxt); cur = nxt
    if (order.length >= 4 && repeat === 'none') { /* круг должен закончиться */ }
  }
  const firstRound = order.slice(0, 4)
  check(`Shuffle (${repeat}): первый круг без повторов`, new Set(firstRound).size === 4, firstRound.join(''))
  check(`Shuffle (${repeat}): ${repeat === 'none' ? 'после круга остановка' : 'после круга новый круг'}`, repeat === 'none' ? stopped && order.length === 4 : !stopped && order.length === 11)
}
check('Один трек, shuffle, повтор выкл: остановка', pickNext({ ids: ['x'], current: 'x', shuffle: true, repeat: 'none', played: new Set(['x']), random: Math.random }, true) === null)
check('Пустой список', pickNext({ ids: [], current: null, shuffle: false, repeat: 'none', played: new Set(), random: Math.random }, true) === null)

// --- сохранение настроек ---
const store = new Map()
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
globalThis.window = { addEventListener() {} }; globalThis.document = { addEventListener() {} }
const S = await import('../src/utils/storage.ts')
const d0 = S.loadSettings()
check('Настройки по умолчанию', d0.volume === 80 && d0.dsp === true && d0.repeat === 'none' && d0.eq.length === 13)
S.saveSettings({ volume: 40 }); S.saveSettings({ shuffle: true }); S.saveSettings({ repeat: 'all', preset: 'Cathedral' })
await new Promise(r => setTimeout(r, 450))
const d1 = S.loadSettings()
check('Быстрые изменения не теряются', d1.volume === 40 && d1.shuffle === true && d1.repeat === 'all' && d1.preset === 'Cathedral', JSON.stringify({ v: d1.volume, s: d1.shuffle, r: d1.repeat, p: d1.preset }))
store.set('aura-settings', JSON.stringify({ volume: 500, preset: 'Нет такого', eq: [99, 'x'], params: { decay: -5 }, repeat: 'bad', dsp: 'yes' }))
const d2 = S.loadSettings()
check('Некорректные данные заменяются безопасными', d2.volume === 80 && d2.preset === null && d2.eq[0] === 0 && d2.params.decay === 2.4 && d2.repeat === 'none' && d2.dsp === true)
store.set('aura-settings', '{сломанный json')
check('Битый JSON не роняет приложение', S.loadSettings().volume === 80)

// --- темы ---
const T = await import('../src/utils/themes.ts')
check('Тем 9, у каждой уникальный id', T.THEMES.length === 9 && new Set(T.THEMES.map(t => t.id)).size === 9)
const sf = T.surfaces('forest')
const lum = v => v.split(' ').map(Number).reduce((a, b) => a + b, 0)
check('Поверхности темнее с глубиной', lum(sf['950']) < lum(sf['900']) && lum(sf['900']) < lum(sf['800']) && lum(sf['800']) < lum(sf['700']) && lum(sf['700']) < lum(sf['600']), JSON.stringify(sf))
console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены'); process.exit(failed ? 1 : 0)
