// Автопроверка без браузера: избранное и плейлисты, АЧХ эквалайзера.
// Запуск: npm run check:stage7 (Node >= 22.6)
import { register } from 'node:module'
register('./ts-resolve.mjs', import.meta.url)
let failed = 0
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++ }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps

// ---------------- Избранное и плейлисты ----------------
const K = await import('../src/utils/collections.ts')
check('Избранное: переключение добавляет и убирает', (() => { const a = K.toggleFavorite([], 'a'); const b = K.toggleFavorite(a, 'b'); const c = K.toggleFavorite(b, 'a'); return a.join() === 'a' && b.join() === 'a,b' && c.join() === 'b' })())
check('Избранное: исходный массив не меняется', (() => { const src = ['a']; K.toggleFavorite(src, 'b'); return src.length === 1 })())
check('Избранное: из настроек берутся только корректные уникальные id', K.sanitizeFavorites(['a', 'a', 5, '', null, 'b c', 'ok-1', { x: 1 }]).join() === 'a,ok-1' && K.sanitizeFavorites('мусор').length === 0)

let list = []
let r = K.addPlaylist(list, '  Вечер   дома ', 'p1')
check('Плейлист: имя очищается от лишних пробелов', r.error === null && r.list[0].name === 'Вечер дома' && r.list[0].trackIds.length === 0)
list = r.list
check('Плейлист: пустое имя — ошибка', K.addPlaylist(list, '   ', 'p2').error !== null && K.addPlaylist(list, 5, 'p2').error !== null)
check('Плейлист: имя занято (без учёта регистра) — ошибка', K.addPlaylist(list, 'ВЕЧЕР ДОМА', 'p2').error !== null)
check('Плейлист: имя обрезается до лимита', K.cleanPlaylistName('x'.repeat(100)).length === K.MAX_PLAYLIST_NAME)
check('Плейлисты: лимит количества', (() => { let l = []; for (let i = 0; i < K.MAX_PLAYLISTS; i++) l = K.addPlaylist(l, 'p' + i, 'id' + i).list; return l.length === K.MAX_PLAYLISTS && K.addPlaylist(l, 'ещё', 'idx').error !== null })())
list = K.addToPlaylist(list, 'p1', 'a'); list = K.addToPlaylist(list, 'p1', 'b'); list = K.addToPlaylist(list, 'p1', 'c')
check('Плейлист: треки добавляются в конец, повторы игнорируются', K.addToPlaylist(list, 'p1', 'a')[0].trackIds.join() === 'a,b,c')
check('Плейлист: лимит длины', (() => { let l = K.addPlaylist([], 'Большой', 'p').list; for (let i = 0; i < K.MAX_PLAYLIST_TRACKS + 20; i++) l = K.addToPlaylist(l, 'p', 't' + i); return l[0].trackIds.length === K.MAX_PLAYLIST_TRACKS })())
check('Порядок: вниз', K.moveInPlaylist(list, 'p1', 'a', 1)[0].trackIds.join() === 'b,a,c')
check('Порядок: вверх', K.moveInPlaylist(list, 'p1', 'c', -1)[0].trackIds.join() === 'a,c,b')
check('Порядок: за границы не выходит', K.moveInPlaylist(list, 'p1', 'a', -1)[0].trackIds.join() === 'a,b,c' && K.moveInPlaylist(list, 'p1', 'c', 1)[0].trackIds.join() === 'a,b,c')
check('Порядок: записи, которых нет в библиотеке, перешагиваются', K.moveInPlaylist(list, 'p1', 'a', 1, id => id !== 'b')[0].trackIds.join() === 'c,b,a')
check('Удаление из плейлиста', K.removeFromPlaylist(list, 'p1', 'b')[0].trackIds.join() === 'a,c')
check('Переименование: занятое имя — ошибка, своё имя можно', (() => { const two = K.addPlaylist(list, 'Утро', 'p2').list; return K.renamePlaylist(two, 'p2', 'вечер дома').error !== null && K.renamePlaylist(two, 'p1', 'ВЕЧЕР ДОМА').error === null && K.renamePlaylist(two, 'p2', 'Новое').list[1].name === 'Новое' })())
check('Удаление плейлиста', K.deletePlaylist(list, 'p1').length === 0)
check('Удаление трека из библиотеки чистит избранное и плейлисты', (() => { const f = K.forgetTrack(['a', 'x'], list, 'a'); return f.favorites.join() === 'x' && f.playlists[0].trackIds.join() === 'b,c' })())
const bad = K.sanitizePlaylists([{ id: 'p1', name: 'Один', trackIds: ['a', 'a', 7, 'b'] }, { id: 'p1', name: 'Другой', trackIds: [] }, { id: 'p2', name: 'один', trackIds: [] }, { id: '', name: 'Пустой id' }, { id: 'p3', name: '   ' }, 5, null, { id: 'p4', name: 'Ок', trackIds: 'не массив' }])
check('Плейлисты из настроек: мусор, повторы id и имён отбрасываются', bad.length === 2 && bad[0].trackIds.join() === 'a,b' && bad[1].id === 'p4' && bad[1].trackIds.length === 0, JSON.stringify(bad))
check('Плейлисты из настроек: не массив → пусто', K.sanitizePlaylists({}).length === 0 && K.sanitizePlaylists(null).length === 0)
const tr = ['a', 'b', 'c'].map(id => ({ id, status: 'ready' }))
check('Очередь плейлиста: порядок плейлиста, несуществующие пропускаются', K.resolveQueue(['c', 'zzz', 'a'], tr).map(t => t.id).join() === 'c,a')
check('Порядок воспроизведения: без очереди — вся библиотека', K.orderForPlayback(['a', 'b', 'c'], null).join() === 'a,b,c')
check('Порядок воспроизведения: очередь в своём порядке, только готовые треки', K.orderForPlayback(['a', 'c'], ['c', 'b', 'a']).join() === 'c,a')
const { pickNext } = await import('../src/utils/playOrder.ts')
const qOrder = K.orderForPlayback(['a', 'b', 'c', 'd'], ['c', 'a'])
check('Очередь: «следующий» идёт по очереди, а не по библиотеке', pickNext({ ids: qOrder, current: 'c', shuffle: false, repeat: 'none', played: new Set(['c']), random: Math.random }, true) === 'a')
check('Очередь: после последнего — стоп (повтор выкл) или круг (повтор все)', pickNext({ ids: qOrder, current: 'a', shuffle: false, repeat: 'none', played: new Set(), random: Math.random }, true) === null && pickNext({ ids: qOrder, current: 'a', shuffle: false, repeat: 'all', played: new Set(), random: Math.random }, true) === 'c')

