# Project State

## Goal
Interactive 2D CAD floor plan and 3D WebGL architectural walkthrough for **Casa Terracotta** (`3d-house`), with constrained eye-level Interior camera exploration, collision-aware first-person Walk mode, unified 2D/3D geometry (`src/data/houseModel.ts`), and responsive controls.

## Commands
test: `npm test` (`node --test tests/*.test.ts`)   typecheck: `npm run typecheck` (`tsc -b --noEmit`)   lint: `npm run lint` (`oxlint`)   build: `npm run build` (`tsc -b && vite build`)

## Task board
- [x] done: Fix Interior View camera bounds, zoom, transitions, and obstructed presets (branch: `fix/interior-camera-bounds`, merged 2026-12-17)
- [x] done: Add and expand regression tests in `tests/interiorCamera.test.ts` (`12/12` passing unit tests covering preset clearances, 360° pivot orbit, floor/ceiling clamping, continuous FOV zoom `86°–20°` across `50%–220%` with portrait/ultrawide aspect compensation, Walk spawns/collisions, wheel `deltaMode` normalization, and `houseModel.ts` schema/spatial invariants)
- [x] done: Implement `src/components/three/interiorCamera.ts`, update `CameraRig.tsx`, `HouseScene3D.tsx`, `App.tsx`, and `houseModel.ts`
- [x] done: Resolve historical geometry follow-ups (`BuildingStructure.tsx` ground hallway slabs, Master Suite east-wall mounted artwork at `x = 5.1`, and `Foliage3D.tsx` perimeter planter clearances) along with 2D/3D CAD parity, lighting/sky phase transitions, shader weathering, and UI accessibility/responsiveness passes
- [x] done: Polish HTML/CSS/package metadata, remove unused Vite/React template leftovers, and sync `ISSUES.md` / `.agent/PROJECT_STATE.md`

## Active branches
- none (all work on `main`)

## Decisions
- 2026-12-17 | Use Node v22 built-in `node --test` (native TS strip-types) for unit/geometry regression tests | Zero new npm dependencies required
- 2026-12-17 | Use eye-level in-room pivot (`0.08 m`) + continuous optical FOV zoom (`86°–20°` across `50%–220%`, aspect-compensated) + per-room 3D containment bounds instead of distant `OrbitControls` boom arm | Eliminates wall clipping, exterior exit, sub-floor dip, and upper-floor punch-through across all room sizes including narrow foyer and balcony
- 2026-12-17 | Log tracked issues in `ISSUES.md` | `gh` CLI is not installed locally

## Pending approvals
- none

## Known issues / upstream notes
- **#52 (`THREE.Clock` deprecation warning on `<Canvas>` mount)**: Upstream `@react-three/fiber` (`^9.8.2` paired with `three@^0.187.0`) instantiates `new THREE.Clock()` inside its internal store initialization on `<Canvas>` mount. Application code in `src/` does not use `THREE.Clock`; resolving this warning requires an upstream `@react-three/fiber` update (e.g., migrating internally to `THREE.Timer`).
