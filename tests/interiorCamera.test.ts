import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HOUSE_META, ROOM_VIEW_PRESETS } from '../src/data/houseModel.ts';
import {
  INTERIOR_DEFAULT_FOV,
  INTERIOR_MAX_FOV,
  INTERIOR_MAX_POLAR_ANGLE,
  INTERIOR_MIN_FOV,
  INTERIOR_MIN_POLAR_ANGLE,
  INTERIOR_PIVOT_DISTANCE,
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
});
