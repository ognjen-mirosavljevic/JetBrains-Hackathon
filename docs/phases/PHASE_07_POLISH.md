# Phase 7 — JetBrains integration and visual polish

Polish follows stable core gameplay; it must not block route, combat, round, or offline-result reliability. Shared ownership and cleanup rules are in [`../ARCHITECTURE.md`](../ARCHITECTURE.md).

## Objective and dependencies

Add selected optional JetBrains-inspired power-ups, Kodee integration if a real supported interface is available, aircraft/enemy visual upgrades, feedback effects/audio, attract mode, performance tuning, and final demonstration readiness. Depends on Phases 2–6. Defer optional items when time is short.

## Files

- Modify `src/config/GameConfig.ts` for optional effect/power-up tuning.
- Create `src/systems/PowerUpSystem.ts` only if core acceptance criteria are already met; add types/events as needed without adding direct `Game` dependencies.
- Modify `src/player/Player.ts`, enemy entity models, `src/world/Environment.ts`, `src/style.css`, and add assets under `public/` only for selected visual improvements.
- Create focused `src/audio/AudioManager.ts` if sound is included, with user-gesture initialization and disposal.
- Add attract-mode controller isolated from active session state, and update final test/demo instructions/status.

## Contracts and implementation approach

- Power-ups use small data-driven definitions (`id`, duration, effect parameters, visual cue) and route through Game-owned actions; the initial safe set might include temporary score multiplier, shield, or fuel bonus. Do not alter baseline balancing without a config value and test.
- Kodee is an optional presentation/integration adapter only after verifying its available API, authentication, and network requirements. No fake live integration, embedded secret, or gameplay dependency; provide a local fallback if unavailable.
- Effects/audio are owned by systems with bounded lifetime and explicit dispose. Share assets/materials intentionally. Respect reduced motion, mute controls, and user gesture policies.
- Attract mode is an explicit lifecycle state/overlay or non-scoring demo state; it must not submit results or corrupt a real session. Exit immediately on player input.
- Profile before optimizing. Bound active object count, reuse geometries/materials, avoid per-frame allocations, and measure frame time on target booth hardware. Preserve resize behavior and reasonable device pixel ratio.

## Integration and update order

Register optional systems only once and only during the intended lifecycle. Power-ups and effects update after gameplay state changes; attract mode is mutually exclusive with a scored `playing` session. Audio and external integration do not own a loop. Continue to render through the existing `Game` loop and scene.

## Edge cases

- Unsupported audio/autoplay, missing assets/network, reduced-motion preference, resize/device pixel ratio, context loss, repeated effect triggers, stacked/expired power-ups, attract-mode input interruption, and disposal during an effect.
- Avoid excessive post-processing or particles on integrated GPUs. Ensure a failed optional integration cannot block local gameplay.

## Acceptance and tests

- Core acceptance tests from Phases 2–6 still pass; optional power-ups have clear duration/stacking rules and cannot duplicate rewards.
- No optional network failure prevents play; no result is submitted from attract mode; listeners/resources are clean after repeated restart/dispose.
- Test reduced-motion/audio fallback, effect expiration, attract exit, and performance at target resolution. Run full browser demo, frontend build, server tests, and final booth checklist.

**Complexity:** Low-to-high depending on optional scope, 2–3 hours budget. **Depends on:** Stable Phases 2–6. Skip Kodee/power-ups rather than delaying a reliable demo.