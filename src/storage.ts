import { addRide, loadHistory, type Draft, type FinishedRide, type HistoryEntry } from './history.ts'
import { threeSecondAverages, type RecordedRide } from './recording.ts'
import type { Sample } from './ride.ts'

let connection: Promise<IDBDatabase> | undefined

function openDatabase() {
  // A shared connection starts overlapping writes in call order, including the final save.
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rolli.charts', 2)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('Bitte andere Rolli-Fenster schließen.'))
    }
    request.onupgradeneeded = event => {
      const db = request.result
      if (event.oldVersion === 0) db.createObjectStore('charts')
      db.createObjectStore('history')
      db.createObjectStore('drafts', { keyPath: 'recording.startedAt' })
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      db.onversionchange = db.onclose = () => {
        db.close()
        connection = undefined
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    connection = undefined
    throw error
  })
  return connection
}

function committed(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function loadLibrary() {
  const db = await openDatabase()
  const tx = db.transaction(['history', 'drafts'])
  const history: IDBRequest<HistoryEntry[] | undefined> = tx.objectStore('history').get('rides')
  const drafts: IDBRequest<Draft[]> = tx.objectStore('drafts').getAll()
  await committed(tx)
  return { history: history.result ?? loadHistory(localStorage), drafts: drafts.result }
}

export async function saveDraft(draft: Draft) {
  const db = await openDatabase()
  const tx = db.transaction(['drafts', 'charts'], 'readwrite')
  // Another tab may already have finished this ride while this one was suspended.
  const archived = tx.objectStore('charts').getKey(draft.recording.startedAt)
  archived.onsuccess = () => {
    if (archived.result === undefined) tx.objectStore('drafts').put(draft)
  }
  await committed(tx)
}

export async function discardDraft(startedAt: number) {
  const db = await openDatabase()
  const tx = db.transaction('drafts', 'readwrite')
  tx.objectStore('drafts').delete(startedAt)
  await committed(tx)
}

export async function saveHistory(finished: FinishedRide) {
  const db = await openDatabase()
  // Keep the draft recoverable if any part of the archive write fails.
  const tx = db.transaction(['charts', 'history', 'drafts'], 'readwrite')
  const charts = tx.objectStore('charts')
  const history = tx.objectStore('history')
  charts.put(finished.recording, finished.ride.startedAt)
  const keys = charts.getAllKeys()
  const current: IDBRequest<HistoryEntry[] | undefined> = history.get('rides')
  let updated: HistoryEntry[] = []
  current.onsuccess = () => {
    updated = addRide(current.result ?? loadHistory(localStorage), finished)
    history.put(updated, 'rides')
    tx.objectStore('drafts').delete(finished.ride.startedAt)
    for (const key of keys.result) {
      if (!updated.some(entry => entry.ride?.startedAt === key)) charts.delete(key)
    }
  }
  await committed(tx)
  return updated
}

export async function loadRide(startedAt: number) {
  const db = await openDatabase()
  const tx = db.transaction('charts')
  const request: IDBRequest<Sample[] | RecordedRide | undefined> = tx.objectStore('charts').get(startedAt)
  await committed(tx)
  const saved = request.result
  // Version 1 stored only smoothed chart values. They cannot reconstruct a FIT file.
  if (!saved || Array.isArray(saved)) return { chart: saved ?? [] }
  return { chart: threeSecondAverages(saved.samples), recording: saved }
}
