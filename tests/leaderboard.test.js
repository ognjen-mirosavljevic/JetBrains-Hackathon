import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createLanServer } from '../server/index.js'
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

test('LAN leaderboard validates and deduplicates saves, ranks ties by time and survives a server restart', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'canyon-leaderboard-'))
  const databasePath = join(directory, 'leaderboard.sqlite')
  t.after(() => {
    rmSync(databasePath, { force: true })
    rmdirSync(directory)
  })
  const start = async () => {
    const server = createLanServer({ databasePath })
    server.http.listen(0, '127.0.0.1')
    await once(server.http, 'listening')
    return { server, endpoint: `http://127.0.0.1:${server.http.address().port}/api/leaderboard` }
  }
  const first = await start()
  try {
    const save = (nickname, elapsedTime, resultId, extra = {}) => fetch(first.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname, elapsedTime, score: 250, resultId, ...extra }),
    })
    assert.equal((await save('  Pilot   A ', 50, 'a'.repeat(32))).status, 204)
    assert.equal((await save('Pilot A', 50, 'a'.repeat(32))).status, 204)
    assert.equal((await save('Pilot B', 40, 'b'.repeat(32))).status, 204)
    assert.equal((await save('Pilot C', 20, 'c'.repeat(32), { mode: 'multiplayer' })).status, 400)
    assert.equal((await save(' ', 20, 'd'.repeat(32))).status, 400)
  } finally { await first.server.close() }
  const second = await start()
  try {
    const response = await fetch(second.endpoint)
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).map(({ nickname, mode }) => [nickname, mode]), [
      ['Pilot B', 'singleplayer'], ['Pilot A', 'singleplayer'],
    ])
  } finally { await second.server.close() }
})
