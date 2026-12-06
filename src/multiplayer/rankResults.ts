import type { PlayerSummary } from './protocol.ts'

type Result = PlayerSummary & { score: number; elapsedTime: number }

export function rankResults(players: readonly PlayerSummary[]): Result[] {
  return players
    .filter((player): player is Result => player.status === 'finished'
      && player.score !== undefined && player.elapsedTime !== undefined)
    .sort((a, b) => b.score - a.score || a.elapsedTime - b.elapsedTime || a.slot - b.slot)
}
