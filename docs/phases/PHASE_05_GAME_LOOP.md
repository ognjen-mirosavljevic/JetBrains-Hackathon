# Phase 5 — Complete gameplay loop

Connect the route/gameplay/combat slice to a complete run experience without introducing another loop or competing state store. Shared ownership/update behavior is in [`../ARCHITECTURE.md`](../ARCHITECTURE.md).

## Objective and dependencies

Implement menu, nickname entry, start/pause, live HUD, round timer, result screen, restart, and lifecycle transitions. Depends on Phases 2–4, `GameLifecycleState`, `GameState`, and Game-owned actions.

## Files

- Create `src/ui/GameUI.ts` (DOM creation, rendering, event callbacks, disposal) and `src/session/SessionManager.ts` (configuration, nickname, lifecycle/time/result snapshot).
- Modify `src/main.ts` to construct UI/session/Game once and connect their callbacks.
- Modify `src/core/Game.ts` to start/stop gameplay by lifecycle, advance timer, create a stable result snapshot, and reset all registered systems.
- Modify `src/shared/GameState.ts` only if state is missing a true session configuration field; avoid storing presentation-only state.
- Modify `src/config/GameConfig.ts` for default session duration and nickname validation limits.
- Modify `src/style.css` and potentially `index.html` for accessible, responsive menu/HUD/results markup.
- Add tests for lifecycle transition table, timeout, result snapshot, nickname sanitization, and full reset.

## Public interfaces

```ts
export interface SessionConfig {
  readonly eventName: string
  readonly difficulty: Difficulty
  readonly roundDurationSeconds: number
}

export interface RunResult {
  readonly resultId: string
  readonly nickname: string
  readonly score: number
  readonly difficulty: Difficulty
  readonly durationSeconds: number
  readonly endedAt: string
  readonly endReason: 'health' | 'fuel' | 'time'
}

export interface GameUI {
  show(state: Readonly<GameState>, nickname: string): void
  showResults(result: RunResult): void
  dispose(): void
}
```

`SessionManager` validates configuration/nickname and supplies session metadata; `Game` owns and validates lifecycle transitions. UI reports user intent through callbacks; it does not mutate `GameState` or own an animation loop.

## Implementation approach

- Use lifecycle states already declared: `main-menu -> nickname-entry -> playing -> paused -> playing -> results` (or `game-over` briefly before `results`). Define legal transitions and reject stale/duplicate actions. `Game` is the only owner/writer of `GameState.lifecycle`; `SessionManager` validates session metadata and forwards requests.
- On start, validate/normalize nickname (trim, length limit, control characters removed), apply session config/difficulty/speed, reset all systems once, reset elapsed/fuel/health/score, and start the existing loop if not already running. Pausing freezes all gameplay timers/systems and releases firing/pointer capture; resume uses a fresh loop timestamp to avoid a large delta.
- Update remaining time from elapsed simulation time; when zero call the same guarded `endGame('time')` action. Snapshot immutable result data once with a unique result ID. Preserve final state for result display and persistence.
- Keep UI values derived from state and update at a modest rate (e.g. on state change or 5–10 times per second), not by adding DOM writes per entity. Use text content, not interpolated untrusted HTML, for nickname/event data.
- Restart clears all systems, route and collected/spawned IDs, firing/input, timers, and result subscriptions; reuses the same Game, scene, renderer, and loop. Disposal removes UI callbacks and listeners.
- The title/route/speed fields shown in Phase 1 become state-driven. Make HUD responsive and keyboard accessible; preserve an unobstructed canvas and visible crosshair.

## Integration and update order

`main.ts` composes one `Game`, `SessionManager`, and `GameUI`. UI callbacks request transitions; Game updates authoritative lifecycle and systems. In active frames, advance elapsed/remaining time before systems and stop immediately on terminal transition; while paused/menu/results, do not advance simulation. `Game` still renders only once per frame when needed; avoid a separate UI RAF loop.

## Edge cases

- Empty/oversized/hostile nickname text, start clicked twice, transition to results twice, timeout concurrent with resource death, pause while pointer held, browser blur/visibility change, and restart during an entity update.
- Result persistence/network unavailable (Phase 6) must not prevent results. A session config update must not leak into an already-running round.
- Do not call `loop.start()` repeatedly or reset systems more than once for the same transition. Disposing UI/game and HMR must not leave handlers behind.

## Acceptance and tests

- Player can start a named run, see live score/health/fuel/time/difficulty, pause/resume, complete by timeout or resource depletion, view results, and restart.
- Pause/menu/results freeze gameplay; restart restores initial state and entities without duplicating systems/listeners. Nickname display is safe and accessible.
- Test legal/illegal transitions, timer boundary and pause accounting, duplicate end event, immutable result snapshot, nickname normalization, reset, and disposal. Run build and full browser start-to-results smoke test.

**Complexity:** High, 3–4 hours. **Depends on:** Phases 2–4.