import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatElapsedTime,
  getTopLeaderboardEntries,
  normalizeNickname,
} from '../src/gameplay/LeaderboardStore.ts'

const entry = (id, nickname, score, elapsedTime, createdAt = id) => ({
  id,
  nickname,
  score,
  elapsedTime,
  createdAt,
})

test('leaderboard ranks by score, then faster elapsed time, and limits the results', () => {
  const entries = [
    entry(1, 'Pilot A', 100, 40),
    entry(2, 'Pilot B', 250, 50),
    entry(3, 'Pilot C', 250, 35),
    entry(4, 'Pilot D', 80, 20),
  ]

  assert.deepEqual(getTopLeaderboardEntries(entries, 2).map(({ nickname }) => nickname), ['Pilot C', 'Pilot B'])
  assert.deepEqual(getTopLeaderboardEntries(entries, 0), [])
})

test('nickname normalization removes controls, trims whitespace, and limits the length', () => {
  assert.equal(normalizeNickname('  Sky\n Pilot\u0007  '), 'Sky Pilot')
  assert.equal(normalizeNickname('abcdefghijklmnopqrstuvw'), 'abcdefghijklmnopqrst')
  assert.equal(normalizeNickname(' \t '), '')
})

test('elapsed time is formatted to centiseconds for HUD and results', () => {
  assert.equal(formatElapsedTime(65.129), '01:05.12')
  assert.equal(formatElapsedTime(0), '00:00.00')
  assert.equal(formatElapsedTime(Number.NaN), '00:00.00')
})