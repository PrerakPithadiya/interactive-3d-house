# Tracked Issues

> Note: `gh` CLI is not installed in the local environment, so issues are logged here and should be migrated to GitHub Issues (`PrerakPithadiya/interactive-3d-house`) when `gh` is available.

## ISSUE-001: Fix Interior View camera leaving house, clipping walls/ceilings, and falling below floor

- **Labels:** `bug`
- **Severity:** `high`
- **Status:** `resolved` (fixed on branch `fix/interior-camera-bounds` and merged to `main`; expanded in subsequent passes)

### Description
In `Interior` mode (`CameraRig.tsx` + `houseModel.ts`), orbiting and zooming with the mouse previously used an unconstrained `OrbitControls` boom arm (`3.1 m – 6.0 m`) centered on distant targets near perimeter walls, with `minPolarAngle = 0`, `maxPolarAngle = Math.PI * 0.72`, `enablePan = true`, and no room/floor/wall boundary containment. Several `ROOM_VIEW_PRESETS` also spawned inside furniture or behind sheer curtains.

### Resolution
- Replaced long-arm external `OrbitControls` in `Interior` mode with an in-room eye-level pivot (`0.08 m`), continuous optical FOV zoom (`86°–20°` mapped across `50%–220%` with horizontal/vertical aspect-ratio compensation for portrait and ultrawide screens), `enablePan = false`, bounded polar angles, safe preset arrival transitions, per-room 3D containment bounds (`interiorCamera.ts`), and unobstructed preset coordinates in `houseModel.ts`.
- Verified with `12/12` passing unit tests in `tests/interiorCamera.test.ts` (`npm test`).

## ISSUE-002: Historical scene-geometry follow-ups (`BuildingStructure.tsx` & `Foliage3D.tsx`)

- **Labels:** `bug`, `geometry`
- **Severity:** `medium`
- **Status:** `resolved`

### Description
Three follow-up geometry items were logged after the initial camera fix:
1. Ground floor central hallway/stairwell slab gap letting exterior lawn show in Entry foyer foreground (`BuildingStructure.tsx`).
2. Exterior perimeter planters near west/east walls extending leaves through exterior stucco walls (`Foliage3D.tsx`).
3. Master Suite framed artwork floating above the bed instead of resting flat on a wall (`BuildingStructure.tsx`).

### Resolution
- Added continuous ground floor base slabs (`x: 0.6..11.4`) inside exterior walls in `BuildingStructure.tsx`.
- Mounted the Master Suite minimalist framed artwork flat on the Master Suite east wall (`x = 5.1`, `z = 6.75`, `rotation = [0, -Math.PI / 2, 0]`).
- Repositioned perimeter `TropicalPlanter` placements in `Foliage3D.tsx` onto exterior perimeter paths/beds clear of `gw-left` and `gw-right` walls.

## ISSUE-052: `THREE.Clock` deprecation warning on 3D `<Canvas>` mount

- **Labels:** `upstream`, `wontfix-local`
- **Severity:** `low`
- **Status:** `known-upstream`

### Description
Opening any 3D view (`3D`, `Interior`, `Exterior`, `Walk`) emits a `THREE.Clock: This module has been deprecated` console warning from Three.js (`^0.187.0`).

### Root Cause
Verified across `src/` and `node_modules/@react-three/fiber`: zero application files reference `THREE.Clock`. The warning originates inside upstream `@react-three/fiber` (`^9.8.2`) store initialization (`new THREE.Clock()`), which occurs when `<Canvas>` mounts. No local code change is required; resolved once `@react-three/fiber` migrates its internal loop clock.
