# Agent instructions

- Stack: strict TypeScript, Three.js, Vite, HTML, and CSS. Use the existing package scripts; do not add a frontend framework.
- Read `docs/ARCHITECTURE.md` and the relevant `docs/phases/PHASE_*.md` before implementing a phase. `docs/PROJECT_STATUS.md` distinguishes source-verified work from planned work.
- Keep `Game` as the sole owner of the gameplay scene, lifecycle/state, and animation loop. Add gameplay as `GameSystem`s; never add another `requestAnimationFrame` loop or a parallel scene.
- Coordinate convention: world up is +Y; initial flight direction is -Z; path frames provide tangent, right, and up; movement offsets are path-local. Use world-distance units and seconds for delta time.
- Keep difficulty and balance values in `src/config/GameConfig.ts`; systems consume configuration rather than inventing local tuning constants. Avoid circular imports and direct cross-system ownership.
- Follow surrounding TypeScript style: strict types, explicit resource cleanup, and dispose listeners, geometries, materials, and timers. Do not mutate shared state except through the owning `Game`/session API.
- Build with `npm run build`. There is currently no test script; add focused tests when a phase introduces testable logic and select tooling only if the project needs it.
- After implementation, update `docs/PROJECT_STATUS.md` with what is implemented and what was actually verified. Never mark source inspection or a successful build as runtime verification.
- Git safety: do not commit, push, merge, reset, clean, or discard user changes unless explicitly requested. Do not commit generated `dist/` or `node_modules/`.