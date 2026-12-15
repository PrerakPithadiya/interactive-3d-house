import React, { useMemo } from 'react';
import * as THREE from 'three';
import { HOUSE_META } from '../../data/houseModel';
import {
  BougainvilleaCascade,
  NeighborhoodCanopy,
  TropicalGardenBed,
  TropicalPlanter,
} from './Foliage3D';
import {
  getAsphaltTextures,
  getBrickTextures,
  getGrassPaverTextures,
  getLawnTexture,
  getStuccoTextures,
  getTeakTextures,
} from './materials';
import { AdventureMotorcycle, OffroadSUV } from './Vehicles3D';

interface ExteriorArchitectureProps {
  showRoofAndShell: boolean;
  showFullSite: boolean;
  isEvening: boolean;
}

/**
 * Generates a swept ribbon BufferGeometry from a 2D polyline in XY extruded along Z,
 * with clean arc-length normalized UVs so wood slats and finishes never stretch on curves.
 */
function createSweptProfileGeometry(
  points: Array<[number, number]>,
  zStart: number,
  zEnd: number,
  thickness: number,
  uScale = 1,
  vScale = 1
): { outerGeo: THREE.BufferGeometry; innerGeo: THREE.BufferGeometry } {
  const n = points.length;
  // Compute normals in XY plane for each point
  const normals: Array<[number, number]> = [];
  const arcLen: number[] = [0];

  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      arcLen.push(arcLen[i - 1] + Math.hypot(dx, dy));
    }
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const tl = Math.hypot(tx, ty) || 1;
    // Outward normal (pointing up/left relative to curve left->right)
    normals.push([-ty / tl, tx / tl]);
  }

  const buildShell = (
    offsetInner: number,
    offsetOuter: number,
    z0: number,
    z1: number
  ): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const depth = z1 - z0;

    const addQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number],
      ua: [number, number],
      ub: [number, number],
      uc: [number, number],
      ud: [number, number]
    ) => {
      const base = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      uv.push(...ua, ...ub, ...uc, ...ud);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    for (let i = 0; i < n - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const n0 = normals[i];
      const n1 = normals[i + 1];

      const i0: [number, number] = [p0[0] + n0[0] * offsetInner, p0[1] + n0[1] * offsetInner];
      const i1: [number, number] = [p1[0] + n1[0] * offsetInner, p1[1] + n1[1] * offsetInner];
      const o0: [number, number] = [p0[0] + n0[0] * offsetOuter, p0[1] + n0[1] * offsetOuter];
      const o1: [number, number] = [p1[0] + n1[0] * offsetOuter, p1[1] + n1[1] * offsetOuter];

      const u0 = arcLen[i] * uScale;
      const u1 = arcLen[i + 1] * uScale;
      const v1 = depth * vScale;

      // Outer top face (CCW when viewed from outside/above: +Y)
      addQuad(
        [o0[0], o0[1], z0],
        [o0[0], o0[1], z1],
        [o1[0], o1[1], z1],
        [o1[0], o1[1], z0],
        [u0, 0],
        [u0, v1],
        [u1, v1],
        [u1, 0]
      );
      // Inner underside face (CCW when viewed from inside/below: -Y)
      addQuad(
        [i0[0], i0[1], z0],
        [i1[0], i1[1], z0],
        [i1[0], i1[1], z1],
        [i0[0], i0[1], z1],
        [u0, 0],
        [u1, 0],
        [u1, v1],
        [u0, v1]
      );
      // Front edge (+Z)
      addQuad(
        [i0[0], i0[1], z1],
        [i1[0], i1[1], z1],
        [o1[0], o1[1], z1],
        [o0[0], o0[1], z1],
        [u0, 0],
        [u1, 0],
        [u1, 0.2],
        [u0, 0.2]
      );
      // Rear edge (-Z)
      addQuad(
        [o0[0], o0[1], z0],
        [o1[0], o1[1], z0],
        [i1[0], i1[1], z0],
        [i0[0], i0[1], z0],
        [u0, 0],
        [u1, 0],
        [u1, 0.2],
        [u0, 0.2]
      );
    }

    // End caps
    const firstI: [number, number] = [
      points[0][0] + normals[0][0] * offsetInner,
      points[0][1] + normals[0][1] * offsetInner,
    ];
    const firstO: [number, number] = [
      points[0][0] + normals[0][0] * offsetOuter,
      points[0][1] + normals[0][1] * offsetOuter,
    ];
    addQuad(
      [firstI[0], firstI[1], z0],
      [firstI[0], firstI[1], z1],
      [firstO[0], firstO[1], z1],
      [firstO[0], firstO[1], z0],
      [0, 0],
      [1, 0],
      [1, 0.2],
      [0, 0.2]
    );

    const last = n - 1;
    const lastI: [number, number] = [
      points[last][0] + normals[last][0] * offsetInner,
      points[last][1] + normals[last][1] * offsetInner,
    ];
    const lastO: [number, number] = [
      points[last][0] + normals[last][0] * offsetOuter,
      points[last][1] + normals[last][1] * offsetOuter,
    ];
    addQuad(
      [lastO[0], lastO[1], z0],
      [lastO[0], lastO[1], z1],
      [lastI[0], lastI[1], z1],
      [lastI[0], lastI[1], z0],
      [0, 0],
      [1, 0],
      [1, 0.2],
      [0, 0.2]
    );

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  return {
    outerGeo: buildShell(0.035, thickness, zStart, zEnd),
    innerGeo: buildShell(0, 0.042, zStart + 0.04, zEnd - 0.04),
  };
}

