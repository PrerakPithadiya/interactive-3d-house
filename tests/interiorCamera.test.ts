import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DIMENSION_CHAINS,
  FURNITURE,
  HOUSE_META,
  ROOMS,
  ROOM_VIEW_PRESETS,
  STAIRS,
  WALLS,
  type FurnitureDef,
  type RoomDef,
} from '../src/data/houseModel.ts';
import {
  INTERIOR_ABSOLUTE_MAX_VFOV,
  INTERIOR_ABSOLUTE_MIN_VFOV,
  INTERIOR_DEFAULT_FOV,
  INTERIOR_MAX_FOV,
  INTERIOR_MAX_HFOV,
  INTERIOR_MAX_POLAR_ANGLE,
  INTERIOR_MIN_FOV,
  INTERIOR_MIN_HFOV,
  INTERIOR_MIN_POLAR_ANGLE,
  INTERIOR_PIVOT_DISTANCE,
  INTERIOR_REFERENCE_ASPECT,
  INTERIOR_ROTATE_SPEED,
  INTERIOR_ZOOM_MAX,
  INTERIOR_ZOOM_MIN,
  clampInteriorFloatZoom,
  clampInteriorZoom,
  clampPlanPointToInteriorZone,
  clampWorldPointToInteriorZone,
  collidesInWalkMode,
  computeHorizontalFovDeg,
  doesPlanSegmentCrossWall,
  getInteriorPresetCameraPose,
  getInteriorRoomZone,
  interiorZoomToFov,
  isPlanPointInsideInteriorZone,
  normalizeWheelDeltaY,
  pointInSolidFurniture,
  resolveSafeWalkSpawn,
} from '../src/components/three/interiorCamera.ts';

function computeSphericalOrbitPoint(
  target: [number, number, number],
  radius: number,
  polarAngle: number,
  azimuthAngle: number
): [number, number, number] {
  const sinPhiRadius = Math.sin(polarAngle) * radius;
  return [
    target[0] + sinPhiRadius * Math.sin(azimuthAngle),
    target[1] + radius * Math.cos(polarAngle),
    target[2] + sinPhiRadius * Math.cos(azimuthAngle),
  ];
}

type Point2D = [number, number];

function getRoomPolygon(room: RoomDef): Point2D[] {
  if (room.polygon && room.polygon.length >= 3) {
    return room.polygon;
  }
  return [
    [room.x, room.z],
    [room.x + room.width, room.z],
    [room.x + room.width, room.z + room.depth],
    [room.x, room.z + room.depth],
  ];
}

function signedPolygonArea(poly: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    sum += x1 * z2 - x2 * z1;
  }
  return sum / 2;
}

function ensureCCW(poly: Point2D[]): Point2D[] {
  return signedPolygonArea(poly) >= 0 ? [...poly] : [...poly].reverse();
}

function pointInTriangle(p: Point2D, a: Point2D, b: Point2D, c: Point2D): boolean {
  const cross = (o: Point2D, u: Point2D, v: Point2D) =>
    (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]);
  return cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9;
}

function triangulatePolygon(poly: Point2D[]): Array<[Point2D, Point2D, Point2D]> {
  const pts = ensureCCW(poly);
  const triangles: Array<[Point2D, Point2D, Point2D]> = [];
  let guard = 0;

  while (pts.length > 3 && guard++ < poly.length * poly.length) {
    let clipped = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const curr = pts[i];
      const next = pts[(i + 1) % pts.length];
      const cross =
        (curr[0] - prev[0]) * (next[1] - prev[1]) - (curr[1] - prev[1]) * (next[0] - prev[0]);
      if (cross <= 1e-9) continue;

      let containsOther = false;
      for (let j = 0; j < pts.length; j++) {
        if (j === (i - 1 + pts.length) % pts.length || j === i || j === (i + 1) % pts.length) {
          continue;
        }
        if (pointInTriangle(pts[j], prev, curr, next)) {
          containsOther = true;
          break;
        }
      }
      if (containsOther) continue;

      triangles.push([prev, curr, next]);
      pts.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }

  if (pts.length === 3) {
    triangles.push([pts[0], pts[1], pts[2]]);
  }
  return triangles;
}

function clipConvexPolygon(subject: Point2D[], clipper: Point2D[]): Point2D[] {
  let output = [...subject];
  for (let i = 0; i < clipper.length; i++) {
    if (output.length === 0) break;
    const a = clipper[i];
    const b = clipper[(i + 1) % clipper.length];
    const input = output;
    output = [];

    const isInside = (p: Point2D) =>
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9;

    const intersect = (s: Point2D, e: Point2D): Point2D => {
      const dcX = a[0] - b[0];
      const dcZ = a[1] - b[1];
      const dpX = s[0] - e[0];
      const dpZ = s[1] - e[1];
      const denom = dcX * dpZ - dcZ * dpX;
      if (Math.abs(denom) < 1e-12) return s;
      const n1 = a[0] * b[1] - a[1] * b[0];
      const n2 = s[0] * e[1] - s[1] * e[0];
      return [(n1 * dpX - n2 * dcX) / denom, (n1 * dpZ - n2 * dcZ) / denom];
    };

    let s = input[input.length - 1];
    for (const e of input) {
      if (isInside(e)) {
        if (!isInside(s)) output.push(intersect(s, e));
        output.push(e);
      } else if (isInside(s)) {
        output.push(intersect(s, e));
      }
      s = e;
    }
  }
  return output;
}

