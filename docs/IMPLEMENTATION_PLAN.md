# Implementation plan

Implement in order; each phase assumes the contracts in `ARCHITECTURE.md` and the acceptance checks in its phase document. Keep Phase 1 intact and deliver an integrated playable slice after each milestone rather than building speculative infrastructure.

| Order | Phase | Main output | Estimate | Gate |
| --- | --- | --- | --- | --- |
| 1 | [Phase 2 — Flight paths](phases/PHASE_02_FLIGHT_PATHS.md) | Continuous path segments, branch choices, difficulty selection | 2–3 h | Curved/branch path samples are continuous; existing controls/camera still work. |
| 2 | [Phase 3 — Gameplay](phases/PHASE_03_GAMEPLAY.md) | Collectible rings, score/fuel/health, terminal resource states | 2–3 h | Crossings collect once and round ends on resource depletion. |
| 3 | [Phase 4 — Combat](phases/PHASE_04_COMBAT.md) | Mouse aiming, player shots, enemies, damage/rewards | 4–5 h | Hit/miss, attack, death, and cleanup paths work at each difficulty. |
| 4 | [Phase 5 — Complete game loop](phases/PHASE_05_GAME_LOOP.md) | Menu, nickname, HUD, timer, results, restart | 3–4 h | A complete round can be started, finished, and restarted. |
| 5 | [Phase 6 — Platform](phases/PHASE_06_PLATFORM.md) | Express/SQLite API, IndexedDB, sync, booth administration | 4–5 h | Offline results survive reload; online submission is idempotent and optional. |
| 6 | [Phase 7 — Polish](phases/PHASE_07_POLISH.md) | Optional power-ups, visual/audio polish, demo readiness | 2–3 h | No core regressions; performance and presentation checked on booth hardware. |

Total estimate: 17–23 hours of implementation. The upper end leaves too little integration time in a 24-hour hackathon: target the low end, cap backend/admin scope, and keep Phase 7 optional so at least 2 hours remain for integration, issue triage, and the end-to-end demo. If time slips, prioritize Phases 2–5 and dependable offline result persistence before leaderboard administration or polish.

## Shared delivery rules

1. Read the relevant phase specification and current `PROJECT_STATUS.md` before editing.
2. Preserve the single `Game`, scene, loop, and state owner; integrate through the system registry and typed contracts.
3. Add focused tests for pure geometry, crossing, scoring, sync/idempotency, and state-transition logic. The repository currently has no test runner; pick the smallest fit-for-purpose test setup only when needed and record its command.
4. Run `npm run build` after each frontend phase. Run targeted tests and smoke-test the complete browser flow after integration changes.
5. Update `PROJECT_STATUS.md` only with implementation evidence and actual verification results.

## Coding-agent prompts

- **Phase 2:** Implement the path-segment and branching-route contract in `PHASE_02_FLIGHT_PATHS.md`. Preserve the existing flight controls and one path-following camera, add continuity tests, run `npm run build`, and update the status document.
- **Phase 3:** Implement ring crossing and resource/score handling in `PHASE_03_GAMEPLAY.md`, using centralized configuration and `Game`-owned state actions. Prove one-time collection, clamping, and game-over edges with tests; build and update status.
- **Phase 4:** Implement the combat system in `PHASE_04_COMBAT.md` using one scene and ordered `GameSystem`s. Test aim mapping, hit/miss, attacks, rewards, and cleanup; build and update status.
- **Phase 5:** Implement lifecycle, menu, nickname, live HUD, timer, results, and restart per `PHASE_05_GAME_LOOP.md`. Verify a full round and repeat restart/disposal; build and update status.
- **Phase 6:** Implement the local-first API, SQLite, IndexedDB sync, and guarded booth admin per `PHASE_06_PLATFORM.md`. Test API validation/idempotency/offline recovery and document separate server commands; build frontend and update status.
- **Phase 7:** Implement only prioritized polish from `PHASE_07_POLISH.md`; keep power-ups optional and Kodee isolated behind a fallback. Check frame time/resource cleanup and run the full demonstration checklist; update status.