// сохранение в настройках
const store = new Map()
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
globalThis.window = { addEventListener() {} }; globalThis.document = { addEventListener() {} }
const S = await import('../src/utils/storage.ts')
check('Настройки: по умолчанию избранного и плейлистов нет', S.loadSettings().favorites.length === 0 && S.loadSettings().playlists.length === 0)
store.set('aura-settings', JSON.stringify({ favorites: ['a', 'b', 3], playlists: [{ id: 'p1', name: 'Тест', trackIds: ['a'] }, 'мусор'] }))
const ls = S.loadSettings()
check('Настройки: избранное и плейлисты читаются и проверяются', ls.favorites.join() === 'a,b' && ls.playlists.length === 1 && ls.playlists[0].trackIds.join() === 'a')
store.set('aura-settings', '{"favorites":"x","playlists":{"a":1}}')
check('Настройки: битые поля заменяются пустыми', S.loadSettings().favorites.length === 0 && S.loadSettings().playlists.length === 0)

// ---------------- АЧХ эквалайзера ----------------
const E = await import('../src/audio/eqResponse.ts')
const P = await import('../src/audio/params.ts')
// простой бикварный фильтр (форма direct form II transposed) — модель того, что делает Web Audio
class Biquad {
  constructor(c) { this.c = c; this.z1 = 0; this.z2 = 0 }
  process(x) { const { b, a } = this.c; const y = b[0] * x + this.z1; this.z1 = b[1] * x - a[1] * y + this.z2; this.z2 = b[2] * x - a[2] * y; return y }
}
const flat = P.EQ_BANDS.map(() => 0)
const probe = [20, 100, 1000, 8000, 20000]
check('АЧХ: все полосы 0 дБ — прямая линия', Array.from(E.eqResponseDb(flat, probe)).every(v => Math.abs(v) < 1e-4))
const one = P.EQ_BANDS.map((_, i) => (P.EQ_BANDS[i] === 1250 ? 6 : 0))
const at = E.eqResponseDb(one, [1250, 20, 20000, 625])
check('АЧХ: на центре полосы усиление равно значению ползунка', near(at[0], 6, 0.02), at[0].toFixed(3))
check('АЧХ: далеко от полосы кривая возвращается к 0 дБ', Math.abs(at[1]) < 0.2 && Math.abs(at[2]) < 0.2, `${at[1].toFixed(3)} / ${at[2].toFixed(3)}`)
check('АЧХ: на октаву ниже центра усиление между 0 и максимумом', at[3] > 0.3 && at[3] < 5, at[3].toFixed(2))
check('АЧХ: срез зеркален усилению', near(E.eqResponseDb(P.EQ_BANDS.map(f => (f === 1250 ? -6 : 0)), [1250])[0], -6, 0.02))
const mix = P.EQ_BANDS.map((_, i) => [3, -4, 5, 0, 2, -6, 7, 1, -2, 4, 0, -3, 6][i])
const fsx = 48000
function toneGainDb(f) { // гоним синус через тот же каскад по отсчётам и сравниваем с формулой
  const chain = P.EQ_BANDS.map((bf, i) => { const c = E.peakingCoeffs(bf, mix[i], E.EQ_Q, fsx); return new Biquad({ b: [c.b0, c.b1, c.b2], a: [1, c.a1, c.a2] }) })
  let e = 0, n = 0
  for (let i = 0; i < fsx * 2; i++) { let y = Math.sin((2 * Math.PI * f * i) / fsx); for (const b of chain) y = b.process(y); if (i > fsx) { e += y * y; n++ } }
  return 10 * Math.log10((e / n) / 0.5)
}
const freqsT = [90, 300, 1250, 2500, 6000, 11000]
const formula = E.eqResponseDb(mix, freqsT, fsx)
check('АЧХ: формула совпадает с прогоном синуса через фильтры (до 0.05 дБ)', freqsT.every((f, i) => Math.abs(toneGainDb(f) - formula[i]) < 0.05), freqsT.map((f, i) => (toneGainDb(f) - formula[i]).toFixed(3)).join(' '))
check('АЧХ: ряд частот логарифмический, концы — 20 Гц и 20 кГц', (() => { const g = E.logFreqs(5); return near(g[0], 20) && near(g[4], 20000, 1e-6) && near(g[2], Math.sqrt(20 * 20000), 1e-6) })())