function polygonIntersectionArea(polyA: Point2D[], polyB: Point2D[]): number {
  const trisA = triangulatePolygon(polyA);
  const trisB = triangulatePolygon(polyB);
  let total = 0;
  for (const triA of trisA) {
    for (const triB of trisB) {
      const clipped = clipConvexPolygon(triA, triB);
      if (clipped.length >= 3) {
        total += Math.abs(signedPolygonArea(clipped));
      }
    }
  }
  return total;
}

function getFurnitureOBBCorners(item: FurnitureDef): Point2D[] {
  const c = Math.cos(item.rotationY);
  const s = Math.sin(item.rotationY);
  const hw = item.width / 2;
  const hd = item.depth / 2;
  return [
    [item.x + (-hw * c + hd * s), item.z + (-hw * s - hd * c)],
    [item.x + (hw * c + hd * s), item.z + (hw * s - hd * c)],
    [item.x + (hw * c - hd * s), item.z + (hw * s + hd * c)],
    [item.x + (-hw * c - hd * s), item.z + (-hw * s + hd * c)],
  ];
}

function getAABBFromPoints(points: Point2D[]): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function convexPolygonsOverlapSAT(polyA: Point2D[], polyB: Point2D[], margin = 1e-3): boolean {
  const polygons = [polyA, polyB];
  for (const poly of polygons) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const nx = -(p2[1] - p1[1]);
      const nz = p2[0] - p1[0];
      const len = Math.hypot(nx, nz);
      if (len < 1e-9) continue;
      const ux = nx / len;
      const uz = nz / len;

      let minA = Infinity;
      let maxA = -Infinity;
      for (const [x, z] of polyA) {
        const proj = x * ux + z * uz;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }

      let minB = Infinity;
      let maxB = -Infinity;
      for (const [x, z] of polyB) {
        const proj = x * ux + z * uz;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }

      if (maxA <= minB + margin || maxB <= minA + margin) {
        return false;
      }
    }
  }
  return true;
}

