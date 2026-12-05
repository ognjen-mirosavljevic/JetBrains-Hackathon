# Phase 6 — Leaderboard and booth infrastructure

Keep online services optional and local persistence authoritative for an offline booth. Shared browser/server ownership and data rules are in [`../ARCHITECTURE.md`](../ARCHITECTURE.md); this phase adds a separate backend, not a second frontend framework.

## Objective and dependencies

Add Node.js/Express REST API, SQLite result storage, online global leaderboard, IndexedDB local result queue/sync, duplicate submission prevention, and guarded booth administration/statistics. Depends on Phase 5 immutable `RunResult` and configurable `SessionConfig`.

## Files

- Create `server/src/index.ts`, `server/src/db.ts`, `server/src/routes/results.ts`, `server/src/routes/leaderboard.ts`, `server/src/routes/admin.ts`, validation, and migration/initialization code.
- Add root/server package scripts and exact runtime dependencies only after checking Node version and lockfile conventions; do not mix backend packages into browser runtime dependencies unnecessarily.
- Create `src/platform/LeaderboardClient.ts`, `src/platform/LocalResultStore.ts` (IndexedDB), and `src/platform/ResultSync.ts`.
- Create `src/admin/AdminPanel.ts` or a small separate page/route for booth configuration; extend `GameUI` to show online/offline leaderboard status.
- Add environment examples/configuration with no secrets, API contracts, database migration, and tests for validation/idempotency/offline recovery.

## API contracts

Version endpoints under `/api/v1`:

- `POST /results`: accept `{ resultId, nickname, score, difficulty, durationSeconds, endedAt, eventName }`; validate lengths/ranges/enums, treat `resultId` as idempotency key, return `201` for insert or `200` with existing canonical record for duplicate.
- `GET /leaderboard?eventName=&difficulty=&limit=&cursor=`: stable ordered records (score descending, then `endedAt` ascending, then result ID); clamp limit and validate filters.
- `GET /admin/config`: read event config, difficulty, round duration, prizes.
- `PUT /admin/config`: update validated configuration only after admin authorization. Never ship admin secret/token in client code; for the hackathon use a server-side gate appropriate to the venue and document residual risk.
- `GET /admin/stats`: aggregate player count, runs, score totals/averages, difficulty and completion counts. Do not return private operational data unnecessarily.

SQLite minimum tables: `results(result_id PRIMARY KEY, nickname, score, difficulty, duration_seconds, ended_at, event_name, created_at)` and `booth_config(id, event_name, difficulty, round_duration_seconds, prizes_json, updated_at)`. Use parameterized statements and transactions. Add indexes for leaderboard filters/order. Use ISO-8601 UTC timestamps.

## Implementation approach

- Persist each result to IndexedDB before attempting a network request. Store a stable `resultId`, payload, sync status, retry count, and next retry time. If submission times out, retry with the same ID; the server unique key prevents duplicates.
- On startup/online event, sync pending records sequentially or with a small concurrency cap; mark synced only after a validated success response. Use exponential backoff with a cap, handle `navigator.onLine` as a hint only, and never block gameplay/results on a request.
- Keep API base URL configurable at runtime/build deployment. Validate all server input independently; client-side validation is for UX, not trust. Restrict CORS to intended origins, use rate limits/body size limits, and avoid returning database errors or secrets.
- Apply booth config only to future sessions. Server admin configuration is the source of truth online; safe client defaults preserve offline play. Prize fields are display/configuration data, not a promise of fulfillment.
- Use SQLite appropriate for a single booth server. Make database path configurable, ensure parent directory exists, and use migrations/backup guidance. Do not expose the database file via static hosting.

## Integration and update order

After Phase 5 creates a result snapshot, `LocalResultStore.save(result)` is awaited/queued before showing the result as persisted locally. `ResultSync` runs independently of the game loop and reports online status to presentation callbacks; it must not write `GameState` or stall the loop. Admin config is fetched at startup/session setup with timeout; fallback defaults are validated and take effect on the next new session.

## Edge cases

- Offline at start/finish, server unavailable, timeout after server committed, duplicate sync, malformed server response, expired admin credentials, multiple booth instances, IndexedDB unavailable/quota, corrupted local record, clock skew, invalid nickname/config, very large leaderboard, and database migration failure.
- On duplicate result ID with different payload, return conflict rather than silently overwrite. The same canonical ID and payload is a success.
- Ensure admin config cannot alter an active round, client bundle has no secrets, and offline score remains visible even if server rejects submission.

## Acceptance and tests

- Results save locally with the network disconnected and survive reload; online retry later syncs once. Duplicate requests do not create duplicate ranks.
- API validation rejects invalid score/duration/difficulty/nickname, leaderboard order is deterministic, admin is protected, and config changes affect only new sessions.
- Test SQLite migrations and transaction/idempotency, API status codes, IndexedDB save/read/retry/quota behavior, offline-to-online recovery, and failure UX. Run frontend build plus server tests/startup health check.

**Complexity:** High, 4–5 hours. **Depends on:** Phase 5. Admin authentication and deployed hosting are risks to time-box; retain offline-first behavior if backend work slips.