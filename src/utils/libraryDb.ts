/** Кэш библиотеки: только описания треков (без самих файлов). Музыка остаётся там, где лежит на телефоне. */
export interface LibraryRecord {
  id: string
  /** content:// адрес файла */
  uri: string
  /** ключ для поиска дублей между библиотекой телефона и папками */
  key: string
  title: string
  artist: string
  album: string
  /** секунды; null — неизвестна */
  duration: number | null
  size: number
  addedAt: number
  /** откуда трек: библиотека телефона или выбранная папка */
  source: 'device' | 'folder'
  /** для source === 'folder' — папка, в которой найден */
  treeUri?: string
}

const DB_NAME = 'aura-dsp'
const STORE = 'library'
const OLD_STORE = 'tracks' // веб-версия хранила здесь сами файлы
const VERSION = 2

export class LibraryDb {
  private factory: IDBFactory | undefined
  private dbPromise: Promise<IDBDatabase> | null = null

  constructor(factory?: IDBFactory) {
    this.factory = factory ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined)
  }

  get available(): boolean { return this.factory !== undefined }

  private open(): Promise<IDBDatabase> {
    const factory = this.factory
    if (!factory) return Promise.reject(new Error('IndexedDB недоступна'))
    this.dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (db.objectStoreNames.contains(OLD_STORE)) db.deleteObjectStore(OLD_STORE)
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => { this.dbPromise = null; reject(req.error ?? new Error('Не удалось открыть базу')) }
      req.onblocked = () => { this.dbPromise = null; reject(new Error('База заблокирована')) }
    })
    return this.dbPromise
  }

  async all(): Promise<LibraryRecord[]> {
    const db = await this.open()
    return new Promise<LibraryRecord[]>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
      req.onsuccess = () => resolve(req.result as LibraryRecord[])
      req.onerror = () => reject(req.error ?? new Error('Ошибка чтения'))
    })
  }

  /** Заменяет весь кэш одной транзакцией: либо всё записалось, либо осталось как было. */
  async replaceAll(records: LibraryRecord[]): Promise<void> {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      store.clear()
      for (const r of records) store.put(r)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Ошибка записи'))
      tx.onabort = () => reject(tx.error ?? new Error('Запись прервана'))
    })
  }

  clear(): Promise<void> { return this.replaceAll([]) }
}

export const libraryDb = new LibraryDb()
