# Project status

Status is based on source inspection on 2026-12-05. “Implemented” means visible in source; “verified” requires the stated check to have actually been run. Planned work is not presented as delivered.

## Implemented (source-verified)

- Vite/TypeScript entry point, one Three.js scene/renderer, lighting, fog, path-marker environment, procedural aircraft, and resize handling.
- One `GameLoop` using `requestAnimationFrame`, capped delta time, `Game.update`, and one render call per frame.
- Automatic forward progress on a straight -Z path, WASD steering with smoothed movement, normalized diagonals, corridor bounds, aircraft banking/pitch, and a smoothed third-person camera following the path centerline.
- Shared baseline types for difficulty, game state/lifecycle, events, context, flight path, and ordered game systems; system register/unregister/reset/dispose hooks.
- Central base simulation/player/camera/environment/round settings, resource maxima/drain defaults, and provisional typed easy/medium/hard balance values.

## Not implemented (planned)

- Branching routes, route entrance/choice logic, path-specific entity placement, and transition continuity.
- Collectible rings, collision detection, resource updates, score awards, and health/fuel game-over handling. Current visible toruses are scenery only.
- Mouse aim/fire, projectiles, enemies, attacks, combat collisions, and entity pooling/cleanup.
- Main menu, nickname entry, state-driven HUD, pause, timer completion, results, and full round restart flow. Current HUD text is static; timer is counted but does not end a round.
- Backend/leaderboard, SQLite, IndexedDB/offline queue, sync, booth administration/statistics, and prize configuration.
- JetBrains-themed power-ups, Kodee integration, expanded models/effects/audio, attract mode, and final performance/demo polish.

## Verification

- Build: `npm run build` **passed** (TypeScript check and Vite production build). Vite reported a non-fatal 546.84 kB minified JavaScript chunk size warning.
- Tests: none are configured (`package.json` has no test script or test dependency).
- Runtime: Browser smoke check against the existing Vite server loaded the HUD and a 1440×900 canvas; sending `W` succeeded and the console showed no application errors. Aircraft motion/camera response was not independently measured.

Update this file after implementing each phase. Replace “not yet run” with the actual command/result and keep runtime verification distinct from static/build validation.