/**
 * Generates an extruded curved masonry wall along an XZ path with continuous
 * arc-length UVs so brick courses wrap cleanly around rounded corners.
 */
function createCurvedBrickWallGeometry(
  pathXZ: Array<[number, number]>,
  yBottom: number,
  yTop: number,
  thickness: number
): THREE.BufferGeometry {
  const n = pathXZ.length;
  const normals: Array<[number, number]> = [];
  const arcLen: number[] = [0];

  for (let i = 0; i < n; i++) {
    if (i > 0) {
      arcLen.push(
        arcLen[i - 1] +
          Math.hypot(pathXZ[i][0] - pathXZ[i - 1][0], pathXZ[i][1] - pathXZ[i - 1][1])
      );
    }
    const prev = pathXZ[Math.max(0, i - 1)];
    const next = pathXZ[Math.min(n - 1, i + 1)];
    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const tl = Math.hypot(tx, tz) || 1;
    normals.push([-tz / tl, tx / tl]);
  }

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const half = thickness / 2;
  const h = yTop - yBottom;
  const uScale = 0.42;
  const vScale = 0.42;

  const addQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
    ud: [number, number]
  ) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    uv.push(...ua, ...ub, ...uc, ...ud);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let i = 0; i < n - 1; i++) {
    const p0 = pathXZ[i];
    const p1 = pathXZ[i + 1];
    const n0 = normals[i];
    const n1 = normals[i + 1];

    const o0: [number, number] = [p0[0] + n0[0] * half, p0[1] + n0[1] * half];
    const o1: [number, number] = [p1[0] + n1[0] * half, p1[1] + n1[1] * half];
    const i0: [number, number] = [p0[0] - n0[0] * half, p0[1] - n0[1] * half];
    const i1: [number, number] = [p1[0] - n1[0] * half, p1[1] - n1[1] * half];

    const u0 = arcLen[i] * uScale;
    const u1 = arcLen[i + 1] * uScale;
    const v1 = h * vScale;

    // Outer face
    addQuad(
      [o0[0], yBottom, o0[1]],
      [o1[0], yBottom, o1[1]],
      [o1[0], yTop, o1[1]],
      [o0[0], yTop, o0[1]],
      [u0, 0],
      [u1, 0],
      [u1, v1],
      [u0, v1]
    );
    // Inner face
    addQuad(
      [i1[0], yBottom, i1[1]],
      [i0[0], yBottom, i0[1]],
      [i0[0], yTop, i0[1]],
      [i1[0], yTop, i1[1]],
      [u1, 0],
      [u0, 0],
      [u0, v1],
      [u1, v1]
    );
    // Top face
    addQuad(
      [o0[0], yTop, o0[1]],
      [o1[0], yTop, o1[1]],
      [i1[0], yTop, i1[1]],
      [i0[0], yTop, i0[1]],
      [u0, 0],
      [u1, 0],
      [u1, 0.2],
      [u0, 0.2]
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export const ExteriorArchitecture: React.FC<ExteriorArchitectureProps> = ({
  showRoofAndShell,
  showFullSite,
  isEvening,
}) => {
  const brickPBR = useMemo(() => getBrickTextures(), []);
  const stuccoPBR = useMemo(() => getStuccoTextures(), []);
  const teakPBR = useMemo(() => getTeakTextures(), []);
  const paverPBR = useMemo(() => getGrassPaverTextures(), []);
  const asphaltPBR = useMemo(() => getAsphaltTextures(), []);
  const lawnTex = useMemo(() => getLawnTexture(), []);

  /* ------------------------------------------------------------------------
   * 1. UNIFIED LEFT GABLE + SCULPTURAL OVAL-ARCH FACADE (Zero horizontal seams!)
   *    Matches house-image/exterior.png: rounded U-bowl bottom apron dipping
   *    below the upper slab line, flowing continuously into the pitched gable peak.
   * ------------------------------------------------------------------------ */
  const { unifiedGableArchGeo, archSoffitGeo } = useMemo(() => {
    const w = 4.6; // x: 0.6..5.2
    const cx = 2.3;
    const gableBaseY = 3.2; // relative to y = 3.05 (so peak reaches 8.45!)
    const gablePeakY = 5.4;

    const shape = new THREE.Shape();
    // Outer silhouette: left vertical edge -> rounded U-bowl bottom -> right vertical edge -> gable peak
    shape.moveTo(0, 1.25);
    shape.lineTo(0, gableBaseY);
    shape.lineTo(cx, gablePeakY);
    shape.lineTo(w, gableBaseY);
    shape.lineTo(w, 1.25);
    // Smooth semicircular U-bowl cradle underneath the balcony
    shape.absarc(cx, 1.25, cx, 0, Math.PI, true);
    shape.closePath();

    // Inner recessed capsule / oval balcony cutout
    const rx = 1.46;
    const holeBottomY = 1.25; // aligns with balcony deck ~3.36m (3.05 + 0.31? Wait: let's place mesh at y=2.12!)
    // Let's calibrate exact world Y:
    // If mesh sits at world y = 2.10:
    //   U-bowl center at local y = 2.30 -> bottom of U-bowl at world y = 2.10 + (2.30 - 2.30) = 2.10 (dips gracefully below 3.32!)
    //   Wait: let's check ground window gw-front-win: x: 1.7..4.3, top at y = 2.45!
    //   So U-bowl lowest point should sit around y = 2.55 (just above the ground living room window!).
    //   Let's rebuild with exact local coordinates where local y = 0 corresponds to world y = 2.55!
    const exactShape = new THREE.Shape();
    // Local y=0 is world y=2.55. Upper slab top is world y=3.34 -> local y=0.79.
    // Gable eaves height is world y=6.27 -> local y=3.72. Gable peak is world y=8.45 -> local y=5.90.
    const bowlCenterY = 1.65; // world y=4.20; bowl bottom = 4.20 - 1.65 = 2.55 (local y=0)
    // Wait: width is 4.6, so semicircle radius 2.3 would dip 2.3 below bowlCenterY!
    // Use an elliptical / gentle Bezier U-bowl dipping to local y = 0!
    exactShape.moveTo(0, 1.45);
    exactShape.lineTo(0, 3.72);
    exactShape.lineTo(cx, 5.92);
    exactShape.lineTo(w, 3.72);
    exactShape.lineTo(w, 1.45);
    exactShape.bezierCurveTo(w, 0.38, cx + 1.35, 0.0, cx, 0.0);
    exactShape.bezierCurveTo(cx - 1.35, 0.0, 0, 0.38, 0, 1.45);
    exactShape.closePath();

    // Inner oval capsule cutout: bottom sill at world y=3.36 -> local y=0.81
    // Arch springline at world y=4.85 -> local y=2.30; arch apex at 2.30 + 1.44 = 3.74 (world y=6.29)
    const hole = new THREE.Path();
    const hBot = 1.65;
    const hTop = 2.35;
    // Lower semicircle / rounded floor transition
    hole.absarc(cx, hBot, rx, Math.PI, Math.PI * 2, false);
    hole.lineTo(cx + rx, hTop);
    hole.absarc(cx, hTop, rx, 0, Math.PI, false);
    hole.closePath();
    // Wait: let's flatten the bottom sill slightly so the balcony floor is level behind the railing!
    const holeFlat = new THREE.Path();
    const sillY = 0.82; // world y = 3.37 (just above upper floor 3.34)
    holeFlat.moveTo(cx - rx, sillY + 0.35);
    holeFlat.quadraticCurveTo(cx - rx, sillY, cx - rx + 0.35, sillY);
    holeFlat.lineTo(cx + rx - 0.35, sillY);
    holeFlat.quadraticCurveTo(cx + rx, sillY, cx + rx, sillY + 0.35);
    holeFlat.lineTo(cx + rx, hTop);
    holeFlat.absarc(cx, hTop, rx, 0, Math.PI, false);
    holeFlat.closePath();

    // Use the exact sculpted silhouette
    void shape;
    void bowlCenterY;
    void holeBottomY;
    void hole;

    exactShape.holes.push(holeFlat);

    const facadeGeo = new THREE.ExtrudeGeometry(exactShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3,
      curveSegments: 40,
    });

    // Curved inner teak-slat barrel-vault soffit flush inside the balcony ceiling recess (z: 8.2 .. 8.98)
    const archPts: Array<[number, number]> = [];
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI; // 0 (right) -> PI (left)
      const ax = 0.6 + cx + Math.cos(ang) * (rx + 0.015);
      const ay = 2.55 + hTop + Math.sin(ang) * (rx + 0.015);
      archPts.push([ax, ay]);
    }
    const { innerGeo: soffit } = createSweptProfileGeometry(archPts, 8.2, 8.98, 0.03, 1.4, 1.2);

    return { unifiedGableArchGeo: facadeGeo, archSoffitGeo: soffit };
  }, []);

  /* ------------------------------------------------------------------------
   * 2. MITERED PITCHED GABLE ROOF (Charcoal Zinc + Teak Soffit + Standing Seams)
   * ------------------------------------------------------------------------ */
  const { gableRoofOuterGeo, gableRoofSoffitGeo, rearGableGeo, standingSeams } = useMemo(() => {
    // Gable peak at x = 2.9, y = 8.47; eaves slope matching 2.20 / 2.30 = 0.9565
    const ridgeX = 2.9;
    const ridgeY = 8.52;
    const slope = 2.2 / 2.3;
    const halfSpan = 2.82; // overhangs past x=0.6 and x=5.2 cleanly!
    const eaveY = ridgeY - halfSpan * slope;

    const outer = new THREE.Shape();
    outer.moveTo(ridgeX - halfSpan, eaveY);
    outer.lineTo(ridgeX, ridgeY);
    outer.lineTo(ridgeX + halfSpan, eaveY);
    outer.lineTo(ridgeX + halfSpan + 0.07, eaveY + 0.08);
    outer.lineTo(ridgeX, ridgeY + 0.14);
    outer.lineTo(ridgeX - halfSpan - 0.07, eaveY + 0.08);
    outer.closePath();

    const outerGeo = new THREE.ExtrudeGeometry(outer, {
      depth: 9.15,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });

    // Teak soffit liner directly beneath the zinc roof
    const soffit = new THREE.Shape();
    soffit.moveTo(ridgeX - halfSpan + 0.04, eaveY - 0.03);
    soffit.lineTo(ridgeX, ridgeY - 0.04);
    soffit.lineTo(ridgeX + halfSpan - 0.04, eaveY - 0.03);
    soffit.lineTo(ridgeX + halfSpan - 0.04, eaveY + 0.01);
    soffit.lineTo(ridgeX, ridgeY + 0.01);
    soffit.lineTo(ridgeX - halfSpan + 0.04, eaveY + 0.01);
    soffit.closePath();

    const soffitGeo = new THREE.ExtrudeGeometry(soffit, {
      depth: 9.02,
      bevelEnabled: false,
    });
    // Normalize soffit UVs so teak slats run cleanly front-to-back
    const uvAttr = soffitGeo.attributes.uv;
    const posAttr = soffitGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const pz = posAttr.getZ(i);
      uvAttr.setXY(i, px * 0.45, pz * 0.35);
    }
    uvAttr.needsUpdate = true;

    // Rear gable wall infill triangle
    const rearShape = new THREE.Shape();
    rearShape.moveTo(0, 0);
    rearShape.lineTo(4.6, 0);
    rearShape.lineTo(2.3, 2.2);
    rearShape.closePath();
    const rearGeo = new THREE.ExtrudeGeometry(rearShape, { depth: 0.22, bevelEnabled: false });

    // Standing seam Z-ribs along roof pitch
    const zRibs = Array.from({ length: 19 }).map((_, idx) => 0.75 + idx * 0.48);

    return {
      gableRoofOuterGeo: outerGeo,
      gableRoofSoffitGeo: soffitGeo,
      rearGableGeo: rearGeo,
      standingSeams: { zRibs, ridgeX, ridgeY, halfSpan, eaveY, slope },
    };
  }, []);

  /* ------------------------------------------------------------------------
   * 3. SWEEPING CURVED CARPORT CANOPY + TEAK SOFFIT (Arc-Length UVs!)
   * ------------------------------------------------------------------------ */
  const { carportOuterGeo, carportSoffitGeo } = useMemo(() => {
    const curve = new THREE.CubicBezierCurve(
      new THREE.Vector2(4.56, 0.0),
      new THREE.Vector2(4.56, 2.55),
      new THREE.Vector2(4.95, 3.16),
      new THREE.Vector2(6.35, 3.16)
    );
    const leftPts = curve.getPoints(28).map((p): [number, number] => [p.x, p.y]);
    const rightCurve = new THREE.CubicBezierCurve(
      new THREE.Vector2(10.45, 3.16),
      new THREE.Vector2(11.2, 3.16),
      new THREE.Vector2(11.62, 3.04),
      new THREE.Vector2(11.82, 2.72)
    );
    const rightPts = rightCurve.getPoints(16).map((p): [number, number] => [p.x, p.y]);

    const allPts: Array<[number, number]> = [...leftPts, ...rightPts];
    const { outerGeo, innerGeo } = createSweptProfileGeometry(allPts, 6.52, 10.45, 0.21, 0.45, 0.4);
    return { carportOuterGeo: outerGeo, carportSoffitGeo: innerGeo };
  }, []);

  /* ------------------------------------------------------------------------
   * 4. UPPER-RIGHT CURVED TERRACOTTA BRICK CORNER + SWEEPING STUCCO PARAPET
   * ------------------------------------------------------------------------ */
  const { curvedBrickCornerGeo, sweepingParapetGeo, rightWingWallGeo, flatRoofSlabGeo } =
    useMemo(() => {
      // Curved corner connecting (9.85, 6.6) smoothly to (11.0, 5.45)
      const cornerPts: Array<[number, number]> = [];
      const radius = 1.15;
      const cx = 9.85;
      const cz = 5.45;
      for (let i = 0; i <= 18; i++) {
        const ang = Math.PI / 2 - (i / 18) * (Math.PI / 2); // PI/2 (+Z) -> 0 (+X)
        cornerPts.push([cx + Math.cos(ang) * radius, cz + Math.sin(ang) * radius]);
      }
      const brickCorner = createCurvedBrickWallGeometry(
        cornerPts,
        HOUSE_META.upperElevation,
        HOUSE_META.upperElevation + HOUSE_META.upperHeight,
        0.22
      );

      // Sweeping sculptural white stucco ribbon parapet across upper-right front (x: 4.98..11.42)
      // Extends down to local y=0 (world y=3.14) to meet the carport canopy cleanly without gaps
      const pShape = new THREE.Shape();
      pShape.moveTo(0, 0);
      pShape.lineTo(6.42, 0);
      pShape.lineTo(6.42, 0.82);
      pShape.bezierCurveTo(4.75, 0.82, 3.1, 1.72, 0, 1.56);
      pShape.closePath();
      const parapet = new THREE.ExtrudeGeometry(pShape, {
        depth: 0.24,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.015,
        bevelSegments: 3,
        curveSegments: 36,
      });

      // Right-hand sweeping concave white wing wall behind V-columns (matches bottom-right of exterior.png)
      const wShape = new THREE.Shape();
      wShape.moveTo(0, 0);
      wShape.lineTo(2.4, 0);
      wShape.lineTo(2.4, 1.38);
      wShape.bezierCurveTo(1.3, 1.38, 0.45, 2.05, 0, 2.88);
      wShape.closePath();
      const wing = new THREE.ExtrudeGeometry(wShape, {
        depth: 0.2,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
        curveSegments: 24,
      });

      // Cantilevered flat concrete roof slab with rounded front-right corner
      const rShape = new THREE.Shape();
      rShape.moveTo(5.0, -1.1);
      rShape.lineTo(5.0, -7.25);
      rShape.lineTo(10.2, -7.25);
      rShape.absarc(10.2, -5.85, 1.4, -Math.PI / 2, 0, false);
      rShape.lineTo(11.6, -2.5);
      rShape.absarc(10.2, -2.5, 1.4, 0, Math.PI / 2, false);
      rShape.closePath();
      // Simpler exact plan footprint in XY (extruded vertically):
      const slab = new THREE.Shape();
      slab.moveTo(5.0, -1.05);
      slab.lineTo(11.55, -1.05);
      slab.lineTo(11.55, -5.85);
      slab.absarc(10.2, -5.85, 1.35, 0, -Math.PI / 2, true);
      slab.lineTo(5.0, -7.2);
      slab.closePath();
      // Rotate -PI/2 around X later so -Y becomes +Z
      void rShape;
      const flatRoof = new THREE.ExtrudeGeometry(slab, {
        depth: 0.22,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.018,
        bevelSegments: 2,
        curveSegments: 24,
      });

      return {
        curvedBrickCornerGeo: brickCorner,
        sweepingParapetGeo: parapet,
        rightWingWallGeo: wing,
        flatRoofSlabGeo: flatRoof,
      };
    }, []);

  const stuccoProps = {
    map: stuccoPBR.map,
    bumpMap: stuccoPBR.bumpMap,
    bumpScale: 0.012,
    roughnessMap: stuccoPBR.roughnessMap,
    roughness: 0.88,
  };

  const teakProps = {
    map: teakPBR.map,
    bumpMap: teakPBR.bumpMap,
    bumpScale: 0.018,
    roughnessMap: teakPBR.roughnessMap,
    roughness: 0.62,
  };

  const brickProps = {
    map: brickPBR.map,
    bumpMap: brickPBR.bumpMap,
    bumpScale: 0.032,
    roughnessMap: brickPBR.roughnessMap,
    roughness: 0.85,
  };

  return (
    <group>
      {/* ================= GROUND PLANE, DRIVEWAY & STREET ================= */}
      {showFullSite ? (
        <group>
          {/* Lush Tropical Site Lawn */}
          <mesh position={[6.0, -0.05, 4.0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[64, 52]} />
            <meshStandardMaterial map={lawnTex} roughness={0.94} />
          </mesh>

          {/* Asphalt Roadway in Front */}
          <mesh position={[6.0, -0.03, 13.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[64, 5.4]} />
            <meshStandardMaterial
              map={asphaltPBR.map}
              bumpMap={asphaltPBR.bumpMap}
              bumpScale={0.022}
              roughnessMap={asphaltPBR.roughnessMap}
              roughness={0.88}
            />
          </mesh>
          {/* Subtle Dashed Road Centerline */}
          {[-8, -4, 0, 4, 8, 12, 16, 20].map((lx, i) => (
            <mesh key={i} position={[lx, -0.022, 13.8]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.8, 0.09]} />
              <meshStandardMaterial color="#d4cfc4" roughness={0.85} />
            </mesh>
          ))}

          {/* Concrete Sidewalk & Beveled Curb */}
          <mesh position={[6.0, -0.005, 10.75]} receiveShadow>
            <boxGeometry args={[28, 0.07, 0.65]} />
            <meshStandardMaterial color="#cbc6bb" roughness={0.84} />
          </mesh>
          <mesh position={[6.0, 0.01, 11.02]} receiveShadow>
            <boxGeometry args={[28, 0.09, 0.14]} />
            <meshStandardMaterial color="#bab4a8" roughness={0.86} />
          </mesh>

          {/* Permeable Grass-Grid Paver Driveway */}
          <mesh position={[8.3, 0.01, 8.58]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[6.85, 4.05]} />
            <meshStandardMaterial
              map={paverPBR.map}
              bumpMap={paverPBR.bumpMap}
              bumpScale={0.025}
              roughnessMap={paverPBR.roughnessMap}
              roughness={0.88}
            />
          </mesh>
          {/* Crisp Stone Driveway Border Curbs */}
          <mesh position={[4.86, 0.02, 8.6]} receiveShadow>
            <boxGeometry args={[0.12, 0.06, 4.1]} />
            <meshStandardMaterial color="#c2bdb2" roughness={0.82} />
          </mesh>

          {/* Front Garden Soil & River-Pebble Mulch Bed */}
          <mesh position={[2.2, 0.015, 9.42]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[4.4, 2.05]} />
            <meshStandardMaterial color="#3d3024" roughness={0.96} />
          </mesh>

          {/* ================= FRONT BOUNDARY WALL, LOUVRE SCREEN & GATE ================= */}
          <group>
            {/* Left Stucco Boundary Wall Base & Left Pier */}
            <mesh position={[2.0, 0.25, 10.42]} castShadow receiveShadow>
              <boxGeometry args={[3.4, 0.5, 0.2]} />
              <meshStandardMaterial {...stuccoProps} />
            </mesh>
            <mesh position={[0.45, 0.72, 10.42]} castShadow receiveShadow>
              <boxGeometry args={[0.48, 1.44, 0.24]} />
              <meshStandardMaterial {...stuccoProps} />
            </mesh>
            {/* Middle Stucco Wall Segment & Coping */}
            <mesh position={[3.08, 0.72, 10.42]} castShadow receiveShadow>
              <boxGeometry args={[0.62, 1.44, 0.22]} />
              <meshStandardMaterial {...stuccoProps} />
            </mesh>
            <mesh position={[1.82, 1.44, 10.42]} castShadow>
              <boxGeometry args={[3.24, 0.07, 0.26]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>

            {/* Dark Charcoal Metal Louvre Screen Inset */}
            <mesh position={[1.72, 1.38, 10.42]}>
              <boxGeometry args={[2.06, 0.04, 0.06]} />
              <meshStandardMaterial color="#1f2126" metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh position={[1.72, 0.52, 10.42]}>
              <boxGeometry args={[2.06, 0.04, 0.06]} />
              <meshStandardMaterial color="#1f2126" metalness={0.5} roughness={0.4} />
            </mesh>
            {Array.from({ length: 17 }).map((_, i) => (
              <mesh key={i} position={[0.76 + i * 0.12, 0.95, 10.42]} rotation={[0, 0.25, 0]} castShadow>
                <boxGeometry args={[0.025, 0.84, 0.07]} />
                <meshStandardMaterial color="#23252b" metalness={0.55} roughness={0.38} />
              </mesh>
            ))}

            {/* Exposed Terracotta Brick Pier */}
            <mesh position={[3.68, 0.72, 10.42]} castShadow receiveShadow>
              <boxGeometry args={[0.62, 1.44, 0.26]} />
              <meshStandardMaterial {...brickProps} />
            </mesh>
            <mesh position={[3.68, 1.46, 10.42]} castShadow>
              <boxGeometry args={[0.68, 0.06, 0.3]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>

            {/* Warm Teak Pedestrian Entry Gate (clean reveal before carport arch) */}
            <mesh position={[4.2, 0.72, 10.42]} castShadow receiveShadow>
              <boxGeometry args={[0.4, 1.4, 0.06]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[4.08, 0.76, 10.46]}>
              <boxGeometry args={[0.025, 0.22, 0.03]} />
              <meshStandardMaterial color="#18181b" metalness={0.7} roughness={0.3} />
            </mesh>

            {/* Right Boundary Wall & Sweeping Wing Wall */}
            <mesh position={[11.82, 0.72, 9.65]} castShadow receiveShadow>
              <boxGeometry args={[0.2, 1.44, 2.2]} />
              <meshStandardMaterial {...stuccoProps} />
            </mesh>
            <mesh position={[11.82, 1.46, 9.65]}>
              <boxGeometry args={[0.24, 0.06, 2.24]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>
            <mesh
              geometry={rightWingWallGeo}
              position={[11.72, 0, 9.2]}
              rotation={[0, Math.PI / 2, 0]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial {...stuccoProps} />
            </mesh>
          </group>

          {/* ================= CARPORT CANOPY, TEAK SOFFIT & V-COLUMNS ================= */}
          <group>
            {/* Outer Dark Charcoal Powder-Coated Canopy Shell */}
            <mesh geometry={carportOuterGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                color="#26292e"
                roughness={0.42}
                metalness={0.35}
                clearcoat={0.3}
                clearcoatRoughness={0.4}
              />
            </mesh>
            {/* Inner Curved Teak Slat Soffit */}
            <mesh geometry={carportSoffitGeo} receiveShadow>
              <meshStandardMaterial {...teakProps} />
            </mesh>

            {/* Recessed Carport Architectural Gimbal Downlights */}
            {[
              [6.35, 3.14, 7.6],
              [9.45, 3.14, 7.6],
              [6.35, 3.14, 9.35],
              [9.45, 3.14, 9.35],
            ].map(([lx, ly, lz], i) => (
              <group key={i} position={[lx, ly, lz]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.075, 0.075, 0.02, 18]} />
                  <meshStandardMaterial color="#1b1d21" metalness={0.6} roughness={0.3} />
                </mesh>
                <mesh position={[0, -0.011, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <circleGeometry args={[0.052, 16]} />
                  <meshStandardMaterial
                    color="#fff4db"
                    emissive="#ffd28a"
                    emissiveIntensity={isEvening ? 2.4 : 0.4}
                  />
                </mesh>
              </group>
            ))}

            {/* Angled Steel V-Columns & Gusset Baseplate on Right */}
            <mesh position={[11.52, 0.05, 9.88]} receiveShadow>
              <boxGeometry args={[0.38, 0.1, 0.42]} />
              <meshStandardMaterial color="#9e998e" roughness={0.8} />
            </mesh>
            <mesh position={[11.62, 1.52, 10.06]} rotation={[0.08, 0, -0.14]} castShadow>
              <cylinderGeometry args={[0.052, 0.052, 3.02, 16]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[11.42, 1.56, 9.68]} rotation={[-0.08, 0, 0.14]} castShadow>
              <cylinderGeometry args={[0.052, 0.052, 3.12, 16]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
          </group>

          {/* Carport Downlights */}
          {isEvening && (
            <>
              <pointLight position={[6.35, 2.9, 8.2]} intensity={4.5} distance={7.5} color="#ffd08c" />
              <pointLight position={[9.45, 2.9, 8.4]} intensity={4.2} distance={7.5} color="#ffd08c" />
            </>
          )}

          {/* ================= DETAILED VEHICLES & BOTANICAL LANDSCAPING ================= */}
          <OffroadSUV position={[9.25, 0, 8.62]} rotationY={0} isEvening={isEvening} />
          <AdventureMotorcycle position={[2.65, 0, 11.15]} rotationY={-0.06} />
          <BougainvilleaCascade position={[1.85, 1.56, 10.35]} />
          <TropicalGardenBed />
          <TropicalPlanter position={[7.35, 0.04, 6.92]} scale={0.85} leafCount={9} seed={41} />
          <NeighborhoodCanopy />
        </group>
      ) : (
        /* Clean architectural studio plinth when inspecting Ground or Upper cutaway */
        <mesh position={[6.0, -0.04, 5.25]} receiveShadow>
          <boxGeometry args={[14.2, 0.08, 12.6]} />
          <meshStandardMaterial color="#e8e3d9" roughness={0.92} />
        </mesh>
      )}

      {/* ================= FULL EXTERIOR SHELL & ROOF (Full 3D / Exterior / Walk) ================= */}
      {showRoofAndShell && (
        <group>
          {/* 1. UNIFIED LEFT GABLE + OVAL-ARCH POD */}
          <mesh
            geometry={unifiedGableArchGeo}
            position={[0.6, 2.55, 9.03]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial {...stuccoProps} />
          </mesh>

          {/* Curved Inner Teak-Slat Arch Soffit */}
          <mesh geometry={archSoffitGeo} castShadow receiveShadow>
            <meshStandardMaterial {...teakProps} />
          </mesh>

          {/* Balcony Side Cheek Walls */}
          <mesh position={[0.71, HOUSE_META.upperElevation + 1.48, 8.65]} castShadow receiveShadow>
            <boxGeometry args={[0.22, 2.98, 1.05]} />
            <meshStandardMaterial {...stuccoProps} />
          </mesh>
          <mesh position={[5.09, HOUSE_META.upperElevation + 1.48, 8.65]} castShadow receiveShadow>
            <boxGeometry args={[0.22, 2.98, 1.05]} />
            <meshStandardMaterial {...stuccoProps} />
          </mesh>

          {/* Left Balcony Planter Terrace Parapet (far left edge in exterior.png) */}
          <mesh position={[0.38, HOUSE_META.upperElevation + 0.5, 8.65]} castShadow receiveShadow>
            <boxGeometry args={[0.68, 1.05, 1.3]} />
            <meshStandardMaterial {...stuccoProps} />
          </mesh>
          <TropicalPlanter position={[0.38, HOUSE_META.upperElevation + 0.92, 8.55]} scale={0.62} leafCount={8} seed={62} showPot={false} />

          {/* Slim Dark Charcoal Metal Balcony Railing */}
          <group position={[2.9, HOUSE_META.upperElevation + 0.56, 9.12]}>
            <mesh position={[0, 0.48, 0]} castShadow>
              <boxGeometry args={[2.94, 0.035, 0.04]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[0, -0.45, 0]}>
              <boxGeometry args={[2.94, 0.03, 0.035]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            {Array.from({ length: 21 }).map((_, idx) => (
              <mesh key={idx} position={[-1.4 + idx * 0.14, 0, 0]} castShadow>
                <cylinderGeometry args={[0.011, 0.011, 0.94, 8]} />
                <meshStandardMaterial color="#23262c" metalness={0.65} roughness={0.32} />
              </mesh>
            ))}
          </group>

          {/* Two Terracotta Planters inside the Oval Arch Balcony (set back cleanly behind railing) */}
          <TropicalPlanter position={[1.82, HOUSE_META.upperElevation + 0.04, 8.58]} scale={0.76} leafCount={9} seed={51} />
          <TropicalPlanter position={[3.98, HOUSE_META.upperElevation + 0.04, 8.58]} scale={0.76} leafCount={9} seed={52} />

          {/* 2. MITERED PITCHED GABLE ROOF (Zinc Standing Seam + Teak Soffit) */}
          <group>
            <mesh
              geometry={gableRoofOuterGeo}
              position={[0, 0, 0.65]}
              castShadow
              receiveShadow
            >
              <meshPhysicalMaterial
                color="#33373d"
                roughness={0.48}
                metalness={0.42}
                clearcoat={0.2}
                clearcoatRoughness={0.45}
              />
            </mesh>
            <mesh
              geometry={gableRoofSoffitGeo}
              position={[0, 0, 0.71]}
              receiveShadow
            >
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Ridge Cap */}
            <mesh position={[standingSeams.ridgeX, standingSeams.ridgeY + 0.14, 5.22]} castShadow>
              <boxGeometry args={[0.18, 0.08, 9.2]} />
              <meshStandardMaterial color="#26292e" metalness={0.5} roughness={0.4} />
            </mesh>
            {/* Standing Seam Ribs along Left & Right Slopes */}
            {standingSeams.zRibs.map((rz, idx) => {
              const pitchAngle = Math.atan(standingSeams.slope);
              const slopeLen = Math.hypot(
                standingSeams.halfSpan,
                standingSeams.halfSpan * standingSeams.slope
              );
              const midOffset = standingSeams.halfSpan * 0.5;
              const midY = standingSeams.ridgeY - midOffset * standingSeams.slope + 0.11;
              return (
                <React.Fragment key={idx}>
                  <mesh
                    position={[standingSeams.ridgeX - midOffset, midY, rz]}
                    rotation={[0, 0, pitchAngle]}
                    castShadow
                  >
                    <boxGeometry args={[slopeLen, 0.04, 0.028]} />
                    <meshStandardMaterial color="#2a2d33" metalness={0.45} roughness={0.42} />
                  </mesh>
                  <mesh
                    position={[standingSeams.ridgeX + midOffset, midY, rz]}
                    rotation={[0, 0, -pitchAngle]}
                    castShadow
                  >
                    <boxGeometry args={[slopeLen, 0.04, 0.028]} />
                    <meshStandardMaterial color="#2a2d33" metalness={0.45} roughness={0.42} />
                  </mesh>
                </React.Fragment>
              );
            })}
            {/* Rear Gable Wall Infill Triangle */}
            <mesh geometry={rearGableGeo} position={[0.6, 6.27, 0.9]} castShadow receiveShadow>
              <meshStandardMaterial {...stuccoProps} />
            </mesh>
          </group>

          {/* 3. UPPER-RIGHT CURVED BRICK CORNER + SWEEPING STUCCO PARAPET + FLAT ROOF */}
          <mesh geometry={curvedBrickCornerGeo} castShadow receiveShadow>
            <meshStandardMaterial {...brickProps} />
          </mesh>

          <mesh
            geometry={sweepingParapetGeo}
            position={[4.98, 3.14, 8.05]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial {...stuccoProps} />
          </mesh>

          {/* Cantilevered Flat Concrete Roof Slab */}
          <mesh
            geometry={flatRoofSlabGeo}
            position={[0, HOUSE_META.upperElevation + HOUSE_META.upperHeight, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial {...stuccoProps} />
          </mesh>
        </group>
      )}
    </group>
  );
};
