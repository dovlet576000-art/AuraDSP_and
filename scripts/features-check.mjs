// Автопроверка новых модулей без браузера: библиотека (IndexedDB на модели), свои пресеты, выравнивание громкости, 3D-карусель.
// Запуск: npm run check:features (Node >= 22.6)
import { register } from 'node:module'
register('./ts-resolve.mjs', import.meta.url)
let failed = 0
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++ }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps

// ---------------- 3D-карусель ----------------
const C = await import('../src/utils/carouselMath.ts')
check('Карусель: нормализация угла в (−180, 180]', [0, 190, -190, 540, -540, 360].every(a => { const r = C.normalizeAngle(a); return r >= -180 && r < 180 }))
check('Карусель: у кольца в 0° спереди карточка 0', C.frontIndex(0, 8) === 0)
check('Карусель: после поворота на −45° спереди карточка 1', C.frontIndex(-45, 8) === 1 && C.frontIndex(-90, 8) === 2)
check('Карусель: индекс по кругу (−45° → 1, +45° → 7)', C.frontIndex(45, 8) === 7 && C.frontIndex(-360, 8) === 0)
check('Карусель: примагничивание к ближайшей карточке', near(C.snapTarget(-50, 8), -45) && near(C.snapTarget(-20, 8), 0) && near(C.snapTarget(-23, 8), -45))
check('Карусель: инерция сдвигает цель', near(C.snapTarget(-30, 8, -30), -45 * 1) || near(C.snapTarget(-30, 8, -30), -90))
check('Карусель: кратчайший путь к карточке (0 → 7 это −45°, а не +315°)', near(C.targetFor(0, 7, 8), 45))
check('Карусель: кратчайший путь через границу 360°', near(C.targetFor(-340, 1, 8) - -340, normalizeFix(-45 - -340)))
function normalizeFix(a) { return C.normalizeAngle(a) }
const r8 = C.radiusFor(8, 124, 20)
check('Карусель: радиус не даёт перекрытия соседей', r8 > 150 && near(2 * r8 * Math.tan(Math.PI / 8), 144, 1e-6), r8.toFixed(1))
check('Карусель: прозрачность убывает от переднего положения', C.cardOpacity(0) === 1 && C.cardOpacity(45) < 1 && C.cardOpacity(180) === 0.12)

// ---------------- Свои пресеты ----------------
const U = await import('../src/utils/userPresets.ts')
const P = await import('../src/audio/params.ts')
check('Пресеты: имя очищается и обрезается', U.cleanName('  Мой   зал  ') === 'Мой зал' && U.cleanName('   ') === null && U.cleanName(5) === null && U.cleanName('x'.repeat(100)).length === U.MAX_NAME_LENGTH)
check('Пресеты: уникальные имена', U.uniqueName('Зал', ['зал']) === 'Зал (2)' && U.uniqueName('Зал', ['Зал', 'Зал (2)']) === 'Зал (3)' && U.uniqueName('Новый', ['Зал']) === 'Новый')
const bad = U.sanitizePreset({ name: 'Тест', params: { decay: 999, preDelay: -5, amount: 'x' }, eq: [50, -50, 'a'] })
check('Пресеты: значения ограничиваются допустимыми', bad && bad.params.decay === 12 && bad.params.preDelay === 0 && bad.params.amount === 40 && bad.eq[0] === 12 && bad.eq[1] === -12 && bad.eq[2] === 0 && bad.eq.length === 13)
check('Пресеты: мусор отвергается', U.sanitizePreset(null) === null && U.sanitizePreset({ name: '' }) === null && U.sanitizePreset('x') === null)
const defaults = Object.fromEntries(P.PARAM_SPECS.map(s => [s.key, s.def]))
const made = U.createPreset('Мой зал', defaults, P.EQ_BANDS.map(() => 3))
const text = U.serialize([made, U.createPreset('Бас', defaults, P.EQ_BANDS.map((_, i) => (i < 3 ? 6 : 0)))])
const imp = U.parseImport(text, ['Мой зал', 'Cathedral'])
check('Импорт: файл читается, занятые имена получают суффикс', imp && imp.presets.length === 2 && imp.presets[0].name === 'Мой зал (2)' && imp.presets[1].name === 'Бас', imp && imp.presets.map(p => p.name).join(' | '))
check('Импорт: значения сохраняются', imp.presets[1].eq[0] === 6 && imp.presets[1].eq[5] === 0 && imp.presets[0].params.decay === defaults.decay)
check('Импорт: чужой/битый файл отвергается', U.parseImport('не json', []) === null && U.parseImport('{"a":1}', []) === null && U.parseImport('{"format":"other","presets":[]}', []) === null)
check('Импорт: плохие записи пропускаются', (() => { const r = U.parseImport(JSON.stringify({ format: 'aura-dsp-presets', version: 1, presets: [{ name: '' }, 5, { name: 'Ок' }] }), []); return r.presets.length === 1 && r.skipped === 2 })())
check('Список: дубликаты и лимит', (() => { const many = Array.from({ length: 50 }, (_, i) => ({ name: 'p' + i })); return U.sanitizeList(many).length === U.MAX_USER_PRESETS && U.sanitizeList([{ name: 'A' }, { name: 'a' }]).length === 1 })())

