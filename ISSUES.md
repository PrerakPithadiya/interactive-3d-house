# Tracked Issues

> Note: `gh` CLI is not installed in the local environment, so issues are logged here and should be migrated to GitHub Issues (`PrerakPithadiya/interactive-3d-house`) when `gh` is available.

## ISSUE-001: Fix Interior View camera leaving house, clipping walls/ceilings, and falling below floor

- **Labels:** `bug`
- **Severity:** `high`
- **Status:** `resolved` (fixed on branch `fix/interior-camera-bounds` and merged to `main`)

### Description
In `Interior` mode (`CameraRig.tsx` + `houseModel.ts`), orbiting and zooming with the mouse uses an unconstrained `OrbitControls` boom arm (`3.1 m – 6.0 m`) centered on distant targets near perimeter walls, with `minPolarAngle = 0`, `maxPolarAngle = Math.PI * 0.72`, `enablePan = true`, and no room/floor/wall boundary containment. Additionally, several `ROOM_VIEW_PRESETS` spawn inside furniture (`bedroom1` inside `f-wardrobe1`, `master` at the edge of `f-wardrobe-m`) or behind sheer curtains (`balcony` inside Master Suite facing `uw-arch-french` curtains).

### Steps to Reproduce
1. Open the app (`npm run dev`) and switch to **Interior** mode.
2. Select **Living room** or **Entry foyer**.
3. Drag the mouse left, right, up, or down across the canvas, right-drag to pan, or scroll out with the mouse wheel.
4. Also inspect **Bedroom 1**, **Master Suite**, and **Arch Balcony** presets.

### Expected vs Actual Behavior
- **Expected:** Camera stays strictly inside the interior of the active room/floor at eye level, rotates smoothly 360° without wall/furniture obstruction, zooms optically via FOV without backing out through walls, and never falls below floor level, rises into the upper floor/roof, or shows exterior walls from outside.
- **Actual:** Camera swings behind interior walls (obstructing view), passes outside exterior walls (showing exterior facade & bougainvillea), dips below `y = 0` (showing floor underside and yard), and punches above `y = 3.10 m` into the upper floor / ceiling slab.

### Environment
- OS: Windows
- Node: v22.21.0
- Stack: React 19, Three.js (`@react-three/fiber`, `@react-three/drei`), Vite 8, TypeScript 7

### Evidence
- User-provided screenshots (6 views showing Entry foyer wall/wardrobe occlusion, Living room floor/ceiling clipping, bougainvillea exterior clipping, west exterior facade, and sub-floor view).
- Live browser verification on `http://localhost:5173` confirmed reproduction across `Living room`, `Bedroom 1`, `Master Suite`, `Arch Balcony`, and `Kitchen & Dining`.

### Suspected Cause / Fix
- Replace long-arm external `OrbitControls` in `Interior` mode with an in-room eye-level pivot (`0.08 m`), optical FOV zoom (`50%–220%` mapped to `68°–20°`), `enablePan = false`, bounded polar angles, safe preset arrival transitions, per-room 3D containment bounds (`interiorCamera.ts`), and unobstructed preset coordinates in `houseModel.ts`.
