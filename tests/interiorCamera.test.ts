import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FURNITURE, HOUSE_META, ROOM_VIEW_PRESETS, WALLS } from '../src/data/houseModel.ts';
import {
  INTERIOR_DEFAULT_FOV,
  INTERIOR_MAX_FOV,
  INTERIOR_MAX_POLAR_ANGLE,
  INTERIOR_MIN_FOV,
  INTERIOR_MIN_POLAR_ANGLE,
  INTERIOR_PIVOT_DISTANCE,
  INTERIOR_ROTATE_SPEED,
  clampInteriorZoom,
  clampPlanPointToInteriorZone,
  clampWorldPointToInteriorZone,
  doesPlanSegmentCrossWall,
  getInteriorPresetCameraPose,
  getInteriorRoomZone,
  interiorZoomToFov,
  isPlanPointInsideInteriorZone,
  pointInSolidFurniture,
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

  it('keeps every furniture and plant item clear of walls so nothing gets cut off or clipped', () => {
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

    for (const item of FURNITURE) {
      if (item.type === 'suv' || item.type === 'rug' || item.type === 'patio-table') continue;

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

      const c = Math.cos(item.rotationY);
      const s = Math.sin(item.rotationY);
      const hw = item.width / 2;
      const hd = item.depth / 2;
      const corners: Array<[number, number]> = [
        [item.x + (-hw * c + hd * s), item.z + (-hw * s - hd * c)],
        [item.x + (hw * c + hd * s), item.z + (hw * s - hd * c)],
        [item.x + (hw * c - hd * s), item.z + (hw * s + hd * c)],
        [item.x + (-hw * c - hd * s), item.z + (-hw * s + hd * c)],
      ];

      for (const [cx, cz] of corners) {
        for (const w of WALLS) {
          if (w.floor !== item.floor) continue;
          const dx = w.x2 - w.x1;
          const dz = w.z2 - w.z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.001) continue;
          const ux = dx / len;
          const uz = dz / len;
          const u = (cx - w.x1) * ux + (cz - w.z1) * uz;
          const v = Math.abs(-(cx - w.x1) * uz + (cz - w.z1) * ux);
          if (u >= 0.02 && u <= len - 0.02) {
            assert.ok(
              v >= w.thickness / 2 - 0.01,
              `Furniture ${item.id} corner (${cx.toFixed(2)}, ${cz.toFixed(2)}) penetrates wall ${w.id} (perp=${v.toFixed(3)}m < ${(w.thickness / 2).toFixed(3)}m)`
            );
          }
        }
      }
    }
  });
});