// ---------------- Выравнивание громкости ----------------
const L = await import('../src/audio/loudness.ts')
const feed = (t, raw, proc, sec = 6, dt = 0.25) => { for (let i = 0; i < sec / dt; i++) t.push(raw, proc, dt) }
let t = new L.LoudnessTracker()
check('Громкость: пока данных мало — компенсация 0', (() => { t.push(0.01, 0.04, 0.25); return t.compensationDb() === 0 })())
feed(t, 0.01, 0.04)
check('Громкость: обработанный громче в 4 раза по мощности → −6 дБ', near(t.compensationDb(), -6.0206, 0.01), t.compensationDb().toFixed(3))
t = new L.LoudnessTracker(); feed(t, 0.04, 0.01)
check('Громкость: обработанный тише → подтяжка до +3 дБ (предел)', near(t.compensationDb(), 3, 1e-9), t.compensationDb().toFixed(2))
t = new L.LoudnessTracker(); feed(t, 0.0005, 0.5)
check('Громкость: предел снижения −12 дБ', near(t.compensationDb(), -12, 1e-9))
t = new L.LoudnessTracker(); feed(t, 0.01, 0.01)
check('Громкость: равные уровни → 0 дБ', near(t.compensationDb(), 0, 1e-9))
t = new L.LoudnessTracker(); feed(t, 1e-9, 1e-9, 10)
check('Громкость: тишина игнорируется', t.compensationDb() === 0 && !t.ready)
t = new L.LoudnessTracker(); feed(t, 0.01, 0.04, 6); const before = t.compensationDb(); feed(t, 0, 0, 5)
check('Громкость: на паузе значение удерживается', near(t.compensationDb(), before, 1e-9))
t = new L.LoudnessTracker(); feed(t, 0.01, 0.04, 8); feed(t, 0.01, 0.01, 12)
check('Громкость: плавно подстраивается при смене материала', Math.abs(t.compensationDb()) < 0.3, t.compensationDb().toFixed(2))

// ---------------- Библиотека (IndexedDB на модели) ----------------
function fakeIDB() {
  const stores = new Map()
  const reqOf = fn => { const r = { onsuccess: null, onerror: null, result: undefined, error: null }; setTimeout(() => { try { r.result = fn(); r.onsuccess?.() } catch (e) { r.error = e; r.onerror?.() } }, 0); return r }
  const db = {
    objectStoreNames: { contains: n => stores.has(n) },
    createObjectStore(n) { stores.set(n, new Map()) },
    transaction(name) {
      const tx = { oncomplete: null, onerror: null, onabort: null, error: null }
      const store = stores.get(name)
      tx.objectStore = () => ({
        put: v => { store.set(v.id, v); return reqOf(() => v.id) },
        delete: k => { store.delete(k); return reqOf(() => undefined) },
        clear: () => { store.clear(); return reqOf(() => undefined) },
        getAll: () => reqOf(() => [...store.values()])
      })
      setTimeout(() => tx.oncomplete?.(), 4)
      return tx
    }
  }
  return { opens: 0, open() { this.opens++; const r = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, result: db }; setTimeout(() => { if (!stores.has('library')) r.onupgradeneeded?.(); r.onsuccess?.() }, 0); return r } }
}
const { LibraryDb } = await import('../src/utils/libraryDb.ts')
const idb = fakeIDB(); const lib = new LibraryDb(idb)
const rec = (id, source = 'device') => ({ id, uri: 'content://media/external/audio/media/' + id, key: id + '|1|1', title: id, artist: 'A', album: '', duration: 10, size: 1, addedAt: 1, source })
check('Библиотека: доступна при наличии IndexedDB', lib.available === true)
await lib.replaceAll([rec('c'), rec('a'), rec('b', 'folder')])
let all = await lib.all()
check('Библиотека: кэш хранит только описания (без файлов)', all.length === 3 && all.every(r => !('file' in r) && typeof r.uri === 'string'))
await lib.replaceAll([rec('a'), rec('d')])
all = await lib.all()
check('Библиотека: replaceAll заменяет состав целиком', all.map(r => r.id).sort().join('') === 'ad')
await lib.clear()
check('Библиотека: очистка', (await lib.all()).length === 0)
check('Библиотека: база открывается один раз', idb.opens === 1, String(idb.opens))
const none = new LibraryDb(undefined)
check('Библиотека: без IndexedDB сообщает об этом и не падает', none.available === false && await none.all().then(() => false, e => /недоступна/.test(e.message)))

