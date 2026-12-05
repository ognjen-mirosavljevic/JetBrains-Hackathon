# Phase 2 — Flight paths and branching routes

This phase adds the route model without replacing the existing `Player`, `CameraController`, scene, or loop. Shared frame and game-loop rules are in [`../ARCHITECTURE.md`](../ARCHITECTURE.md); this specification is sufficient to implement the route phase.

## Objective and dependencies

Replace the single straight route with connected path segments and easy/medium/hard branch choices. Keep world position, direction, camera, environment, and future placements derived from one route sample. Depends on Phase 1 `FlightPath`, `FlightPathFrame`, `Game.setFlightPath`, `GameContext`, and `DIFFICULTY_CONFIG`.

## Files

- Modify `src/world/FlightPath.ts` to retain existing contract and define segment/route/branch types plus a continuous route sampler.
- Create `src/world/RouteManager.ts` for current route, active segment, branch gates, selected difficulty, and transition progress.
- Create `src/world/RouteDefinitions.ts` for compact authored segment definitions and the three initial route options.
- Modify `src/core/Game.ts` to own/update the route manager before player movement and expose the active route through context.
- Modify `src/core/CameraController.ts` only as needed for transition smoothing; maintain path-centerline target behavior.
- Modify `src/world/Environment.ts` to place existing corridor markers from the active route sample (not to turn its toruses into gameplay rings).
- Modify/create focused `src/world/*.test.ts` or equivalent tests for frame continuity, route distance conversion, and branch selection.

## Contracts

Keep `FlightPath.sample(distance: number, target: FlightPathFrame): FlightPathFrame`. Add route data contracts in the world domain:

```ts
export interface RouteSegment {
  readonly id: string
  readonly path: FlightPath
  readonly length: number
  readonly difficulty: Difficulty
  readonly entities?: readonly RoutePlacement[]
}

export interface RouteBranch {
  readonly id: string
  readonly atDistance: number
  readonly options: readonly RouteBranchOption[]
}

export interface RouteBranchOption {
  readonly id: string
  readonly difficulty: Difficulty
  readonly nextSegmentIds: readonly string[]
}

export interface RouteManager {
  readonly difficulty: Difficulty
  update(progress: number, deltaTime: number): void
  sample(progress: number, target: FlightPathFrame): FlightPathFrame
  selectBranch(branchId: string, optionId: string): boolean
  reset(): void
}
```

`RoutePlacement` is immutable route-authored data with `id`, `kind`, segment-local distance, lateral/vertical offsets, and optional yaw/scale; its concrete `kind` union should include only entities actually introduced by dependent phases. Do not make route definitions instantiate Three.js objects. `RouteManager` resolves path frames and reports the active segment/placements; entity systems instantiate and own their scene objects.

## Implementation approach

- Use meters/world units for route distance. A path segment samples from local distance `[0, length]`; `RouteManager` maps cumulative route distance to segment-local distance.
- Begin with straight and gentle curved path implementations. Compute tangent from the curve derivative; derive a stable right/up frame with a parallel-transport or equivalent stable frame method to avoid sudden roll/twist. Normalize all basis vectors.
- Define branch gates by distance on the current segment and require an explicit choice before reaching the gate. If no selection arrives, apply a deterministic configured default (recommend easy) and emit `route-selected` once.
- Each branch option resolves to a segment chain tagged with difficulty. At a join, author matching end/start position and tangent. On a segment boundary, carry overshoot `oldProgress - oldLength` into the next segment; reject invalid lengths, IDs, cycles without a policy, and missing options at load/constructor time.
- Keep a route coordinate usable by the player, camera, environment, and future entities. A route switch is not an arbitrary `Game.setFlightPath` reset; preserve continuous world position and a consistent global distance.
- Blend camera position/look target over a short configurable interval around a join. Use the sampled path frame as target; do not blend toward player offsets or create another camera.
- Set `state.difficulty` and `state.speed = GAME_CONFIG.flight.forwardSpeed * DIFFICULTY_CONFIG[difficulty].speedMultiplier` through the Game/session owner on branch selection. Keep the route decision immutable for that run.

## Integration and update order

In each active frame, after elapsed time is advanced and before `Player.update`, call `RouteManager.update(progress, deltaTime)` and resolve any pending branch/segment transition. Then update the player from route sample, update environment and camera from the same route/progress, and run gameplay systems. Add a context getter for the active route rather than exposing `Game` to systems. Emit `route-selected` once with route ID/difficulty. Keep `GameLoop` as the only loop and the existing shared scene.

## Edge cases

- Empty/zero-length segments, invalid/non-finite sample distance, unmatched connection position or tangent, missing branch choice, duplicate branch selection, progress overshooting multiple segments, and end-of-route behavior.
- Camera interpolation must remain finite and not snap when tangent changes; normalized movement and path-local bounds must remain coherent at curved joins.
- Rapid frames/low frame rate must not skip branch gates or select a branch twice. Route definitions must not allocate scene objects at import time.
- Changing route after `Game.reset()` must restore the intended start route and difficulty rather than stale previous selection.

## Acceptance and tests

- Easy, medium, and hard branch options can be selected and produce the matching difficulty/speed; default selection is deterministic.
- Sampling across segment joins has bounded position discontinuity and aligned tangents; distance overshoot is preserved.
- Camera remains route-centered and smooth while steering laterally/vertically and at a branch.
- Existing WASD, automatic forward travel, and boundaries still work; no second loop/scene is introduced.
- Test frame orthogonality/unit length, start/end samples, branch selection exactly once, overflow conversion, invalid route rejection, and reset. Run `npm run build` and document checks.

**Complexity:** Medium, 2–3 hours. **Depends on:** Phase 1; downstream phases use route placements and active difficulty.