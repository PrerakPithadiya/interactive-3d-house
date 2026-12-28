# Casa Terracotta — Interactive 2D/3D Architectural House

An interactive architectural visualization web application built with **React 19**, **TypeScript**, **Vite**, **Three.js (`@react-three/fiber` & `@react-three/drei`)**, and **Tailwind CSS**, driven by a single unified architectural data model (`src/data/houseModel.ts`).

## Features

- **`Plan` (2D CAD Floorplan):** Precision vector SVG blueprint with `Ground` and `Upper` floor tabs, outer & inner metric dimension chains, wall thicknesses, door swing arcs, window glazing symbols, furniture blocks, `0–3 m` scale bar, north compass rose, `Furniture` & `Dimensions` toggles, pan/zoom, and fullscreen.
- **`3D` (Full Residence & Cutaway):** Interactive 3D architectural view with `Full Residence`, `Ground Cutaway`, and `Upper Cutaway` modes, `Furniture` toggle, PBR materials, atmospheric sky & HDRI lighting, GTAO ambient occlusion, **Time of day** slider, and orbit/zoom controls.
- **`Interior` (Architectural Views):** Curated eye-level interior camera presets (*Living room*, *Entry foyer*, *Kitchen & Dining*, *Bedroom 1*, *Master Suite*, *Arch Balcony*, *Bedroom 3*) with per-room 3D boundary containment, wall/floor/ceiling clamping, in-room 360° pivot orbit, and optical FOV zoom.
- **`Exterior` (3D Residence & Site):** Street-level architectural showcase with quick **Front / Left Side / Right Side / Back Side** angle presets featuring an espresso-shingled pitched gable roof with charcoal rake trim, sculptural oval-arch front balcony, cantilevered vertical teak-clad left bay, continuous rain-hood sunshades, curved front & back terracotta brick corners, sweeping curved carport canopy with angled V-columns, recessed rear covered porch (terracotta steps, outdoor sink, split-AC units) & rear upper balcony, permeable grass-grid pavers, detailed 4x4 SUV & adventure motorcycle, cascading bougainvillea, and pinnate tropical palms.
- **`Walk` (First-Person Walkthrough):** Eye-level exploration with `WASD` + drag-to-look (`Esc` to exit), on-screen virtual thumbstick, `Fog` toggle, **Time of day** slider, `Go to` room-jump menu, and wall/doorway collision detection.

## Project Structure

- `src/data/houseModel.ts` — Unified 2D/3D architectural floor plan, walls, openings, furniture, and camera presets
- `src/components/PlanView2D.tsx` — 2D vector CAD floorplan renderer
- `src/components/HouseScene3D.tsx` — Three.js Canvas, lighting rig, and view orchestration
- `src/components/three/ExteriorArchitecture.tsx` — Unified exterior shell, roofs, carport canopy, driveway, and boundary walls
- `src/components/three/BuildingStructure.tsx` — Walls, multi-bay teak frames, sheer curtains, floors, and staircase
- `src/components/three/Furniture3D.tsx` — Multi-part interior furniture and fixtures
- `src/components/three/Foliage3D.tsx` — Procedural pinnate coconut palms with coconut clusters, banana/bird-of-paradise plants, normal-mapped broad-leaf planters, instanced bougainvillea, 2,400+ instanced 3D grass blades, and river pebble beds
- `src/components/three/Vehicles3D.tsx` — Multi-part off-road 4x4 SUV and adventure motorcycle with clearcoat paint and optical glass
- `src/components/three/SceneEnvironment.tsx` — Custom GLSL volumetric cumulus cloud & atmospheric sky dome, multi-ring HDRI Lightformers, GTAO ambient occlusion, bloom, SMAA anti-aliasing, and DSLR micro-clarity + split-tone photographic finish post-processing
- `src/components/three/shaders.ts` — Custom Three.js `onBeforeCompile` world-space stucco weathering, brick kiln-variation, and anti-tiling lawn shaders
- `src/components/three/materials.ts` — Multi-channel procedural PBR texture & Sobel tangent-space normal map generator (diffuse, normal, bump, roughness) for architecture and foliage
- `src/components/three/CameraRig.tsx` — Orbit, preset transitions, interior containment/FOV zoom, and collision-aware first-person walk controls
- `src/components/three/interiorCamera.ts` — Per-room 3D interior containment bounds, wall/furniture clearance checks, and optical FOV zoom math
- `tests/interiorCamera.test.ts` — Node test suite verifying interior preset clearances, 360° orbit containment, and floor/ceiling clamping

## Getting Started

```bash
npm install
npm run dev
```

Run tests, typecheck, lint, and build for production:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