// ---------------- Этап 5: кроссфейд, таймер сна, WAV ----------------
const X = await import('../src/utils/crossfade.ts')
check('Кроссфейд: кривые равной мощности (sin² + cos² = 1)', X.FADE_IN_CURVE.every((v, i) => near(v * v + X.FADE_OUT_CURVE[i] ** 2, 1, 1e-5)))
check('Кроссфейд: кривые идут от 0 к 1 и от 1 к 0', near(X.FADE_IN_CURVE[0], 0) && near(X.FADE_IN_CURVE.at(-1), 1) && near(X.FADE_OUT_CURVE[0], 1) && near(X.FADE_OUT_CURVE.at(-1), 0, 1e-5))
check('Кроссфейд: выключен — переход не начинается', X.crossfadeTrigger(170, 180, 1, 0) === 0)
check('Кроссфейд: рано — не начинается', X.crossfadeTrigger(100, 180, 1, 6) === 0)
check('Кроссфейд: за 6 с до конца начинается переход на 6 с', near(X.crossfadeTrigger(174, 180, 1, 6), 6, 0.06))
check('Кроссфейд: скорость 2× — остаток считается в реальном времени', near(X.crossfadeTrigger(168, 180, 2, 6), 6, 0.06) && X.crossfadeTrigger(160, 180, 2, 6) === 0)
check('Кроссфейд: у короткого трека не длиннее трети', near(X.crossfadeTrigger(7, 9, 1, 12), 2, 0.06) || X.crossfadeTrigger(7, 9, 1, 12) <= 3)
check('Кроссфейд: после конца трека не срабатывает', X.crossfadeTrigger(180, 180, 1, 6) === 0)

const S = await import('../src/utils/sleep.ts')
const t0 = 1_000_000
const timer = { mode: 'time', endsAt: t0 + 30 * 60000 }
check('Сон: за 30 мин до конца затухания нет', !S.sleepStep(timer, t0, 0).inFade && S.sleepStep(timer, t0, 0).remaining === 1800)
check('Сон: последние 20 с — затухание', S.sleepStep(timer, t0 + 30 * 60000 - 15000, 0).inFade && !S.sleepStep(timer, t0 + 30 * 60000 - 15000, 0).done)
check('Сон: время вышло — остановка', S.sleepStep(timer, t0 + 30 * 60000 + 1, 0).done)
check('Сон «до конца трека»: затухание в последние 8 с, остановку делает сам конец трека', S.sleepStep({ mode: 'track', endsAt: 0 }, t0, 7).inFade && !S.sleepStep({ mode: 'track', endsAt: 0 }, t0, 60).inFade && !S.sleepStep({ mode: 'track', endsAt: 0 }, t0, 0).done)
check('Сон: выключен — ничего не делает', (() => { const r = S.sleepStep(S.SLEEP_OFF, t0, 0); return !r.inFade && !r.done })())

