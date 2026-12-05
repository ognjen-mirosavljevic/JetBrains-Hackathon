export interface LeaderboardEntry {
  id: number
  nickname: string
  elapsedTime: number
  score: number
  createdAt: number
}

export type NewLeaderboardEntry = Omit<LeaderboardEntry, 'id'>

const DATABASE_NAME = 'debug-the-sky'
const DATABASE_VERSION = 1
const STORE_NAME = 'leaderboard'
const MAX_NICKNAME_LENGTH = 20

export function normalizeNickname(value: string): string {
  return Array.from(value.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim())
    .slice(0, MAX_NICKNAME_LENGTH)
    .join('')
}

export function getTopLeaderboardEntries(entries: readonly LeaderboardEntry[], limit = 10): LeaderboardEntry[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 10
  return [...entries]
    .sort((left, right) => right.score - left.score || left.elapsedTime - right.elapsedTime || left.createdAt - right.createdAt)
    .slice(0, safeLimit)
}

export function formatElapsedTime(elapsedTime: number): string {
  const centiseconds = Math.max(0, Math.floor((Number.isFinite(elapsedTime) ? elapsedTime : 0) * 100))
  const totalSeconds = Math.floor(centiseconds / 100)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const fraction = centiseconds % 100
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(fraction).padStart(2, '0')}`
}

export class LeaderboardStore {
  async getTopEntries(limit = 10): Promise<LeaderboardEntry[]> {
    const database = await this.openDatabase()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).getAll() as IDBRequest<LeaderboardEntry[]>
      let entries: LeaderboardEntry[] = []

      request.onsuccess = () => {
        entries = getTopLeaderboardEntries(request.result, limit)
      }
      transaction.oncomplete = () => {
        database.close()
        resolve(entries)
      }
      transaction.onerror = () => {
        database.close()
        reject(transaction.error ?? new Error('Unable to read leaderboard results'))
      }
      transaction.onabort = () => {
        database.close()
        reject(transaction.error ?? new Error('Leaderboard read was aborted'))
      }
    })
  }

  async saveResult(nicknameValue: string, elapsedTime: number, score: number): Promise<void> {
    const nickname = normalizeNickname(nicknameValue)
    if (!nickname) throw new Error('Enter a nickname before saving your result.')
    if (!Number.isFinite(elapsedTime) || elapsedTime < 0 || !Number.isFinite(score) || score < 0) {
      throw new Error('The result contains invalid time or score data.')
    }

    const database = await this.openDatabase()
    const entry: NewLeaderboardEntry = { nickname, elapsedTime, score, createdAt: Date.now() }
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).add(entry)
      transaction.oncomplete = () => {
        database.close()
        resolve()
      }
      transaction.onerror = () => {
        database.close()
        reject(transaction.error ?? new Error('Unable to save leaderboard result'))
      }
      transaction.onabort = () => {
        database.close()
        reject(transaction.error ?? new Error('Leaderboard save was aborted'))
      }
    })
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('This browser does not support local leaderboard storage.'))

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true })
        }
      }
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close()
        resolve(request.result)
      }
      request.onerror = () => reject(request.error ?? new Error('Unable to open local leaderboard storage.'))
      request.onblocked = () => reject(new Error('Leaderboard storage is blocked by another open tab.'))
    })
  }
}