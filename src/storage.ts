import type { FoodEntry } from './types'

const DATABASE_NAME = 'macrotrack'
const DATABASE_VERSION = 1
const STORE_NAME = 'diary'
const ENTRIES_KEY = 'entries'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB não está disponível neste navegador.'))
      return
    }
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir o armazenamento local.'))
    request.onblocked = () => reject(new Error('A atualização do armazenamento local foi bloqueada.'))
  })
}

export async function loadEntries(key = ENTRIES_KEY): Promise<FoodEntry[] | null> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).get(key)
      request.onsuccess = () => {
        const current = request.result as FoodEntry[] | undefined
        if (current !== undefined || key !== 'guest') {
          resolve(current ?? null)
          return
        }
        const legacyRequest = transaction.objectStore(STORE_NAME).get(ENTRIES_KEY)
        legacyRequest.onsuccess = () => resolve((legacyRequest.result as FoodEntry[] | undefined) ?? null)
        legacyRequest.onerror = () => reject(legacyRequest.error ?? new Error('Falha ao recuperar registros antigos.'))
      }
      request.onerror = () => reject(request.error ?? new Error('Falha ao recuperar registros.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Leitura cancelada.'))
    })
  } finally {
    database.close()
  }
}

export async function saveEntries(entries: FoodEntry[], key = ENTRIES_KEY): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(entries, key)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Falha ao salvar registros.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Salvamento cancelado.'))
    })
  } finally {
    database.close()
  }
}