const W = await import('../src/audio/wav.ts')
const tone = Float32Array.from({ length: 480 }, (_, i) => Math.sin(i / 10) * 0.5)
const wav = W.encodeWavBytes([tone, tone.map(x => -x)], 48000, 16)
const dv = new DataView(wav.buffer)
const tag4 = o => String.fromCharCode(wav[o], wav[o + 1], wav[o + 2], wav[o + 3])
check('WAV: заголовок RIFF/WAVE/fmt/data', tag4(0) === 'RIFF' && tag4(8) === 'WAVE' && tag4(12) === 'fmt ' && tag4(36) === 'data')
check('WAV: 2 канала, 48 кГц, 16 бит', dv.getUint16(22, true) === 2 && dv.getUint32(24, true) === 48000 && dv.getUint16(34, true) === 16 && dv.getUint32(28, true) === 48000 * 4)
check('WAV: размер данных и файла сходятся', dv.getUint32(40, true) === 480 * 4 && wav.length === 44 + 480 * 4 && dv.getUint32(4, true) === wav.length - 8)
check('WAV: каналы чередуются, правый — инвертированный левый', (() => { let ok = true; for (const i of [20, 100, 300]) { const l = dv.getInt16(44 + i * 4, true), r = dv.getInt16(46 + i * 4, true); if (Math.abs(l + r) > 4 || Math.abs(l - tone[i] * 32767) > 3) ok = false } return ok })())
const loud = W.encodeWavBytes([Float32Array.of(3, -3, 0.5)], 44100, 16)
const dl = new DataView(loud.buffer)
check('WAV: перегруз обрезается без переполнения (дизеринг ±1 LSB)', dl.getInt16(44, true) >= 32766 && dl.getInt16(46, true) <= -32766)
const w24 = W.encodeWavBytes([Float32Array.of(1, -1, 0)], 44100, 24)
check('WAV: 24 бита — 3 байта на отсчёт', w24.length === 44 + 9 && new DataView(w24.buffer).getUint16(34, true) === 24 && w24[44] === 0xff && w24[45] === 0xff && w24[46] === 0x7f)
const st = await import('../src/utils/storage.ts').catch(() => null)
if (st) check('Настройки: кроссфейд по умолчанию 0, мусор отбрасывается', st.loadSettings().crossfade === 0)

// ---------------- Имя в приветствии ----------------
const G = await import('../src/utils/greeting.ts')
check('Приветствие: время суток без имени', G.greetingFor(3) === 'Доброй ночи' && G.greetingFor(8) === 'Доброе утро' && G.greetingFor(14) === 'Добрый день' && G.greetingFor(20) === 'Добрый вечер')
check('Приветствие: имя после запятой', G.greetingFor(8, 'Анна') === 'Доброе утро, Анна' && G.greetingFor(21, 'Олег') === 'Добрый вечер, Олег')
check('Приветствие: пустое имя и пробелы — без запятой', G.greetingFor(8, '') === 'Доброе утро' && G.greetingFor(8, '   ') === 'Доброе утро' && G.greetingFor(8, undefined) === 'Доброе утро')
check('Имя: пробелы схлопываются, длина ограничена, мусор → пусто', G.cleanUserName('  Анна   Мария ') === 'Анна Мария' && G.cleanUserName('я'.repeat(80)).length === G.MAX_USER_NAME && G.cleanUserName(42) === '' && G.cleanUserName(null) === '')
if (st) {
  const store = {}
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v }, removeItem: k => { delete store[k] } }
  check('Настройки: имя по умолчанию пустое', st.loadSettings().userName === '')
  store['aura-settings'] = JSON.stringify({ userName: '  Анна  ' })
  check('Настройки: сохранённое имя читается и очищается', st.loadSettings().userName === 'Анна')
  store['aura-settings'] = JSON.stringify({ userName: { x: 1 } })
  check('Настройки: битое имя отбрасывается', st.loadSettings().userName === '')
}

// ---------------- Свёртка: залы-модели, подготовка IR, манифест, лицензии ----------------
const SY = await import('../src/audio/irSynth.ts')
const PR = await import('../src/audio/irPrep.ts')
const MF = await import('../src/audio/irManifest.ts')
const VM = await import('../src/audio/virtMath.ts')
const SR = 48000
for (const h of SY.SYNTH_HALLS) {
  const ir = SY.synthIr(h, SR)
  const est = SY.estimateRt60(ir[0], SR)
  check(`Зал-модель «${h.name}»: RT60 ${est.toFixed(2)} с при заданных ${h.rt60} с (±12%)`, Math.abs(est / h.rt60 - 1) < 0.12)
  check(`Зал-модель «${h.name}»: конечные значения, пик 0,9, стерео-каналы различаются`, ir.length === 2 && ir[0].length === SY.synthLength(h, SR) && ir.every(c => c.every(Number.isFinite)) && near(Math.max(...ir.map(c => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0))), 0.9, 1e-4) && ir[0].some((v, i) => v !== ir[1][i]))
}
check('Зал-модель: детерминирована', (() => { const a = SY.synthIr(SY.SYNTH_HALLS[2], SR), b = SY.synthIr(SY.SYNTH_HALLS[2], SR); return a[0].every((v, i) => v === b[0][i]) })())
check('Зал-модель: прямого звука нет (до пре-задержки тишина)', (() => { const h = SY.SYNTH_HALLS[3]; const ir = SY.synthIr(h, SR); const n = Math.round(h.preDelayMs / 1000 * SR); return ir[0].slice(0, n).every(v => v === 0) })())
check('Зал-модель: частота дискретизации 44,1 кГц тоже даёт верный RT60', Math.abs(SY.estimateRt60(SY.synthIr(SY.SYNTH_HALLS[2], 44100)[0], 44100) / 2.4 - 1) < 0.12)

