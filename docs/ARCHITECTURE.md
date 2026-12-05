# Architecture

This document records the source-verified baseline and the smallest target architecture for the remaining phases. The phase documents are implementation contracts; do not rewrite working Phase 1 code to match an idealized structure.

## Verified project baseline

| Area | Current implementation |
| --- | --- |
| Entry/UI | `src/main.ts` builds a static HTML shell and mounts one `Game` into `[data-game-viewport]`; `src/style.css` styles it. The route and speed labels are hard-coded. |
| Orchestration | `src/core/Game.ts` owns one `Scene`, `GameState`, player, environment, renderer, camera controller, event bus, and three ordered `GameSystem` buckets. |
| Loop | `src/core/GameLoop.ts` is the only `requestAnimationFrame` owner. It caps delta time at `GAME_CONFIG.simulation.maxDeltaTime`; `Game.update` renders once per frame. |
| Renderer | `src/core/Renderer.ts` owns one `WebGLRenderer` and `PerspectiveCamera`, handles resize, and disposes the renderer. |
| Input/player | `InputManager` tracks WASD; `Player` eases and clamps path-local offsets, aligns the aircraft to the path, and banks/pitches from input. Forward movement is automatic. |
| Camera/path | `FlightPath` and `StraightFlightPath` supply a reusable path frame. `CameraController` follows and looks ahead along the path, not the player’s lateral/vertical offset. |
| World | `Environment` owns lighting and reusable corridor-marker geometry. Its toruses are visual markers only; there is no ring gameplay or entity placement system. |
| Shared contracts | `Difficulty`, `DifficultySettings`, `GameContext`, `GameEventMap`/bus, `GameState`, and `GameSystem` exist. `GameSystem` phases are `before-player`, `gameplay`, and `after-gameplay`. |
| Configuration | `GAME_CONFIG` holds simulation, flight, player, camera, environment, resource defaults, and round duration. `DIFFICULTY_CONFIG` now holds typed, provisional difficulty baselines; no gameplay currently consumes them. |
| Dependencies | Runtime: `three`. Build/dev: TypeScript and Vite. No Express, SQLite, IndexedDB wrapper, UI framework, or test runner is configured. |

Phase 1 source inspection confirms the scene, renderer, lighting, game loop, simple environment, player model, automatic forward travel, WASD movement, path-follow camera, aircraft tilt, and corridor bounds. `npm run build` is the configured validation command; report its result after running it. Source inspection does not prove browser/runtime behavior.

## Ownership and communication

- `Game` remains the composition root and only animation-loop owner. It advances session time/path progress, calls registered systems in deterministic order, and renders the shared scene exactly once.
- Keep one shared Three.js `Scene`; systems add/remove only the objects they own. Do not create per-system renderers, cameras, scenes, or animation loops.
- `GameState` in `Game` is the single source of truth for score, health, fuel, speed, difficulty, elapsed/remaining time, and lifecycle. Systems may keep private transient data (spawn timers, object pools, collected IDs), but must not maintain competing copies of authoritative values.
- Existing systems receive `GameContext`, whose state is `Readonly<GameState>`. For phase implementation, add a small `GameActions` contract to `GameContext` (owned/implemented by `Game`) for score awards, resource changes, difficulty/route changes, and session end. Systems request changes through those actions or emit the existing typed events; they do not cast away readonly or mutate state. `SessionManager` owns session metadata/configuration, while `Game` remains the sole writer and authority for lifecycle/gameplay state.
- Keep events typed and synchronous. Existing events cover enemy destruction, player damage, ring collection, fuel restoration, score, difficulty, route selection, and game over. Add only events required by an actual consumer; avoid duplicating command/action APIs and events for the same operation.
- Recommended dependency direction: `core` composes `player`, `world`, `systems`, and `shared`; systems depend on `shared`, `config`, and specific domain interfaces; `shared` must not import `core` or concrete systems. `FlightPath` is a domain contract; route implementations depend on it, not the reverse.
- Register gameplay systems once through `Game.registerSystem`. The returned unregister function owns removal and disposal. Make system reset/dispose idempotent and avoid registering a system again on every round restart.

## Frame/update contract

Keep one capped `deltaTime` in seconds. Use this order, preserving the existing system phases:

1. If lifecycle is not `playing`, render the existing scene and do not advance gameplay.
2. Advance elapsed and remaining round time; apply configured fuel drain and test terminal conditions through the session/state owner.
3. Advance path distance using current speed. Run `before-player` systems for route transition/branch selection so the player samples the active path for this frame.
4. Update the player from the active path, distance, and current input.
5. Update path-relative world decorations and the camera.
6. Run `gameplay` systems in explicit, documented registration order: entities/projectiles, combat/collisions, then rings/resources as needed for same-frame consistency.
7. Run `after-gameplay` systems for presentation/HUD and terminal-state presentation; render once.

When crossing a path segment boundary, convert the old segment’s excess distance into the next segment’s local distance. Do not reset progress, teleport the player, or let the camera target a different coordinate convention. Clamp delta time to prevent large resume-tab jumps.

## Contracts already in source

Use the existing declarations rather than inventing equivalents: `FlightPath.sample(distance, target)`, `FlightPathFrame`, `GameContext`, `GameState`, `GameLifecycleState`, `GameEventBus`, `GameEventMap`, `GameSystem`, and `GameSystemPhase`. `DIFFICULTY_CONFIG` and `GAME_CONFIG.resources` are shared balance sources. Phase-specific contracts and minimal extensions are stated in the phase documents.

## Known gaps and integration risks

- Current lifecycle starts as `playing`; there is no menu, pause/resume flow, game-over transition, or timer expiry handling.
- `GameState` health/fuel/score are initialized/reset only; no systems consume or mutate them. The 120-second counter reaches zero without ending a round.
- `DIFFICULTY_CONFIG` is presently unused. Existing reset hardcodes easy and base speed; apply selected settings only when phase/session setup is implemented.
- `Environment` toruses look like rings but are reused corridor scenery, have no IDs/collision/collection, and must not be changed into gameplay entities in place. Add a dedicated ring system.
- `GameContext` exposes mutable Three.js vector references by TypeScript type; systems must treat them as read-only. Add controlled actions before resource/score mutation.
- `Game.update` runs `gameplay` and `after-gameplay` systems in registration order. Make dependencies explicit; do not rely on incidental registration sequence.
- HUD presentation is static markup and is not connected to `GameState`; synchronize it from a single presentation owner.
- Path changes currently update camera and environment references but do not reset or transform progress/player offsets. Implement route transitions with explicit segment-local distance and continuity.
- There is no backend or persistence. Online leaderboard must be optional so offline play and results remain usable.

## Resource lifecycle

Each system disposes its own Three.js objects, geometry/material allocations, DOM listeners, timers, fetch abort controllers, and subscriptions. Share geometry/materials only within an explicit owner and dispose them once. `Game.dispose()` stops the loop, disconnects global input/resize listeners, disposes systems and owned world/player/render resources, and remains safe to call repeatedly.