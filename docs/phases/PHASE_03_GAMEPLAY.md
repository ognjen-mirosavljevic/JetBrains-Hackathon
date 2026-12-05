# Phase 3 — Rings and gameplay resources

This phase introduces collectible rings and authoritative resource/score changes. Shared state/update ownership is defined in [`../ARCHITECTURE.md`](../ARCHITECTURE.md); do not reuse the environment’s decorative torus meshes as collectible entities.

## Objective and dependencies

Add route-relative hollow ring entities, one-time crossing, fuel drain/restoration, health/score actions, and terminal resource conditions. Depends on Phase 2 active route/placements and Phase 1 `GameState`, `GameContext`, `GameSystem`, and typed events. If Phase 2 slips, use a `FlightPath` route adapter but keep the entity API route-neutral.

## Files

- Create `src/systems/RingSystem.ts` and, if useful, `src/systems/RingCollision.ts` for ring ownership and crossing logic.
- Create `src/systems/ResourceSystem.ts` for fuel drain and resource bounds/terminal checks.
- Create `src/systems/ScoreSystem.ts` only if award aggregation is not kept as a small `Game` state action.
- Extend `src/config/GameConfig.ts` for ring geometry/collision tolerance and resource values; consume `DIFFICULTY_CONFIG` for rewards.
- Extend `src/shared/GameContext.ts` with the small `GameActions` capability described below; extend `src/shared/GameEvents.ts` only for missing consumed events.
- Register systems and own state actions in `src/core/Game.ts`; use `src/world/RouteDefinitions.ts` for ring placements or add dedicated ring route data.
- Add unit tests for crossing, one-time collection, clamping, and end conditions.

## Contracts

Add a context capability implemented by `Game` (no system mutates `GameState` directly):

```ts
export interface GameActions {
  awardScore(amount: number, reason: string): void
  damagePlayer(amount: number, sourceId?: string): void
  restoreFuel(amount: number): void
  setDifficulty(difficulty: Difficulty): void
  selectRoute(routeId: string, difficulty: Difficulty): void
  endGame(reason: 'health' | 'fuel' | 'time'): void
}
```

Add `readonly actions: GameActions` to `GameContext` and import `Difficulty` from `shared/Difficulty.ts`. `Game` implements the state updates; `setDifficulty` also applies configured speed, while `selectRoute` updates route and difficulty and emits `route-selected` once. Keep the existing `GameSystem` lifecycle. A ring record needs stable `id`, route/segment-local center, radius, and optional active/collected status. The pure collision helper should accept previous/current player world positions, ring center/normal, inner radius, and aircraft collision radius and return whether the forward plane was crossed inside the opening.

## Implementation approach

- Create a dedicated torus mesh per ring or share geometry/material by an explicit `RingSystem` owner; do not collect environment markers. Convert route-local placement into a world center/frame at spawn using the active path frame.
- Detect plane crossing with signed distances `d0 = dot(previous - center, normal)` and `d1 = dot(current - center, normal)`. Require forward crossing (`d0 <= 0 && d1 > 0`) and interpolate the crossing point to test radial distance against `innerRadius - playerCollisionRadius`. This avoids frame-rate-dependent proximity collection.
- Record collected IDs before applying reward, remove/disable the collider, then call `awardScore(DIFFICULTY_CONFIG[difficulty].ringPoints, ...)` and `restoreFuel(GAME_CONFIG.resources.ringFuelRestore)`. A ring can never award twice after overlap, reset of a collision callback, or re-entry.
- Drain fuel by `fuelDrainPerSecond * deltaTime` only while playing; clamp values with `Math.max(0, Math.min(max, value))`. Apply health damage identically through `GameActions` and clamp to max. `Game` owns these mutations and emits the corresponding typed events.
- End the game once when health or fuel reaches zero. Use a single `endGame` guard so concurrent ring/enemy updates cannot generate duplicate results. Round timeout is integrated in Phase 5 but shares the same action.
- Retain ring score/fuel values by difficulty from `DIFFICULTY_CONFIG` and `GAME_CONFIG`; do not introduce inline balancing values.

## Integration and update order

In `Game.update`, advance time/fuel drain before player update (resource exhaustion stops the frame), update the player, then run `RingSystem` after the player transform is current. Snapshot player position before movement each frame or use old/new path-local coordinates; the crossing test needs both. A ring collection calls Game actions, which update state and emit `ring-collected`, `score-awarded`, and `fuel-restored`. Stop later gameplay work once lifecycle changes from `playing`; render once for the resulting frame.

## Edge cases

- Multiple rings crossed in one long frame, reverse-direction crossing, grazing the outer rim, player radius larger than ring opening, repeated collision, ring spawn behind player, and path join/curved route orientation.
- Fuel/health above maximum, below zero, non-finite action values, zero/negative award, simultaneous depletion and timeout, and repeated `endGame` calls.
- Do not use torus visual radius as inner collision radius without accounting for tube thickness and aircraft bounds.
- System reset must clear collected IDs and restore visibility/state without leaking or duplicating meshes; dispose must release only owned resources.

## Acceptance and tests

- A forward pass through the opening awards score and fuel once; misses, reverse passes, and rim hits do not.
- Fuel drains in fixed simulation-time units, restores only to max, and ends the run at zero. Health damage clamps and ends at zero. Score uses selected difficulty.
- Each terminal transition happens once and no subsequent gameplay updates apply after game over.
- Test crossing interpolation at center/rim/outside, directionality, duplicate IDs, clamping, non-finite/negative values, reset, and simultaneous terminal events. Preserve the visual environment and run build.

**Complexity:** Medium, 2–3 hours. **Depends on:** Phase 2 route samples; Phase 4 uses these actions for enemy damage and score.