describe('Interior camera presets and containment invariants', () => {
  it('places every preset camera safely inside its room zone, clear of walls and solid furniture', () => {
    for (const preset of ROOM_VIEW_PRESETS) {
      const zone = getInteriorRoomZone(preset.id);
      const [px, py, pz] = preset.cameraPos;

      assert.equal(zone.floor, preset.floor, `${preset.id} zone floor should match preset floor`);
      assert.ok(
        isPlanPointInsideInteriorZone(px, py, pz, zone),
        `${preset.id} cameraPos [${px}, ${py}, ${pz}] must lie inside its safe interior zone`
      );
      assert.ok(
        !pointInSolidFurniture(px, py, pz, preset.floor, 0.2),
        `${preset.id} cameraPos [${px}, ${py}, ${pz}] must not collide with furniture`
      );

      // Initial sightline from cameraPos to cameraTarget must not pass through walls or curtains
      const [tx, , tz] = preset.cameraTarget;
      assert.ok(
        !doesPlanSegmentCrossWall(px, pz, tx, tz, preset.floor, 0.04),
        `${preset.id} initial sightline must not cross a wall or curtain opening`
      );
    }
  });

  it('uses an in-room pivot and polar bounds that prevent going below floor or into upper floor/roof', () => {
    assert.ok(
      INTERIOR_PIVOT_DISTANCE <= 0.25,
      `Interior orbit pivot (${INTERIOR_PIVOT_DISTANCE}m) must stay small enough for narrow rooms`
    );
    assert.ok(
      INTERIOR_MIN_POLAR_ANGLE >= Math.PI * 0.18,
      'minPolarAngle must prevent overhead ceiling/upper-floor flip'
    );
    assert.ok(
      INTERIOR_MAX_POLAR_ANGLE <= Math.PI * 0.8,
      'maxPolarAngle must prevent dipping below floor level'
    );

    const [ox, oy, oz] = HOUSE_META.centerOffset;
    for (const preset of ROOM_VIEW_PRESETS) {
      const pose = getInteriorPresetCameraPose(preset);
      const zone = getInteriorRoomZone(preset.id);
      const targetPlan: [number, number, number] = [
        pose.orbitTarget[0] - ox,
        pose.orbitTarget[1] - oy,
        pose.orbitTarget[2] - oz,
      ];

      const radius = Math.hypot(
        pose.cameraPos[0] - pose.orbitTarget[0],
        pose.cameraPos[1] - pose.orbitTarget[1],
        pose.cameraPos[2] - pose.orbitTarget[2]
      );

      assert.ok(
        radius <= 0.25,
        `${preset.id} pivot distance (${radius.toFixed(2)}m) must stay compact inside the room`
      );

      // Sweep full 360° azimuth and min..max polar angles to verify camera never escapes room,
      // never falls below floor, never enters another floor, and never crosses walls
      for (let a = 0; a < 16; a++) {
        const azimuth = (a / 16) * Math.PI * 2;
        for (const polar of [
          INTERIOR_MIN_POLAR_ANGLE,
          Math.PI * 0.5,
          INTERIOR_MAX_POLAR_ANGLE,
        ]) {
          const camPlan = computeSphericalOrbitPoint(targetPlan, radius, polar, azimuth);
          assert.ok(
            isPlanPointInsideInteriorZone(camPlan[0], camPlan[1], camPlan[2], zone),
            `${preset.id} orbit at az=${azimuth.toFixed(2)}, polar=${polar.toFixed(2)} escaped interior zone: [${camPlan.map((n) => n.toFixed(2)).join(', ')}]`
          );
          assert.ok(
            !doesPlanSegmentCrossWall(
              camPlan[0],
              camPlan[2],
              targetPlan[0],
              targetPlan[2],
              preset.floor,
              0.04
            ),
            `${preset.id} orbit at az=${azimuth.toFixed(2)} placed a wall between camera and pivot`
          );
        }
      }
    }
  });

  it('clamps extreme out-of-bounds, sub-floor, and upper-floor positions back inside the active room', () => {
    const [ox, oy, oz] = HOUSE_META.centerOffset;

    // Outside west exterior wall (Photo 3 & 4 scenario)
    const outsideWest = clampPlanPointToInteriorZone([-2.5, 1.65, 6.2], 'living');
    assert.ok(
      isPlanPointInsideInteriorZone(...outsideWest, getInteriorRoomZone('living')),
      'Outside west position must clamp inside living room'
    );

    // Below ground floor (Photo 5 scenario)
    const belowFloor = clampPlanPointToInteriorZone([2.5, -1.8, 6.2], 'living');
    assert.ok(belowFloor[1] >= 0.45, `Clamped Y (${belowFloor[1]}) must stay above ground floor`);

    // Above ground ceiling into Master Suite (Photo 2 & 6 scenario)
    const aboveGroundCeiling = clampPlanPointToInteriorZone([2.5, 4.9, 6.2], 'living');
    assert.ok(
      aboveGroundCeiling[1] <= 2.85,
      `Living room clamped Y (${aboveGroundCeiling[1]}) must stay below upper floor slab`
    );

    // Upper floor Master Suite clamped below upper floor & above roof
    const belowUpperFloor = clampPlanPointToInteriorZone([2.9, 1.5, 5.2], 'master');
    assert.ok(
      belowUpperFloor[1] >= HOUSE_META.upperElevation + 0.4,
      'Master Suite clamped Y must stay above upper floor surface'
    );

    const aboveRoof = clampPlanPointToInteriorZone([2.9, 8.2, 5.2], 'master');
    assert.ok(
      aboveRoof[1] <= HOUSE_META.upperElevation + HOUSE_META.upperHeight - 0.3,
      'Master Suite clamped Y must stay below upper ceiling'
    );

    // Bedroom 3 curved brick corner clamp at (9.85, 5.45)
    const cornerOutside = clampPlanPointToInteriorZone([10.95, 4.95, 6.55], 'bedroom3');
    assert.ok(
      isPlanPointInsideInteriorZone(...cornerOutside, getInteriorRoomZone('bedroom3')),
      'Curved brick corner overshoot in Bedroom 3 must clamp inside curved room boundary'
    );

    // World coordinate helper keeps offset synchronized
    const clampedWorld = clampWorldPointToInteriorZone(
      [-5.0 + ox, -2.0 + oy, 20.0 + oz],
      'entry'
    );
    assert.ok(
      isPlanPointInsideInteriorZone(
        clampedWorld[0] - ox,
        clampedWorld[1] - oy,
        clampedWorld[2] - oz,
        getInteriorRoomZone('entry')
      )
    );
  });

  it('maps zoom percentage to valid optical FOV without altering camera position', () => {
    assert.equal(clampInteriorZoom(10), 50);
    assert.equal(clampInteriorZoom(400), 220);

    const fovDefault = interiorZoomToFov(100);
    const fovOut = interiorZoomToFov(50);
    const fovIn = interiorZoomToFov(220);

    assert.equal(fovDefault, INTERIOR_DEFAULT_FOV);
    assert.ok(
      fovOut > fovDefault && fovOut <= INTERIOR_MAX_FOV,
      `Zoom out FOV (${fovOut}) should widen cleanly within max (${INTERIOR_MAX_FOV})`
    );
    assert.ok(
      fovIn < fovDefault && fovIn >= INTERIOR_MIN_FOV,
      `Zoom in FOV (${fovIn}) should narrow cleanly within min (${INTERIOR_MIN_FOV})`
    );
  });

  it('places arrivalStartPos strictly inside the destination room so transitions never fly through walls', () => {
    for (const preset of ROOM_VIEW_PRESETS) {
      const [ox, oy, oz] = HOUSE_META.centerOffset;
      const pose = getInteriorPresetCameraPose(preset);
      const zone = getInteriorRoomZone(preset.id);
      const startPlan: [number, number, number] = [
        pose.arrivalStartPos[0] - ox,
        pose.arrivalStartPos[1] - oy,
        pose.arrivalStartPos[2] - oz,
      ];
      assert.ok(
        isPlanPointInsideInteriorZone(...startPlan, zone),
        `${preset.id} arrivalStartPos must already be inside destination room bounds`
      );
    }
  });

  it('uses negative interior rotateSpeed so view moves with cursor drag and centers rooms clear of walls', () => {
    assert.ok(
      INTERIOR_ROTATE_SPEED < 0,
      `INTERIOR_ROTATE_SPEED (${INTERIOR_ROTATE_SPEED}) must be negative for inside-out 360° orbit so dragging right/up moves the view right/up`
    );

    const pointToSegmentDist = (
      px: number,
      pz: number,
      x1: number,
      z1: number,
      x2: number,
      z2: number
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-8) return Math.hypot(px - x1, pz - z1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
      return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
    };

    for (const preset of ROOM_VIEW_PRESETS) {
      const [px, , pz] = preset.cameraPos;
      const minRequiredWallClearance = preset.id === 'balcony' ? 0.45 : 1.2;

      let minWallDist = Infinity;
      for (const w of WALLS) {
        if (w.floor !== preset.floor) continue;
        const d = pointToSegmentDist(px, pz, w.x1, w.z1, w.x2, w.z2);
        if (d < minWallDist) minWallDist = d;
      }

      assert.ok(
        minWallDist >= minRequiredWallClearance,
        `${preset.id} cameraPos [${px}, ${pz}] is too close to a wall (${minWallDist.toFixed(2)}m < ${minRequiredWallClearance}m)`
      );

      for (const item of FURNITURE) {
        if (item.floor !== preset.floor || item.height <= 1.2 || item.type === 'suv') continue;
        const dx = px - item.x;
        const dz = pz - item.z;
        const c = Math.cos(-item.rotationY);
        const s = Math.sin(-item.rotationY);
        const lx = Math.abs(dx * c - dz * s) - item.width / 2;
        const lz = Math.abs(dx * s + dz * c) - item.depth / 2;
        const boxDist = Math.hypot(Math.max(0, lx), Math.max(0, lz));
        assert.ok(
          boxDist >= 0.7,
          `${preset.id} cameraPos is too close to tall object ${item.id} (${boxDist.toFixed(2)}m)`
        );
      }
    }
  });

  it('keeps every furniture and plant item clear of walls edge-to-edge and free of same-floor AABB overlaps', () => {
    const pointToSegmentDist = (
      px: number,
      pz: number,
      x1: number,
      z1: number,
      x2: number,
      z2: number
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-8) return Math.hypot(px - x1, pz - z1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
      return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
    };

    const solidItems = FURNITURE.filter(
      (item) => item.type !== 'suv' && item.type !== 'rug' && item.type !== 'patio-table'
    );

    // Full edge-to-edge wall collision check (SAT against full oriented footprints + plant canopy clearance)
    for (const item of solidItems) {
      if (item.type === 'plant') {
        const plantScale = item.id.startsWith('f-plant-bal') ? 0.36 : 0.54;
        const maxLeafRadius = 0.91 * plantScale;
        for (const w of WALLS) {
          if (w.floor !== item.floor) continue;
          const d = pointToSegmentDist(item.x, item.z, w.x1, w.z1, w.x2, w.z2) - w.thickness / 2;
          assert.ok(
            d >= maxLeafRadius,
            `Plant ${item.id} (${d.toFixed(2)}m from ${w.id}) clips into wall (leaf reach ${maxLeafRadius.toFixed(2)}m)`
          );
        }
        continue;
      }

      const itemPoly = getFurnitureOBBCorners(item);
      for (const w of WALLS) {
        if (w.floor !== item.floor) continue;
        const dx = w.x2 - w.x1;
        const dz = w.z2 - w.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.001) continue;
        const nx = (-dz / len) * (w.thickness / 2);
        const nz = (dx / len) * (w.thickness / 2);
        const wallPoly: Point2D[] = [
          [w.x1 + nx, w.z1 + nz],
          [w.x2 + nx, w.z2 + nz],
          [w.x2 - nx, w.z2 - nz],
          [w.x1 - nx, w.z1 - nz],
        ];
        assert.ok(
          !convexPolygonsOverlapSAT(itemPoly, wallPoly, 1e-3),
          `Furniture ${item.id} footprint intersects wall ${w.id}`
        );
      }
    }

    // Same-floor solid furniture AABB non-overlap check
    for (let i = 0; i < solidItems.length; i++) {
      const a = solidItems[i];
      const boxA = getAABBFromPoints(getFurnitureOBBCorners(a));
      for (let j = i + 1; j < solidItems.length; j++) {
        const b = solidItems[j];
        if (a.floor !== b.floor) continue;
        const boxB = getAABBFromPoints(getFurnitureOBBCorners(b));
        const overlapX = Math.min(boxA.maxX, boxB.maxX) - Math.max(boxA.minX, boxB.minX);
        const overlapZ = Math.min(boxA.maxZ, boxB.maxZ) - Math.max(boxA.minZ, boxB.minZ);
        assert.ok(
          overlapX <= 1e-3 || overlapZ <= 1e-3,
          `Solid furniture AABBs overlap on ${a.floor}: ${a.id} and ${b.id} (overlap ${overlapX.toFixed(3)}m × ${overlapZ.toFixed(3)}m)`
        );
      }
    }
  });

  it('keeps all Walk preset spawns clear and blocks solid furniture, stairwell void, and balcony/terrace drop-offs', () => {
    for (const preset of ROOM_VIEW_PRESETS) {
      const [wx, wy, wz] = preset.walkPos;
      assert.ok(
        !collidesInWalkMode(wx, wz, wy),
        `${preset.id} walkPos [${wx}, ${wy}, ${wz}] must be collision-free`
      );
      const safe = resolveSafeWalkSpawn(preset);
      assert.ok(
        !collidesInWalkMode(safe[0], safe[2], safe[1]),
        `${preset.id} resolveSafeWalkSpawn must be collision-free`
      );
    }

    // Solid furniture must block walking
    for (const furnitureId of [
      'f-wardrobe1',
      'f-bed1',
      'f-sofa-l',
      'f-kitchen-island',
      'f-bed-master',
      'f-bed3',
      'f-suv',
    ]) {
      const item = FURNITURE.find((f) => f.id === furnitureId);
      assert.ok(item, `Missing expected furniture item ${furnitureId}`);
      const walkY = item.floor === 'upper' ? 4.95 : 1.65;
      assert.ok(
        collidesInWalkMode(item.x, item.z, walkY),
        `Walk mode must collide with solid furniture ${furnitureId}`
      );
    }

    // Open upper stairwell void (x: 0.6..2.4, z: -0.8..2.6) must be blocked
    assert.ok(
      collidesInWalkMode(1.5, 0.9, 4.95),
      'Walk mode must block walking across upper stairwell void center'
    );
    assert.ok(
      collidesInWalkMode(0.8, -0.5, 4.95),
      'Walk mode must block walking into upper stairwell void'
    );

    // Upper balcony and terrace drop-offs must be blocked while decks remain walkable
    assert.ok(!collidesInWalkMode(2.9, 8.65, 4.95), 'Arch Balcony deck must remain walkable');
    assert.ok(
      collidesInWalkMode(2.9, 9.1, 4.95),
      'Walk mode must block walking off Arch Balcony past z=9.05 railing'
    );
    assert.ok(!collidesInWalkMode(2.9, -5.5, 4.95), 'Back Balcony deck must remain walkable');
    assert.ok(
      collidesInWalkMode(2.9, -6.35, 4.95),
      'Walk mode must block walking off Back Balcony past rear railing'
    );
    assert.ok(!collidesInWalkMode(8.0, 7.2, 4.95), 'Upper Terrace deck must remain walkable');
    assert.ok(
      collidesInWalkMode(8.0, 8.1, 4.95),
      'Walk mode must block walking off Upper Terrace front parapet'
    );
    assert.ok(
      collidesInWalkMode(10.95, 7.2, 4.95),
      'Walk mode must block walking off Upper Terrace east edge'
    );
  });

  it('normalizes wheel deltaMode units and maps interiorZoomToFov monotonically across [50, 220]', () => {
    assert.equal(normalizeWheelDeltaY(-2, 0), -2, 'DOM_DELTA_PIXEL preserves pixel delta');
    assert.equal(normalizeWheelDeltaY(3, 1), 48, 'DOM_DELTA_LINE scales by 16px per line');
    assert.equal(normalizeWheelDeltaY(1, 2), 400, 'DOM_DELTA_PAGE scales by 400px per page');

    // Fine trackpad ticks (|deltaY| <= 4) accumulate cleanly in float zoom
    let floatZoom = 100;
    for (let i = 0; i < 10; i++) {
      floatZoom = clampInteriorFloatZoom(floatZoom - normalizeWheelDeltaY(-2, 0) * 0.12);
    }
    assert.ok(floatZoom > 102, 'Small trackpad wheel ticks must accumulate without rounding loss');

    assert.equal(interiorZoomToFov(INTERIOR_ZOOM_MIN), INTERIOR_MAX_FOV);
    assert.equal(interiorZoomToFov(100), INTERIOR_DEFAULT_FOV);
    assert.equal(interiorZoomToFov(INTERIOR_ZOOM_MAX), INTERIOR_MIN_FOV);

    let prevFov = Infinity;
    for (let z = INTERIOR_ZOOM_MIN; z <= INTERIOR_ZOOM_MAX; z++) {
      const fov = interiorZoomToFov(z);
      assert.ok(
        fov < prevFov,
        `interiorZoomToFov(${z})=${fov.toFixed(4)} must strictly decrease (no plateau vs ${prevFov.toFixed(4)})`
      );
      prevFov = fov;
    }
  });

  it('maintains houseModel spatial integrity: no interior partitions bisecting exterior openings and Bath 2 unoccluded', () => {
    for (const ext of WALLS) {
      if (ext.material === 'interior' || !ext.openings?.length) continue;
      const edx = ext.x2 - ext.x1;
      const edz = ext.z2 - ext.z1;
      const elen = Math.hypot(edx, edz);
      if (elen < 0.001) continue;
      const eux = edx / elen;
      const euz = edz / elen;

      for (const op of ext.openings) {
        for (const part of WALLS) {
          if (part.material !== 'interior' || part.floor !== ext.floor) continue;
          const rel1x = part.x1 - ext.x1;
          const rel1z = part.z1 - ext.z1;
          const rel2x = part.x2 - ext.x1;
          const rel2z = part.z2 - ext.z1;
          const u1 = rel1x * eux + rel1z * euz;
          const s1 = -rel1x * euz + rel1z * eux;
          const u2 = rel2x * eux + rel2z * euz;
          const s2 = -rel2x * euz + rel2z * eux;

          const opStart = op.offset - part.thickness / 2;
          const opEnd = op.offset + op.width + part.thickness / 2;
          const endpointInsideOpening =
            (Math.abs(s1) <= ext.thickness / 2 + 0.05 && u1 > opStart && u1 < opEnd) ||
            (Math.abs(s2) <= ext.thickness / 2 + 0.05 && u2 > opStart && u2 < opEnd);

          assert.ok(
            !endpointInsideOpening,
            `Interior partition ${part.id} abuts exterior opening ${ext.id}/${op.id}`
          );

          if (s1 * s2 < 0) {
            const t = Math.abs(s1) / (Math.abs(s1) + Math.abs(s2));
            const uCross = u1 + t * (u2 - u1);
            assert.ok(
              uCross <= opStart || uCross >= opEnd,
              `Interior partition ${part.id} bisects exterior opening ${ext.id}/${op.id} at u=${uCross.toFixed(2)}`
            );
          }
        }
      }
    }

    const uBed3Idx = ROOMS.findIndex((r) => r.id === 'u-bed3');
    const uBathSharedIdx = ROOMS.findIndex((r) => r.id === 'u-bath-shared');
    assert.ok(uBed3Idx >= 0 && uBathSharedIdx >= 0, 'u-bed3 and u-bath-shared must exist');
    assert.ok(
      uBathSharedIdx > uBed3Idx,
      'u-bath-shared must be ordered after u-bed3 so Bath 2 is not occluded'
    );
    const uBed3 = ROOMS[uBed3Idx];
    assert.ok(
      Array.isArray(uBed3.polygon) && uBed3.polygon.length >= 6,
      'u-bed3 must define an L-shaped polygon excluding u-bath-shared'
    );
    assert.ok(
      typeof uBed3.areaOverride === 'number' && uBed3.areaOverride < uBed3.width * uBed3.depth,
      'u-bed3 must define areaOverride excluding u-bath-shared'
    );
  });

  it('enforces full houseModel.ts schema invariants for ROOMS, WALLS, STAIRS, and DIMENSION_CHAINS', () => {
    // 1. ROOMS: positive dimensions, unique IDs, non-overlapping floor polygons, and accurate areaOverride
    const roomIds = new Set<string>();
    for (const room of ROOMS) {
      assert.ok(!roomIds.has(room.id), `Duplicate room id: ${room.id}`);
      roomIds.add(room.id);
      assert.ok(room.width > 0 && room.depth > 0, `Room ${room.id} must have positive width and depth`);

      const poly = getRoomPolygon(room);
      const polyArea = Math.abs(signedPolygonArea(poly));
      assert.ok(polyArea > 0, `Room ${room.id} polygon must have positive area`);

      if (typeof room.areaOverride === 'number') {
        assert.ok(
          Math.abs(polyArea - room.areaOverride) <= 0.1,
          `Room ${room.id} areaOverride (${room.areaOverride}) must match polygon area (${polyArea.toFixed(3)}) within 0.1 m²`
        );
      }
    }

    for (const floor of ['ground', 'upper'] as const) {
      const floorRooms = ROOMS.filter((r) => r.floor === floor);
      for (let i = 0; i < floorRooms.length; i++) {
        const polyA = getRoomPolygon(floorRooms[i]);
        for (let j = i + 1; j < floorRooms.length; j++) {
          const polyB = getRoomPolygon(floorRooms[j]);
          const overlap = polygonIntersectionArea(polyA, polyB);
          assert.ok(
            overlap < 1e-4,
            `${floor} rooms ${floorRooms[i].id} and ${floorRooms[j].id} overlap by ${overlap.toFixed(4)} m²`
          );
        }
      }
    }

    const uBed3 = ROOMS.find((r) => r.id === 'u-bed3');
    const uBathShared = ROOMS.find((r) => r.id === 'u-bath-shared');
    if (!uBed3 || !uBathShared) {
      assert.fail('u-bed3 and u-bath-shared must exist');
    }
    const expectedNetBed3Area = uBed3.width * uBed3.depth - uBathShared.width * uBathShared.depth;
    assert.ok(
      Math.abs(Math.abs(signedPolygonArea(getRoomPolygon(uBed3))) - expectedNetBed3Area) <= 0.1,
      'u-bed3.polygon area must equal bounding box minus u-bath-shared within 0.1 m²'
    );

    // 2. WALLS: non-zero length and valid openings strictly within (0, wallLength)
    const wallIds = new Set<string>();
    for (const wall of WALLS) {
      assert.ok(!wallIds.has(wall.id), `Duplicate wall id: ${wall.id}`);
      wallIds.add(wall.id);
      const len = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1);
      assert.ok(len > 0.01, `Wall ${wall.id} must have non-zero length (got ${len})`);
      assert.ok(wall.thickness > 0 && wall.height > 0, `Wall ${wall.id} must have positive thickness and height`);

      for (const op of wall.openings ?? []) {
        assert.ok(op.width > 0, `Opening ${wall.id}/${op.id} width must be > 0`);
        assert.ok(op.height > 0, `Opening ${wall.id}/${op.id} height must be > 0`);
        assert.ok(
          op.offset > 0 && op.offset + op.width < len,
          `Opening ${wall.id}/${op.id} [${op.offset}, ${op.offset + op.width}] must lie strictly within (0, ${len.toFixed(2)})`
        );
        assert.ok(op.sillHeight >= 0, `Opening ${wall.id}/${op.id} sillHeight must be >= 0`);
        assert.ok(
          op.sillHeight + op.height <= wall.height,
          `Opening ${wall.id}/${op.id} top (${op.sillHeight + op.height}) must not exceed wall height (${wall.height})`
        );
      }
    }

    // 3. STAIRS: align with u-hall and gw-stair-open
    const stairMain = STAIRS.find((s) => s.id === 'stair-main');
    const stairVoid = STAIRS.find((s) => s.id === 'stair-upper-void');
    const uHall = ROOMS.find((r) => r.id === 'u-hall');
    const gwIntStair = WALLS.find((w) => w.id === 'gw-int-stair');
    const gwStairOpen = gwIntStair?.openings?.find((op) => op.id === 'gw-stair-open');
    if (!stairMain || !stairVoid || !uHall || !gwIntStair || !gwStairOpen) {
      assert.fail('stair-main, stair-upper-void, u-hall, gw-int-stair, and gw-stair-open must exist');
    }

    for (const stair of STAIRS) {
      assert.ok(stair.width > 0 && stair.depth > 0 && stair.steps > 0, `Stair ${stair.id} must have positive dimensions`);
    }
    assert.equal(stairMain.x, stairVoid.x);
    assert.equal(stairMain.z, stairVoid.z);
    assert.equal(stairMain.width, stairVoid.width);
    assert.equal(stairMain.depth, stairVoid.depth);
    assert.equal(stairMain.z, uHall.z, 'Stair Z start must align with u-hall');
    assert.equal(stairMain.depth, uHall.depth, 'Stair depth must align with u-hall depth');
    assert.ok(stairMain.x + stairMain.width <= uHall.x, 'Stair east edge must not intrude into u-hall');
    assert.equal(gwIntStair.x1, stairMain.x + stairMain.width, 'gw-int-stair must sit along stair east edge');
    assert.equal(gwIntStair.x2, stairMain.x + stairMain.width);

    const openZStart = gwIntStair.z1 + gwStairOpen.offset;
    const openZEnd = openZStart + gwStairOpen.width;
    assert.ok(
      openZStart >= stairMain.z &&
        openZStart < stairMain.z + stairMain.depth &&
        openZEnd >= stairMain.z + stairMain.depth,
      `gw-stair-open [${openZStart}, ${openZEnd}] must connect stair landing to ground hall`
    );

    // 4. DIMENSION_CHAINS: strictly ascending ticks matching totalSpan
    for (const chain of DIMENSION_CHAINS) {
      assert.ok(chain.ticks.length >= 2, `Dimension chain ${chain.id} must have at least 2 ticks`);
      for (let i = 1; i < chain.ticks.length; i++) {
        assert.ok(
          chain.ticks[i] > chain.ticks[i - 1],
          `Dimension chain ${chain.id} ticks must be strictly ascending (${chain.ticks[i - 1]} >= ${chain.ticks[i]})`
        );
      }
      if (chain.totalSpan) {
        assert.ok(chain.totalSpan[0] < chain.totalSpan[1], `Dimension chain ${chain.id} totalSpan must be ascending`);
        assert.ok(
          Math.abs(chain.totalSpan[0] - chain.ticks[0]) < 1e-6 &&
            Math.abs(chain.totalSpan[1] - chain.ticks[chain.ticks.length - 1]) < 1e-6,
          `Dimension chain ${chain.id} totalSpan [${chain.totalSpan.join(', ')}] must match ticks [${chain.ticks[0]}, ${chain.ticks[chain.ticks.length - 1]}]`
        );
      }
    }
  });

  it('compensates FOV across portrait (390/844), 16/9, and ultrawide (32/9) aspects and preserves balcony clearance', () => {
    const portraitAspect = 390 / 844;
    const standardAspect = 16 / 9;
    const ultrawideAspect = 32 / 9;

    assert.equal(standardAspect, INTERIOR_REFERENCE_ASPECT);
    assert.ok(
      interiorZoomToFov(100, portraitAspect) > interiorZoomToFov(100, standardAspect),
      'Portrait aspect must widen vertical FOV relative to 16/9 at 100% zoom'
    );
    assert.ok(
      interiorZoomToFov(100, ultrawideAspect) < interiorZoomToFov(100, standardAspect),
      'Ultrawide aspect must narrow vertical FOV relative to 16/9 at 100% zoom'
    );

    assert.equal(interiorZoomToFov(INTERIOR_ZOOM_MIN, standardAspect), INTERIOR_MAX_FOV);
    assert.equal(interiorZoomToFov(100, standardAspect), INTERIOR_DEFAULT_FOV);
    assert.equal(interiorZoomToFov(INTERIOR_ZOOM_MAX, standardAspect), INTERIOR_MIN_FOV);

    for (const aspect of [portraitAspect, standardAspect, ultrawideAspect]) {
      let prevVfov = Infinity;
      let prevHfov = Infinity;
      for (let z = INTERIOR_ZOOM_MIN; z <= INTERIOR_ZOOM_MAX; z++) {
        const vfov = interiorZoomToFov(z, aspect);
        const hfov = computeHorizontalFovDeg(vfov, aspect);
        const expectedHfov =
          (2 * Math.atan(aspect * Math.tan(((vfov / 2) * Math.PI) / 180)) * 180) / Math.PI;

        assert.ok(
          Math.abs(hfov - expectedHfov) < 1e-6,
          `computeHorizontalFovDeg(${vfov}, ${aspect}) mismatch: ${hfov} vs ${expectedHfov}`
        );
        assert.ok(
          vfov >= INTERIOR_ABSOLUTE_MIN_VFOV - 1e-6 &&
            vfov <= INTERIOR_ABSOLUTE_MAX_VFOV + 1e-6,
          `aspect=${aspect.toFixed(2)} z=${z} vfov=${vfov.toFixed(2)} outside absolute vFOV bounds`
        );
        assert.ok(
          hfov >= INTERIOR_MIN_HFOV - 1e-6 && hfov <= INTERIOR_MAX_HFOV + 1e-6,
          `aspect=${aspect.toFixed(2)} z=${z} hfov=${hfov.toFixed(2)} outside hFOV bounds`
        );
        assert.ok(vfov < prevVfov, `vfov must strictly decrease at aspect=${aspect.toFixed(2)}, z=${z}`);
        assert.ok(hfov < prevHfov, `hfov must strictly decrease at aspect=${aspect.toFixed(2)}, z=${z}`);
        prevVfov = vfov;
        prevHfov = hfov;
      }
    }

    // Balcony INTERIOR_ROOM_ZONES clearance from uw-master-balcony-wall and f-plant-bal1/2
    const balconyZone = getInteriorRoomZone('balcony');
    const balconyWall = WALLS.find((w) => w.id === 'uw-master-balcony-wall');
    const plantBal1 = FURNITURE.find((f) => f.id === 'f-plant-bal1');
    const plantBal2 = FURNITURE.find((f) => f.id === 'f-plant-bal2');
    if (!balconyWall || !plantBal1 || !plantBal2) {
      assert.fail('uw-master-balcony-wall, f-plant-bal1, and f-plant-bal2 must exist');
    }
    assert.equal(balconyZone.floor, 'upper');
    assert.ok(balconyZone.boxes.length > 0);

    const wallOuterZ = balconyWall.z1 + balconyWall.thickness / 2;
    const balPlantLeafReach = 0.91 * 0.36;
    for (const box of balconyZone.boxes) {
      assert.ok(
        box.minZ >= 8.42,
        `Balcony zone minZ (${box.minZ}) must be >= 8.42 for clearance from uw-master-balcony-wall (outer face z=${wallOuterZ})`
      );
      assert.ok(box.minZ > wallOuterZ + 0.1, 'Balcony zone must stay clear of uw-master-balcony-wall');
      assert.ok(
        box.minX >= plantBal1.x + Math.max(plantBal1.width / 2, balPlantLeafReach),
        `Balcony zone minX (${box.minX}) must stay clear of f-plant-bal1`
      );
      assert.ok(
        box.maxX <= plantBal2.x - Math.max(plantBal2.width / 2, balPlantLeafReach),
        `Balcony zone maxX (${box.maxX}) must stay clear of f-plant-bal2`
      );

      const midY = (box.minY + box.maxY) / 2;
      const samplePoints: Point2D[] = [
        [box.minX, box.minZ],
        [box.maxX, box.minZ],
        [box.maxX, box.maxZ],
        [box.minX, box.maxZ],
        [(box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2],
      ];
      for (const [sx, sz] of samplePoints) {
        assert.ok(
          !pointInSolidFurniture(sx, midY, sz, 'upper', 0.14),
          `Balcony zone point [${sx}, ${sz}] must remain clear of f-plant-bal1 and f-plant-bal2`
        );
      }
    }

    const clampedFromWall = clampPlanPointToInteriorZone([2.9, 4.95, 8.2], 'balcony');
    assert.ok(clampedFromWall[2] >= 8.42, 'Balcony wall overshoot must clamp to minZ >= 8.42');
    const clampedFromPlant1 = clampPlanPointToInteriorZone([plantBal1.x, 4.95, plantBal1.z], 'balcony');
    assert.ok(
      !pointInSolidFurniture(clampedFromPlant1[0], clampedFromPlant1[1], clampedFromPlant1[2], 'upper', 0.14),
      'Balcony clamp near f-plant-bal1 must stay clear of plant'
    );
    const clampedFromPlant2 = clampPlanPointToInteriorZone([plantBal2.x, 4.95, plantBal2.z], 'balcony');
    assert.ok(
      !pointInSolidFurniture(clampedFromPlant2[0], clampedFromPlant2[1], clampedFromPlant2[2], 'upper', 0.14),
      'Balcony clamp near f-plant-bal2 must stay clear of plant'
    );
  });
});
