# Phase 4 — Combat

Implement combat as owned systems on the one shared scene and loop. Follow the state and update contracts in [`../ARCHITECTURE.md`](../ARCHITECTURE.md), and apply damage/score through the Phase 3 `GameActions` API.

## Objective and dependencies

Add mouse aim, visible crosshair, firing, projectile travel, enemy spawning/movement/attacks, collisions, rewards, and cleanup. Depends on Phase 2 route placement/difficulty and Phase 3 actions/resource end conditions. Use Three.js already installed; no combat framework is required.

## Files

- Create `src/systems/CombatSystem.ts` (or split only if needed), `src/entities/Projectile.ts`, and `src/entities/Enemy.ts`.
- Modify `src/core/InputManager.ts` or create `src/systems/AimController.ts` for pointer state; keep keyboard ownership clear.
- Modify `src/main.ts`/`src/style.css` to provide a stateful accessible crosshair and firing hint.
- Extend `src/config/GameConfig.ts` with aim/fire rates, projectile speed/range/lifetime, enemy attack/spawn/health/damage/collision values.
- Extend `src/shared/GameContext.ts` for canvas/container dimensions only if a system cannot receive the renderer canvas directly at initialization. Extend typed events only for consumed combat state.
- Register/update systems in `src/core/Game.ts`; put route entity spawn data in Phase 2 definitions.
- Add tests for normalized pointer coordinates, aim ray, collision once, projectile expiry, spawn rates, and cleanup.

## Public interfaces

Keep module APIs small and independent; representative signatures:

```ts
export interface CombatSystem extends GameSystem {
  setCanvas(canvas: HTMLCanvasElement): void
  setAim(clientX: number, clientY: number): void
  setFiring(active: boolean): void
}

export interface CombatEntity {
  readonly id: string
  readonly object: Object3D
  update(deltaTime: number, context: GameContext): void
  dispose(): void
}
```

The system owns collections of active enemies/projectiles and a `Raycaster`; entities do not import `Game` or each other’s concrete implementations.

## Implementation approach

- Compute NDC from the actual renderer canvas rectangle: `x = ((clientX - left) / width) * 2 - 1`, `y = -((clientY - top) / height) * 2 + 1`; guard zero-size canvas and ignore pointer outside its bounds. `Raycaster.setFromCamera(ndc, camera)` yields the aim ray. Show the crosshair at the same canvas-relative location.
- Fire on primary-button down/hold with configured cooldown, using a local muzzle offset transformed by the player object. Aim toward the ray’s intersection with a target plane/point at configured range; if no intersection, use ray direction. Do not reorient automatic flight or camera. Set finite speed, range and lifetime; release firing on pointer cancel, blur, pause, and dispose.
- Spawn enemies from route placements/difficulty cadence ahead of the player in path-frame coordinates. The spawner owns a seeded/deterministic option for tests; reject placements behind player or outside route bounds. Difficulty affects spawn cadence and `enemyHealthInHits` from config.
- Update objects with bounded delta time. Detect player projectile/enemy collision once, decrement enemy hit points, remove the projectile on hit, and award configured points exactly once on enemy destruction. Enemy attacks use cooldowns/patterns and target the player or a deterministic intercept; projectiles reduce health through `GameActions.damagePlayer`.
- Prefer simple sphere/capsule bounds and squared-distance checks for this arcade scale. If raycast is used against enemies, target only the enemy layer/list. Do not add a general physics engine.
- Remove dead, hit, expired, distant, or post-session objects from both arrays and scene. Dispose geometries/materials/listeners exactly once. Share geometry only within the system and dispose it after all its meshes are removed.

## Integration and update order

After player update and camera update, `CombatSystem` updates enemy movement, projectile movement, collisions, attacks, and spawn accumulation in a documented order. Avoid updating newly spawned objects twice in the same frame. Check lifecycle between damage-producing steps; once actions end the game, do not apply further combat effects. RingSystem can then run in a stable system order. Render once in `Game`.

## Edge cases

- Canvas resize/CSS scaling, mouse outside canvas, zero-size canvas, pointer lock/capture denial, touch/no mouse, rapid clicks, lost pointerup, tab blur, cooldown at delta cap.
- Simultaneous hits, projectile crossing between frames, enemy destroyed during iteration, attacks at game over, entity spawning at a path join, route change cleanup, duplicate IDs, and reset while firing.
- Prevent unbounded entity growth; cap active counts or despawn outside a configured window. Keep meshes and event subscriptions out of arrays after removal.

## Acceptance and tests

- Crosshair and Raycaster agree at canvas center/edges after resize; movement controls and path-follow camera are unchanged.
- Shots originate at aircraft muzzle, travel toward aim, hit/damage enemies once, expire when missed, and cannot damage after game end.
- Enemies spawn at difficulty-scaled cadence/health, attack/damage player, reward destruction once, and clean up on reset/dispose.
- Test coordinate conversion, cooldown, hit/miss, swept collision if needed, attack damage, difficulty config use, terminal-state guard, and resource cleanup. Run build and a browser smoke test with pointer input.

**Complexity:** High, 4–5 hours. **Depends on:** Phases 2 and 3.