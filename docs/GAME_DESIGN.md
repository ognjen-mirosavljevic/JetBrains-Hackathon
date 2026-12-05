# Game design and balancing contract

## Player experience

`Debug the Sky` is a short, third-person arcade flight round suited to a booth: the aircraft moves forward automatically, the player steers with WASD, chooses increasingly challenging branches, flies through hollow rings, and aims/fires at enemies. A round ends when the configured timer expires or health/fuel reaches zero. Results remain available offline; networking must never block starting or finishing a run.

## Inputs and camera

- `W`/`S`: move vertically within the active flight corridor; `A`/`D`: move laterally. Diagonal movement stays normalized. Forward motion is automatic.
- Mouse movement controls aim/crosshair; primary mouse button fires. Capture pointer only while actively playing and release it on pause, results, or menu.
- The aircraft banks/pitches in response to steering. The camera follows the route centerline and looks ahead, with smoothed transitions at route changes; it must not track player lateral/vertical offsets.

## Routes and difficulty

Offer easy, medium, and hard route choices at clearly signposted branch gates. A route selection sets the run’s difficulty; keep it fixed for the run unless a later product decision says otherwise. Route-specific placements are authored in segment-local coordinates and transformed through the path frame.

`src/config/GameConfig.ts` is the shared source for base movement, simulation, resources, round defaults, and `DIFFICULTY_CONFIG`. Current difficulty entries are prototype baselines: easy (1.0 speed, one hit, 100 ring/50 enemy points, 0.75 spawn multiplier), medium (1.15, two hits, 125/80, 1.25), hard (1.3, three hits, 150/120, 1.8). Tune after hands-on testing; gameplay systems must not embed their own balance constants.

## Rings, fuel, health, and score

Dedicated hollow ring entities are centered on their route-defined plane and sized larger than the aircraft collision radius. Award each ring once only after the player crosses its plane in the forward direction and is within the inner opening. A ring awards configured difficulty points and restores up to the configured fuel maximum. Fuel drains by elapsed simulation time, never below zero; health/fuel clamp to `[0, configured maximum]`. Terminal condition priority is health/fuel depletion before round timeout when multiple conditions occur in the same frame; document any different rule explicitly.

Score is an integer sum of ring and enemy rewards. Give each award one stable reason/event and do not award on repeated collision callbacks. Decide before implementation whether health is restored by rings (default: no) or by another mechanic; do not silently add healing.

## Combat and enemies

Mouse raycasts from normalized canvas coordinates through a crosshair to an aim point. Projectiles travel along the player’s forward direction toward that point (with a documented speed/range), have finite lifetime, and are removed after hit or expiry. Enemy damage is measured in hits using `enemyHealthInHits`; enemy spawn cadence uses the configured difficulty multiplier. Enemy fire/projectile attacks reduce player health through the state owner. Apply collision once per projectile/enemy pair and dispose defeated entities.

## Round and platform requirements

- A round has configured duration, nickname, selected difficulty, score, and final reason. The UI shows current health, fuel, score, timer, route/difficulty, and aiming reticle.
- Online leaderboard failure is non-fatal. Persist a finished result locally first, then attempt online submission and retry/sync later with a stable unique result ID.
- Do not collect unnecessary personal data. Nicknames need length/character limits and server-side validation. Admin secrets never go into the Vite client bundle.
- Booth configuration (event name, difficulty, duration, prizes) must be validated and have safe defaults. Define the admin access gate before exposing write APIs.

## Optional polish

JetBrains-inspired power-ups, Kodee integration, attract mode, additional models/effects/audio are optional and sequenced after stable core gameplay. Do not spend core implementation time on power-ups before routes, resource loop, combat, and results are playable.