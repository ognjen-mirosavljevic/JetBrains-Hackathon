import { LeaderboardStore, type LeaderboardEntry } from './LeaderboardStore.ts'

interface SharedEntry extends LeaderboardEntry {
  mode: 'singleplayer' | 'multiplayer'
}

const endpoint = '/api/leaderboard'
const isJson = (response: Response): boolean =>
  response.headers.get('content-type')?.startsWith('application/json') ?? false
const serverUnavailable = (response: Response): boolean =>
  !isJson(response) && (response.ok || response.status === 404 || response.status >= 500)

export class SharedLeaderboard {
  private readonly local = new LeaderboardStore()

  async getTopEntries(): Promise<{ shared: boolean; entries: (LeaderboardEntry | SharedEntry)[] }> {
    const response = await fetch(endpoint, { cache: 'no-store' })
    if (serverUnavailable(response)) return { shared: false, entries: await this.local.getTopEntries(10) }
    if (!response.ok || !isJson(response)) throw new Error('Could not load the host leaderboard.')
    return { shared: true, entries: await response.json() as SharedEntry[] }
  }

  async saveResult(nickname: string, elapsedTime: number, score: number, resultId: string): Promise<boolean> {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname, elapsedTime, score, resultId }),
    })
    if (response.status === 204) return true
    if (serverUnavailable(response)) {
      await this.local.saveResult(nickname, elapsedTime, score)
      return false
    }
    throw new Error('Could not save the result on the host. Try again.')
  }
}