const D = await import('../src/components/visualizer/drawers.ts')
check('График АЧХ: масштаб ±12 дБ, при сложении полос шире шагами по 6 дБ', D.respRange([3, -5]) === 12 && D.respRange([13]) === 18 && D.respRange([-25]) === 30 && D.respRange([200]) === 36)
check('График АЧХ: координата ↔ дБ обратимы', [-12, -3.5, 0, 6, 12].every(db => near(D.respYToDb(D.respGainY(db, 12, 200), 12, 200), db, 1e-9)))
check('График АЧХ: 0 дБ посередине, плюс выше, минус ниже', near(D.respGainY(0, 12, 200), (D.RESP.padT + 200 - D.RESP.padB) / 2, 1e-9) && D.respGainY(6, 12, 200) < D.respGainY(0, 12, 200) && D.respGainY(-6, 12, 200) > D.respGainY(0, 12, 200))
check('График АЧХ: частоты слева направо по логарифму', D.respBandX(100, 600) < D.respBandX(1000, 600) && near(D.respBandX(20, 600), D.RESP.padL, 1e-9) && near(D.respBandX(20000, 600), 600 - D.RESP.padR, 1e-9))

console.log(failed === 0 ? '\nвсе проверки этапа 7 пройдены' : `\nпровалено: ${failed}`)
process.exit(failed === 0 ? 0 : 1)
