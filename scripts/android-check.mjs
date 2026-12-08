// Автопроверка Android-части без устройства: согласованность TS-моста и Java-плагина, манифест, настройки источников.
// Запуск: npm run check:android
import { readFileSync, existsSync } from 'node:fs'
import { register } from 'node:module'
register('./ts-resolve.mjs', import.meta.url)
let failed = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${ok ? '' : extra}`); if (!ok) failed++ }
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

const java = read('android/app/src/main/java/com/auradsp/player/AuraMediaPlugin.java')
const ts = read('src/native/auraMedia.ts')
const manifest = read('android/app/src/main/AndroidManifest.xml')
const main = read('android/app/src/main/java/com/auradsp/player/MainActivity.java')

const javaMethods = [...java.matchAll(/@PluginMethod\s+public void (\w+)\(/g)].map(m => m[1])
const iface = ts.slice(ts.indexOf('export interface AuraMediaPlugin'), ts.indexOf('export const isNative'))
const tsMethods = [...iface.matchAll(/^\s{2}(\w+)\(/gm)].map(m => m[1]).filter(n => n !== 'addListener')
check('Мост: каждый метод TS есть в Java-плагине', tsMethods.every(m => javaMethods.includes(m)), tsMethods.filter(m => !javaMethods.includes(m)).join(', '))
check('Мост: каждый метод Java описан в TS', javaMethods.every(m => tsMethods.includes(m)), javaMethods.filter(m => !tsMethods.includes(m)).join(', '))
check('MainActivity регистрирует плагин', /registerPlugin\(AuraMediaPlugin\.class\)/.test(main))
for (const p of ['READ_MEDIA_AUDIO', 'READ_EXTERNAL_STORAGE', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'POST_NOTIFICATIONS', 'WAKE_LOCK', 'RECORD_AUDIO'])
  check(`Манифест: разрешение ${p}`, manifest.includes(`android.permission.${p}"`))
check('Манифест: служба воспроизведения типа mediaPlayback', /PlaybackService[\s\S]*?foregroundServiceType="mediaPlayback"/.test(manifest))
check('Манифест: читать внешнее хранилище только до Android 12L', /READ_EXTERNAL_STORAGE"\s+android:maxSdkVersion="32"/.test(manifest))
check('Уведомление: значок существует', existsSync(new URL('../android/app/src/main/res/drawable/ic_stat_aura.xml', import.meta.url)))
const events = [...java.matchAll(/notifyListeners\("(\w+)"/g)].map(m => m[1])
check('События плагина описаны в TS', events.every(e => ts.includes(`'${e}'`)), events.join(','))

// настройки источников
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null }, setItem(k, v) { this._d[k] = v }, removeItem(k) { delete this._d[k] } }
globalThis.window = { addEventListener() {} }; globalThis.document = { addEventListener() {} }
const S = await import('../src/utils/storage.ts')
let st = S.loadSettings()
check('Источники: по умолчанию включена музыка телефона, порог 30 с, папок нет', st.deviceLibrary === true && st.minSeconds === 30 && st.folders.length === 0 && st.hidden.length === 0)
localStorage.setItem('aura-settings', JSON.stringify({
  deviceLibrary: false, minSeconds: 15,
  folders: [{ treeUri: 'content://com.android.externalstorage.documents/tree/primary%3AMusic', name: 'Music' }, { treeUri: 'https://evil' }, { treeUri: 'content://com.android.externalstorage.documents/tree/primary%3AMusic', name: 'dup' }, 5],
  hidden: ['m1', 3, '', 'f9']
}))
st = S.loadSettings()
check('Источники: сохранённые настройки читаются', st.deviceLibrary === false && st.minSeconds === 15)
check('Источники: чужие адреса и повторы папок отбрасываются', st.folders.length === 1 && st.folders[0].name === 'Music')
check('Источники: скрытые треки очищаются от мусора', st.hidden.join(',') === 'm1,f9')
localStorage.setItem('aura-settings', JSON.stringify({ minSeconds: 99999 }))
check('Источники: порог вне диапазона заменяется значением по умолчанию', S.loadSettings().minSeconds === 30)

console.log(failed === 0 ? '\nвсе проверки Android-части пройдены' : `\nпровалено: ${failed}`)
process.exit(failed === 0 ? 0 : 1)
