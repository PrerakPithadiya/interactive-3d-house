# Project State

## Goal
Fix Interior View mouse interaction in Casa Terracotta (`3d-house`) so users remain strictly inside the interior space without walls/furniture obstructing views, exiting outside the house, falling below floor level, punching into upper floors/ceilings, or viewing exterior walls from outside.

## Commands
test: `npm test` (`node --test tests/*.test.ts`)   lint: `npm run lint`   typecheck/build: `npm run build`

## Task board
- [x] done: Fix Interior View camera bounds, zoom, transitions, and obstructed presets (branch: `fix/interior-camera-bounds`, merged 2026-12-17)
- [x] done: Add regression tests in `tests/interiorCamera.test.ts` (confirmed 5 failing before fix, 5/5 passing after)
- [x] done: Implement `src/components/three/interiorCamera.ts`, update `CameraRig.tsx`, `HouseScene3D.tsx`, `App.tsx`, and `houseModel.ts`
- [x] done: Verify `npm test`, `npm run lint`, `npm run build`, and live browser UI across all 7 Interior presets

## Active branches
- none (all work merged into `main`)

## Decisions
- 2026-12-17 | Use Node v22 built-in `node --test` (native TS strip-types) for unit/geometry regression tests | Zero new npm dependencies required
- 2026-12-17 | Use eye-level in-room pivot (`0.08 m`) + optical FOV zoom + per-room 3D containment bounds instead of distant `OrbitControls` boom arm | Eliminates wall clipping, exterior exit, sub-floor dip, and upper-floor punch-through across all room sizes including narrow foyer (`2.6 m`) and balcony (`1.2 m`)
- 2026-12-17 | Log bug in `ISSUES.md` | `gh` CLI is not installed locally
- 2026-12-17 | Keep user's existing uncommitted edits (`BuildingStructure.tsx`, `ExteriorArchitecture.tsx`, `Foliage3D.tsx`, `SceneEnvironment.tsx`, `Vehicles3D.tsx`, `shaders.ts`, `README.md`) untouched on disk and report separate scene-geometry observations (`BuildingStructure.tsx` missing ground hallway slab, `Foliage3D.tsx` exterior planter leaf poke-through) rather than editing out-of-scope dirty files

## Pending approvals
- none

## Known issues / follow-ups
- `BuildingStructure.tsx`: Ground floor lacks a continuous base floor slab across the central hallway/stairwell (`x: 0.6..7.8, z: -4.8..3.8` gap), letting green exterior lawn show in Entry foyer foreground.
- `Foliage3D.tsx`: Some exterior perimeter planters (`x = 0.26` near west wall, `x = 11.72` near east wall) have leaves extending through exterior stucco walls into Living room / Bedroom 1.
- `BuildingStructure.tsx`: Master Suite framed artwork (`position={[3.2, HOUSE_META.upperElevation + 1.65, 4.9]}`) floats above the bed rather than resting against a wall.
