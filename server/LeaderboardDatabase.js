import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export class LeaderboardDatabase {
  constructor(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.database = new DatabaseSync(path)
    this.database.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS leaderboard (
        id INTEGER PRIMARY KEY,
        nickname TEXT NOT NULL,
        elapsed_time REAL NOT NULL CHECK(elapsed_time >= 0),
        score INTEGER NOT NULL CHECK(score >= 0),
        mode TEXT NOT NULL CHECK(mode IN ('singleplayer', 'multiplayer')),
        created_at INTEGER NOT NULL,
        result_key TEXT NOT NULL UNIQUE
      ) STRICT;
      CREATE INDEX IF NOT EXISTS leaderboard_rank ON leaderboard (score DESC, elapsed_time, id);
    `)
    this.insert = this.database.prepare(`
      INSERT INTO leaderboard (nickname, elapsed_time, score, mode, created_at, result_key)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(result_key) DO NOTHING
    `)
    this.top = this.database.prepare(`
      SELECT id, nickname, elapsed_time AS elapsedTime, score, mode, created_at AS createdAt
      FROM leaderboard ORDER BY score DESC, elapsed_time, id LIMIT ?
    `)
  }

  save({ nickname, elapsedTime, score, mode, resultKey }) {
    this.insert.run(nickname, elapsedTime, score, mode, Date.now(), resultKey)
  }

  getTopEntries() { return this.top.all(10) }

  close() { this.database.close() }
}