const w = Float32Array.of(1, 0.5), x = Float32Array.of(9, 9), y = Float32Array.of(0.5, -0.5), z = Float32Array.of(9, 9)
const st4 = PR.toStereoIr([w, x, y, z])
check('B-format → стерео: левая/правая кардиоиды из W и Y', st4.length === 2 && near(st4[0][0], 0.5 * (Math.SQRT2 + 0.5), 1e-6) && near(st4[1][0], 0.5 * (Math.SQRT2 - 0.5), 1e-6) && near(st4[0][1], 0.5 * (Math.SQRT2 * 0.5 - 0.5), 1e-6))
check('Каналы: моно дублируется, стерео как есть, пусто → тишина', PR.toStereoIr([w]).length === 2 && PR.toStereoIr([w])[1] === w && PR.toStereoIr([w, y])[1] === y && PR.toStereoIr([]).every(c => c.length === 1))
{
  const sr = 1000, len = 5000, a = new Float32Array(len), b = new Float32Array(len)
  a[200] = 1; b[200] = 0.8 // прямой звук после 200 мс тишины
  for (let i = 210; i < len; i++) { a[i] = 0.3 * Math.exp(-(i - 210) / 800); b[i] = 0.25 * Math.exp(-(i - 210) / 800) }
  const [pa] = PR.prepareIr([a, b], sr, { maxSeconds: 2, directMuteMs: 3, fadeInMs: 2, tailFadeMs: 100 })
  check('Подготовка IR: тишина до прямого звука отрезана, прямой звук заглушён', pa.length === 2000 && pa[0] === 0 && pa[1] === 0 && pa[2] === 0)
  check('Подготовка IR: отражения после заглушённого участка сохранены', pa[300] > 0.1 && pa.slice(5, 1800).every(Number.isFinite))
  check('Подготовка IR: конец затухает в ноль, длина ограничена', Math.abs(pa[pa.length - 1]) < 1e-3)
  check('Подготовка IR: тишина и мусор не ломают обработку', PR.prepareIr([new Float32Array(100)], 1000)[0].length === 1 && PR.prepareIr([Float32Array.of(NaN, NaN, NaN)], 1000)[0].length === 1 && PR.prepareIr([], 1000).length === 0)
}

const okEntry = { id: 'falkland-royal-tennis-court', name: 'Royal Tennis Court', file: 'falkland.wav', license: 'CC-BY-4.0', author: 'Dr. D. Murphy', source: 'https://www.openair.hosted.york.ac.uk/?p=476' }
const mk = o => MF.sanitizeManifest({ halls: [{ ...okEntry, ...o }] })
check('Манифест: корректная запись принимается', mk({}).halls.length === 1 && mk({}).halls[0].kind === 'file')
for (const bad of ['CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'CC-BY-NC-SA-4.0', 'unknown', 'all rights reserved', undefined]) check(`Лицензии: «${bad}» отклоняется`, mk({ license: bad }).halls.length === 0 && mk({ license: bad }).rejected.length === 1)
check('Лицензии: CC0, CC BY 3.0 и собственные записи разрешены', ['CC0-1.0', 'CC-BY-3.0'].every(l => mk({ license: l }).halls.length === 1) && MF.sanitizeManifest({ halls: [{ ...okEntry, license: 'own', source: undefined }] }).halls.length === 1)
check('Манифест: без автора или ссылки-источника — отклонение (кроме own)', mk({ author: '' }).halls.length === 0 && mk({ source: undefined }).halls.length === 0 && mk({ source: 'http://x.org' }).halls.length === 0 && mk({ source: 'javascript:alert(1)' }).halls.length === 0)
check('Манифест: путь к файлу без вложенных папок и обхода каталогов', ['../x.wav', 'a/b.wav', '/etc/passwd', 'x.exe', 'x.wav\\y'].every(f => mk({ file: f }).halls.length === 0))
check('Манифест: повторяющиеся и зарезервированные id отклоняются', MF.sanitizeManifest({ halls: [okEntry, okEntry] }).halls.length === 1 && MF.sanitizeManifest({ halls: [{ ...okEntry, id: 'model-concert' }] }, ['model-concert']).halls.length === 0)
check('Манифест: мусор вместо манифеста → пусто', [null, 5, 'x', {}, { halls: 5 }, { halls: [null, 5] }].every(m => MF.sanitizeManifest(m).halls.length === 0))

const gOff = VM.virtGains('off', 1), g0c = VM.virtGains('crossfeed', 0), g0s = VM.virtGains('speakers', 0)
check('Виртуализация: выкл и сила 0 дают чистое стерео', gOff.bypass === 1 && gOff.hrtf === 0 && g0c.xfFeed === 0 && g0c.xfDry === 1 && g0c.bypass === 0 && g0s.bypass === 1 && g0s.hrtf === 0)
const gc = [0.25, 0.5, 1].map(a => VM.virtGains('crossfeed', a)), gs = [0.25, 0.5, 1].map(a => VM.virtGains('speakers', a))
check('Кроссфид: перекрёстный сигнал растёт, макс −6 дБ; прямой не растёт', gc[0].xfFeed < gc[1].xfFeed && gc[1].xfFeed < gc[2].xfFeed && near(gc[2].xfFeed, 0.5) && gc[2].xfDry < gc[0].xfDry && gc[2].xfDry <= 1)
check('Колонки: HRTF-ветвь растёт, прямая убывает, на 100% только HRTF', gs[0].hrtf < gs[1].hrtf && gs[0].bypass > gs[1].bypass && gs[2].bypass === 0 && gs[2].hrtf === 1)
check('Виртуализация: сила вне диапазона и NaN ограничиваются', VM.virtGains('crossfeed', 5).xfFeed === 0.5 && VM.virtGains('speakers', -1).hrtf === 0 && VM.virtGains('speakers', NaN).bypass === 1 && VM.isVirtMode('speakers') && !VM.isVirtMode('x'))

if (st) {
  localStorage.setItem('aura-settings', JSON.stringify({ spaceMode: 'conv', hallId: 'model-concert', virtMode: 'speakers', virtAmount: 35 }))
  const ls = st.loadSettings()
  check('Настройки: движок, зал и виртуализация читаются', ls.spaceMode === 'conv' && ls.hallId === 'model-concert' && ls.virtMode === 'speakers' && ls.virtAmount === 35)
  localStorage.setItem('aura-settings', JSON.stringify({ spaceMode: 'x', hallId: '../evil', virtMode: 5, virtAmount: 999 }))
  const lb = st.loadSettings()
  check('Настройки: мусор заменяется значениями по умолчанию', lb.spaceMode === 'algo' && lb.hallId === null && lb.virtMode === 'off' && lb.virtAmount === 60)
}

// Реальный манифест проекта: ничего запрещённого, все файлы на месте
{
  const fs = await import('node:fs'), path = await import('node:path'), url = await import('node:url')
  const dir = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..', 'public', 'ir')
  const mp = path.join(dir, 'manifest.json')
  if (fs.existsSync(mp)) {
    let raw = null; try { raw = JSON.parse(fs.readFileSync(mp, 'utf8')) } catch { /* ниже провал */ }
    const res = MF.sanitizeManifest(raw, SY.SYNTH_HALLS.map(h => h.id))
    check('public/ir/manifest.json: читается, отклонённых записей нет (лицензии разрешают встраивание)', raw !== null && res.rejected.length === 0, res.rejected.map(r => `${r.id}: ${r.reason}`).join('; '))
    check('public/ir: все файлы из манифеста существуют', res.halls.every(h => fs.existsSync(path.join(dir, h.file))), res.halls.filter(h => !fs.existsSync(path.join(dir, h.file))).map(h => h.file).join(', '))
  }
}

console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены'); process.exit(failed ? 1 : 0)
