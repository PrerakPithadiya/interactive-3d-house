import React, { useEffect, useMemo } from 'react';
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
  getRoofShingleTextures,
  getStuccoTextures,
  getTeakTextures,
  getTerracottaTileTextures,
} from './materials';
import { AdventureMotorcycle, OffroadSUV } from './Vehicles3D';
import { patchBrickMaterial, patchLawnMaterial, patchStuccoMaterial } from './shaders';

interface ExteriorArchitectureProps {
  showRoofAndShell: boolean;
  showFullSite: boolean;
  showUpper?: boolean;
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

/** Modern dark architectural up/down exterior wall sconce */
const WallSconce: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  isEvening: boolean;
}> = ({ position, rotationY = 0, isEvening }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    <mesh position={[0, 0, -0.02]}>
      <boxGeometry args={[0.048, 0.11, 0.04]} />
      <meshStandardMaterial color="#1f2227" metalness={0.6} roughness={0.35} />
    </mesh>
    <mesh position={[0, 0, 0.012]} castShadow>
      <cylinderGeometry args={[0.034, 0.034, 0.17, 14]} />
      <meshStandardMaterial color="#23262c" metalness={0.65} roughness={0.32} />
    </mesh>
    <mesh position={[0, 0.087, 0.012]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.027, 12]} />
      <meshStandardMaterial
        color="#fff2d6"
        emissive="#ffca7a"
        emissiveIntensity={isEvening ? 2.6 : 0.25}
      />
    </mesh>
    <mesh position={[0, -0.087, 0.012]} rotation={[Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.027, 12]} />
      <meshStandardMaterial
        color="#fff2d6"
        emissive="#ffca7a"
        emissiveIntensity={isEvening ? 2.6 : 0.25}
      />
    </mesh>
    <pointLight position={[0, 0, 0.16]} intensity={isEvening ? 1.4 : 0} distance={3.8} color="#ffd08a" />
    {/* Soft architectural wall-wash light cones (up & down) */}
    <group visible={isEvening}>
      <mesh position={[0, 0.36, 0.02]}>
        <coneGeometry args={[0.26, 0.56, 16, 1, true]} />
        <meshBasicMaterial color="#ffd79a" transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -0.38, 0.02]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.28, 0.6, 16, 1, true]} />
        <meshBasicMaterial color="#ffd79a" transparent opacity={0.16} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  </group>
);

/** Realistic split-AC outdoor condenser unit with fan grille, wall brackets & insulated pipe outlet */
const SplitACUnit: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    {/* Main powder-coated off-white condenser housing */}
    <mesh castShadow receiveShadow>
      <boxGeometry args={[0.76, 0.52, 0.27]} />
      <meshStandardMaterial color="#e7e3db" roughness={0.48} metalness={0.12} />
    </mesh>
    {/* Top cap rim */}
    <mesh position={[0, 0.265, 0]}>
      <boxGeometry args={[0.78, 0.02, 0.29]} />
      <meshStandardMaterial color="#dad5cc" roughness={0.52} />
    </mesh>
    {/* Dark circular fan shroud & rotor */}
    <mesh position={[-0.12, 0, 0.138]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.19, 0.19, 0.014, 24]} />
      <meshStandardMaterial color="#25282e" roughness={0.5} metalness={0.35} />
    </mesh>
    {/* Horizontal protective fan grille bars */}
    {[-0.13, -0.065, 0, 0.065, 0.13].map((gy, idx) => (
      <mesh key={idx} position={[-0.12, gy, 0.148]}>
        <boxGeometry args={[0.35, 0.009, 0.008]} />
        <meshStandardMaterial color="#3c4048" roughness={0.45} metalness={0.4} />
      </mesh>
    ))}
    {/* Right-side control & refrigerant valve cover */}
    <mesh position={[0.25, -0.04, 0.138]}>
      <boxGeometry args={[0.16, 0.34, 0.016]} />
      <meshStandardMaterial color="#d2cdc4" roughness={0.55} />
    </mesh>
    {/* Refrigerant insulated trunking & wall outlet sleeve */}
    <mesh position={[0.35, -0.06, -0.08]} castShadow>
      <boxGeometry args={[0.055, 0.22, 0.12]} />
      <meshStandardMaterial color="#d6d1c8" roughness={0.7} />
    </mesh>
    <mesh position={[0.35, 0.06, -0.125]}>
      <boxGeometry args={[0.09, 0.09, 0.03]} />
      <meshStandardMaterial color="#cbc6bd" roughness={0.75} />
    </mesh>
    {/* Steel L-brackets mounting upward behind unit, clear of sunshade ledges below */}
    {[-0.24, 0.24].map((bx, idx) => (
      <group key={idx} position={[bx, -0.275, -0.04]}>
        <mesh>
          <boxGeometry args={[0.035, 0.035, 0.29]} />
          <meshStandardMaterial color="#555962" metalness={0.5} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.08, -0.125]}>
          <boxGeometry args={[0.035, 0.16, 0.03]} />
          <meshStandardMaterial color="#555962" metalness={0.5} roughness={0.45} />
        </mesh>
      </group>
    ))}
  </group>
);

/** Outdoor rear-porch sink counter, faucet, bin & towel bar (backside_view.png) */
const OutdoorWashbasin: React.FC<{
  position: [number, number, number];
}> = ({ position }) => (
  <group position={position}>
    <mesh position={[0.2, 0.82, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.42, 0.06, 0.56]} />
      <meshStandardMaterial color="#bdb7ac" roughness={0.78} />
    </mesh>
    {[-0.2, 0.2].map((bz, i) => (
      <mesh key={i} position={[0.12, 0.72, bz]} castShadow>
        <boxGeometry args={[0.26, 0.14, 0.035]} />
        <meshStandardMaterial color="#7d7870" roughness={0.7} />
      </mesh>
    ))}
    <mesh position={[0.21, 0.9, 0]} castShadow>
      <boxGeometry args={[0.32, 0.12, 0.4]} />
      <meshStandardMaterial color="#f5f4f0" roughness={0.22} metalness={0.05} />
    </mesh>
    <mesh position={[0.21, 0.962, 0]}>
      <boxGeometry args={[0.25, 0.01, 0.33]} />
      <meshStandardMaterial color="#dedbd3" roughness={0.3} />
    </mesh>
    <mesh position={[0.08, 1.03, 0]}>
      <cylinderGeometry args={[0.012, 0.015, 0.16, 12]} />
      <meshStandardMaterial color="#d4d8de" metalness={0.85} roughness={0.18} />
    </mesh>
    <mesh position={[0.14, 1.1, 0]} rotation={[0, 0, -Math.PI / 2]}>
      <cylinderGeometry args={[0.01, 0.01, 0.12, 10]} />
      <meshStandardMaterial color="#d4d8de" metalness={0.85} roughness={0.18} />
    </mesh>
    <mesh position={[0.2, 0.19, 0.12]} castShadow>
      <cylinderGeometry args={[0.12, 0.1, 0.38, 16]} />
      <meshStandardMaterial color="#2a2d33" roughness={0.75} />
    </mesh>
    <mesh position={[0.04, 1.1, -0.44]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.008, 0.008, 0.28, 10]} />
      <meshStandardMaterial color="#c8cdd4" metalness={0.8} roughness={0.22} />
    </mesh>
    <mesh position={[0.06, 0.95, -0.44]} castShadow>
      <boxGeometry args={[0.025, 0.3, 0.18]} />
      <meshStandardMaterial color="#f2efe8" roughness={0.92} />
    </mesh>
  </group>
);

export const ExteriorArchitecture: React.FC<ExteriorArchitectureProps> = ({
  showRoofAndShell,
  showFullSite,
  showUpper = showRoofAndShell,
  isEvening,
}) => {
  const brickPBR = useMemo(() => getBrickTextures(), []);
  const stuccoPBR = useMemo(() => getStuccoTextures(), []);
  const teakPBR = useMemo(() => getTeakTextures(), []);
  const paverPBR = useMemo(() => getGrassPaverTextures(), []);
  const asphaltPBR = useMemo(() => getAsphaltTextures(), []);
  const roofShinglePBR = useMemo(() => getRoofShingleTextures(), []);
  const terracottaPBR = useMemo(() => getTerracottaTileTextures(), []);
  const lawnTex = useMemo(() => getLawnTexture(), []);

  /* ------------------------------------------------------------------------
   * 1. UNIFIED LEFT GABLE + SCULPTURAL OVAL-ARCH FACADE + SIDE ARCH RETURN
   * ------------------------------------------------------------------------ */
  const { unifiedGableArchGeo, archSoffitGeo, archApexCrescentGeo, leftSideArchGeo } = useMemo(() => {
    const w = 4.6;
    const cx = 2.3;
    const rx = 1.46;

    const exactShape = new THREE.Shape();
    exactShape.moveTo(0, 1.45);
    exactShape.lineTo(0, 3.72);
    exactShape.lineTo(cx, 5.92);
    exactShape.lineTo(w, 3.72);
    exactShape.lineTo(w, 1.45);
    exactShape.bezierCurveTo(w, 0.38, cx + 1.35, 0.0, cx, 0.0);
    exactShape.bezierCurveTo(cx - 1.35, 0.0, 0, 0.38, 0, 1.45);
    exactShape.closePath();

    const hTop = 2.35;
    const sillY = 0.82;
    const holeFlat = new THREE.Path();
    holeFlat.moveTo(cx - rx, sillY + 0.35);
    holeFlat.quadraticCurveTo(cx - rx, sillY, cx - rx + 0.35, sillY);
    holeFlat.lineTo(cx + rx - 0.35, sillY);
    holeFlat.quadraticCurveTo(cx + rx, sillY, cx + rx, sillY + 0.35);
    holeFlat.lineTo(cx + rx, hTop);
    holeFlat.absarc(cx, hTop, rx, 0, Math.PI, false);
    holeFlat.closePath();

    exactShape.holes.push(holeFlat);

    const facadeGeo = new THREE.ExtrudeGeometry(exactShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3,
      curveSegments: 40,
    });

    const archPts: Array<[number, number]> = [];
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI;
      const ax = 0.6 + cx + Math.cos(ang) * (rx + 0.015);
      const ay = 2.55 + hTop + Math.sin(ang) * (rx + 0.015);
      archPts.push([ax, ay]);
    }
    const { innerGeo: soffit } = createSweptProfileGeometry(archPts, 8.16, 9.05, 0.03, 1.4, 1.2);

    // Seal the y = 6.27..6.375m apex crescent above uw-master-balcony-wall (z = 8.09..8.31)
    const rApex = rx + 0.015;
    const apexCy = 2.55 + hTop;
    const wallTopY = HOUSE_META.upperElevation + HOUSE_META.upperHeight;
    const theta1 = Math.asin((wallTopY - apexCy) / rApex);
    const theta2 = Math.PI - theta1;
    const crescentShape = new THREE.Shape();
    crescentShape.absarc(0.6 + cx, apexCy, rApex, theta1, theta2, false);
    crescentShape.closePath();
    const crescentGeo = new THREE.ExtrudeGeometry(crescentShape, {
      depth: 0.22,
      bevelEnabled: false,
      curveSegments: 24,
    });

    const sideArch = new THREE.Shape();
    sideArch.moveTo(0, 0);
    sideArch.lineTo(0.82, 0);
    sideArch.lineTo(0.82, 1.58);
    sideArch.lineTo(0, 1.58);
    sideArch.closePath();
    const sideHole = new THREE.Path();
    sideHole.moveTo(0.18, 0.1);
    sideHole.lineTo(0.64, 0.1);
    sideHole.lineTo(0.64, 0.96);
    sideHole.absarc(0.41, 0.96, 0.23, 0, Math.PI, false);
    sideHole.closePath();
    sideArch.holes.push(sideHole);
    const sideArchGeo = new THREE.ExtrudeGeometry(sideArch, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 20,
    });

    return {
      unifiedGableArchGeo: facadeGeo,
      archSoffitGeo: soffit,
      archApexCrescentGeo: crescentGeo,
      leftSideArchGeo: sideArchGeo,
    };
  }, []);

  /* ------------------------------------------------------------------------
   * 2. DEEP MITERED PITCHED GABLE ROOF (16.6m span: z = -6.75 .. 9.85)
   *    Along z=-5.0..6.6, right slope stops cleanly at x=5.20 (y=6.32m) above
   *    Bedroom 3 / Bath 2 ceiling (y=6.27m) so exterior eaves never poke indoors;
   *    front (z=6.6..9.85) & rear (z=-6.75..-5.0) keep full 2.82m right overhang.
   * ------------------------------------------------------------------------ */
  const {
    gableRoofShellGeo,
    gableRoofTrimGeo,
    gableRoofSoffitGeo,
    gableRightWingShellGeo,
    gableRightWingSoffitGeo,
    rearGableGeo,
  } = useMemo(() => {
    const ridgeX = 2.9;
    const ridgeY = 8.52;
    const slope = 2.2 / 2.3;
    const halfSpan = 2.82;
    const eaveY = ridgeY - halfSpan * slope;
    const rightWallX = 5.2;
    const rightMeetY = ridgeY - (rightWallX - ridgeX) * slope; // 6.32m (> 6.27m flat roof)
    const roofDepth = 16.6;

    const outer = new THREE.Shape();
    outer.moveTo(ridgeX - halfSpan, eaveY + 0.02);
    outer.lineTo(ridgeX, ridgeY + 0.02);
    outer.lineTo(rightWallX, rightMeetY + 0.02);
    outer.lineTo(rightWallX, rightMeetY + 0.11);
    outer.lineTo(ridgeX, ridgeY + 0.15);
    outer.lineTo(ridgeX - halfSpan - 0.06, eaveY + 0.11);
    outer.closePath();

    const shellGeo = new THREE.ExtrudeGeometry(outer, {
      depth: roofDepth,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    const sUv = shellGeo.attributes.uv;
    const sPos = shellGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const px = sPos.getX(i);
      const py = sPos.getY(i);
      const pz = sPos.getZ(i);
      const slopeDist = Math.hypot(px - ridgeX, py - ridgeY);
      sUv.setXY(i, pz * 0.42, slopeDist * 0.55);
    }
    sUv.needsUpdate = true;

    const trimShape = new THREE.Shape();
    trimShape.moveTo(ridgeX - halfSpan - 0.02, eaveY);
    trimShape.lineTo(ridgeX, ridgeY);
    trimShape.lineTo(ridgeX + halfSpan + 0.02, eaveY);
    trimShape.lineTo(ridgeX + halfSpan + 0.08, eaveY + 0.12);
    trimShape.lineTo(ridgeX, ridgeY + 0.17);
    trimShape.lineTo(ridgeX - halfSpan - 0.08, eaveY + 0.12);
    trimShape.closePath();
    const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
      depth: 0.14,
      bevelEnabled: false,
    });

    const soffit = new THREE.Shape();
    soffit.moveTo(ridgeX - halfSpan + 0.04, eaveY - 0.03);
    soffit.lineTo(ridgeX, ridgeY - 0.04);
    soffit.lineTo(rightWallX, rightMeetY - 0.02);
    soffit.lineTo(rightWallX, rightMeetY + 0.02);
    soffit.lineTo(ridgeX, ridgeY + 0.02);
    soffit.lineTo(ridgeX - halfSpan + 0.04, eaveY + 0.02);
    soffit.closePath();

    const soffitGeo = new THREE.ExtrudeGeometry(soffit, {
      depth: roofDepth - 0.14,
      bevelEnabled: false,
    });
    const uvAttr = soffitGeo.attributes.uv;
    const posAttr = soffitGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const pz = posAttr.getZ(i);
      uvAttr.setXY(i, px * 0.45, pz * 0.35);
    }
    uvAttr.needsUpdate = true;

    // Right overhang extension for front (z=6.6..9.85) & rear (z=-6.75..-5.0)
    const rightWingOuter = new THREE.Shape();
    rightWingOuter.moveTo(rightWallX, rightMeetY + 0.02);
    rightWingOuter.lineTo(ridgeX + halfSpan, eaveY + 0.02);
    rightWingOuter.lineTo(ridgeX + halfSpan + 0.06, eaveY + 0.11);
    rightWingOuter.lineTo(rightWallX, rightMeetY + 0.11);
    rightWingOuter.closePath();
    const rightWingShell = new THREE.ExtrudeGeometry(rightWingOuter, {
      depth: 1,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    const rUv = rightWingShell.attributes.uv;
    const rPos = rightWingShell.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const px = rPos.getX(i);
      const py = rPos.getY(i);
      const pz = rPos.getZ(i);
      rUv.setXY(i, pz * 0.42, Math.hypot(px - ridgeX, py - ridgeY) * 0.55);
    }
    rUv.needsUpdate = true;

    const rightWingSoffitShape = new THREE.Shape();
    rightWingSoffitShape.moveTo(rightWallX, rightMeetY - 0.02);
    rightWingSoffitShape.lineTo(ridgeX + halfSpan - 0.04, eaveY - 0.03);
    rightWingSoffitShape.lineTo(ridgeX + halfSpan - 0.04, eaveY + 0.02);
    rightWingSoffitShape.lineTo(rightWallX, rightMeetY + 0.02);
    rightWingSoffitShape.closePath();
    const rightWingSoffit = new THREE.ExtrudeGeometry(rightWingSoffitShape, {
      depth: 1,
      bevelEnabled: false,
    });
    const rsUv = rightWingSoffit.attributes.uv;
    const rsPos = rightWingSoffit.attributes.position;
    for (let i = 0; i < rsPos.count; i++) {
      rsUv.setXY(i, rsPos.getX(i) * 0.45, rsPos.getZ(i) * 0.35);
    }
    rsUv.needsUpdate = true;

    const rearShape = new THREE.Shape();
    rearShape.moveTo(0, 0);
    rearShape.lineTo(4.6, 0);
    rearShape.lineTo(2.3, 2.2);
    rearShape.closePath();
    const rearGeo = new THREE.ExtrudeGeometry(rearShape, { depth: 0.22, bevelEnabled: false });

    return {
      gableRoofShellGeo: shellGeo,
      gableRoofTrimGeo: trimGeo,
      gableRoofSoffitGeo: soffitGeo,
      gableRightWingShellGeo: rightWingShell,
      gableRightWingSoffitGeo: rightWingSoffit,
      rearGableGeo: rearGeo,
    };
  }, []);

  /* ------------------------------------------------------------------------
   * 3. SWEEPING CURVED CARPORT CANOPY + TEAK SOFFIT + STANDING-SEAM RIBS
   *    Left vertical leg runs z = 7.45..10.45 clear of Entry Porch Plinth (z <= 7.35),
   *    while canopy spans z = 6.72..10.45 below u-terrace slab (y < 3.10)
   * ------------------------------------------------------------------------ */
  const {
    carportOuterGeo,
    carportSoffitGeo,
    carportRibGeo,
    carportLegOuterGeo,
    carportLegSoffitGeo,
    carportLegRibGeo,
  } = useMemo(() => {
    const legPts: Array<[number, number]> = [
      [5.56, 0.0],
      [5.56, 1.8],
    ];
    const { outerGeo: legOuterGeo, innerGeo: legInnerGeo } = createSweptProfileGeometry(
      legPts,
      7.45,
      10.45,
      0.21,
      0.45,
      0.4
    );
    const { outerGeo: legRibGeo } = createSweptProfileGeometry(legPts, -0.022, 0.022, 0.245, 0.45, 0.4);

    const curve = new THREE.CubicBezierCurve(
      new THREE.Vector2(5.56, 1.8),
      new THREE.Vector2(5.56, 2.46),
      new THREE.Vector2(5.88, 2.84),
      new THREE.Vector2(6.75, 2.84)
    );
    const leftPts = curve.getPoints(24).map((p): [number, number] => [p.x, p.y]);
    const rightCurve = new THREE.CubicBezierCurve(
      new THREE.Vector2(10.45, 2.84),
      new THREE.Vector2(11.2, 2.84),
      new THREE.Vector2(11.62, 2.74),
      new THREE.Vector2(11.82, 2.48)
    );
    const rightPts = rightCurve.getPoints(16).map((p): [number, number] => [p.x, p.y]);

    const allPts: Array<[number, number]> = [...leftPts, ...rightPts];
    const { outerGeo, innerGeo } = createSweptProfileGeometry(allPts, 6.72, 10.45, 0.21, 0.45, 0.4);
    const { outerGeo: ribGeo } = createSweptProfileGeometry(allPts, -0.022, 0.022, 0.245, 0.45, 0.4);
    return {
      carportOuterGeo: outerGeo,
      carportSoffitGeo: innerGeo,
      carportRibGeo: ribGeo,
      carportLegOuterGeo: legOuterGeo,
      carportLegSoffitGeo: legInnerGeo,
      carportLegRibGeo: legRibGeo,
    };
  }, []);

  /* ------------------------------------------------------------------------
   * 4. DEEP UPPER-RIGHT CURVED BRICK CORNERS + SWEEPING PARAPET + FLAT ROOF SLAB
   * ------------------------------------------------------------------------ */
  const {
    frontBrickCornerGeo,
    rearBrickCornerGeo,
    sweepingParapetGeo,
    rightWingWallGeo,
    flatRoofSlabGeo,
  } = useMemo(() => {
    const r = 1.15;
    const cx = 9.85;

    // Front-right curved brick corner: (9.85, 6.60) -> (11.00, 5.45)
    const frontPts: Array<[number, number]> = [];
    for (let i = 0; i <= 18; i++) {
      const ang = Math.PI / 2 - (i / 18) * (Math.PI / 2);
      frontPts.push([cx + Math.cos(ang) * r, 5.45 + Math.sin(ang) * r]);
    }
    const frontBrick = createCurvedBrickWallGeometry(
      frontPts,
      HOUSE_META.upperElevation,
      HOUSE_META.upperElevation + HOUSE_META.upperHeight,
      0.22
    );

    // Back-right curved brick corner: (11.00, -3.85) -> (9.85, -5.00)
    const rearPts: Array<[number, number]> = [];
    for (let i = 0; i <= 18; i++) {
      const ang = -(i / 18) * (Math.PI / 2);
      rearPts.push([cx + Math.cos(ang) * r, -3.85 + Math.sin(ang) * r]);
    }
    const rearBrick = createCurvedBrickWallGeometry(
      rearPts,
      HOUSE_META.upperElevation,
      HOUSE_META.upperElevation + HOUSE_META.upperHeight,
      0.22
    );

    // Sweeping sculptural white stucco ribbon parapet across upper-right front (west bevel flush at x=5.20)
    const pShape = new THREE.Shape();
    pShape.moveTo(0, 0);
    pShape.lineTo(6.185, 0);
    pShape.lineTo(6.185, 0.82);
    pShape.bezierCurveTo(4.515, 0.82, 2.865, 1.72, 0, 1.56);
    pShape.closePath();
    const parapet = new THREE.ExtrudeGeometry(pShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.015,
      bevelSegments: 3,
      curveSegments: 36,
    });

    // Right-hand sweeping concave white wing wall behind V-columns (trimmed to z = 6.785..8.55)
    const wShape = new THREE.Shape();
    wShape.moveTo(0, 0);
    wShape.lineTo(1.735, 0);
    wShape.lineTo(1.735, 1.38);
    wShape.bezierCurveTo(0.94, 1.38, 0.325, 2.05, 0, 2.88);
    wShape.closePath();
    const wing = new THREE.ExtrudeGeometry(wShape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
      curveSegments: 24,
    });

    // Deep cantilevered flat concrete roof slab (z = -5.65 .. 7.25) with rounded corners,
    // trimmed cleanly at x >= 5.217 and notched behind the pitched gable right-eave wings
    const slabR = 1.8;
    const slab = new THREE.Shape();
    slab.moveTo(5.235, 5.09);
    slab.lineTo(5.83, 5.09);
    slab.lineTo(5.83, 5.65);
    slab.lineTo(9.85, 5.65);
    slab.absarc(9.85, 3.85, slabR, Math.PI / 2, 0, true);
    slab.lineTo(11.65, -5.45);
    slab.absarc(9.85, -5.45, slabR, 0, -Math.PI / 2, true);
    slab.lineTo(5.83, -7.25);
    slab.lineTo(5.83, -6.67);
    slab.lineTo(5.235, -6.67);
    slab.closePath();

    const flatRoof = new THREE.ExtrudeGeometry(slab, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 2,
      curveSegments: 28,
    });

    return {
      frontBrickCornerGeo: frontBrick,
      rearBrickCornerGeo: rearBrick,
      sweepingParapetGeo: parapet,
      rightWingWallGeo: wing,
      flatRoofSlabGeo: flatRoof,
    };
  }, []);

  const stuccoMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      map: stuccoPBR.map,
      normalMap: stuccoPBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: stuccoPBR.roughnessMap,
      roughness: 0.88,
    });
    patchStuccoMaterial(m);
    return m;
  }, [stuccoPBR]);

  const brickMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      map: brickPBR.map,
      normalMap: brickPBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: brickPBR.roughnessMap,
      roughness: 0.85,
    });
    patchBrickMaterial(m);
    return m;
  }, [brickPBR]);

  const lawnMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      map: lawnTex,
      roughness: 0.94,
    });
    patchLawnMaterial(m);
    return m;
  }, [lawnTex]);

  useEffect(() => {
    return () => {
      unifiedGableArchGeo.dispose();
      archSoffitGeo.dispose();
      archApexCrescentGeo.dispose();
      leftSideArchGeo.dispose();
      gableRoofShellGeo.dispose();
      gableRoofTrimGeo.dispose();
      gableRoofSoffitGeo.dispose();
      gableRightWingShellGeo.dispose();
      gableRightWingSoffitGeo.dispose();
      rearGableGeo.dispose();
      carportOuterGeo.dispose();
      carportSoffitGeo.dispose();
      carportRibGeo.dispose();
      carportLegOuterGeo.dispose();
      carportLegSoffitGeo.dispose();
      carportLegRibGeo.dispose();
      frontBrickCornerGeo.dispose();
      rearBrickCornerGeo.dispose();
      sweepingParapetGeo.dispose();
      rightWingWallGeo.dispose();
      flatRoofSlabGeo.dispose();
    };
  }, [
    unifiedGableArchGeo,
    archSoffitGeo,
    archApexCrescentGeo,
    leftSideArchGeo,
    gableRoofShellGeo,
    gableRoofTrimGeo,
    gableRoofSoffitGeo,
    gableRightWingShellGeo,
    gableRightWingSoffitGeo,
    rearGableGeo,
    carportOuterGeo,
    carportSoffitGeo,
    carportRibGeo,
    carportLegOuterGeo,
    carportLegSoffitGeo,
    carportLegRibGeo,
    frontBrickCornerGeo,
    rearBrickCornerGeo,
    sweepingParapetGeo,
    rightWingWallGeo,
    flatRoofSlabGeo,
  ]);

  useEffect(() => {
    return () => {
      stuccoMat.dispose();
    };
  }, [stuccoMat]);

  useEffect(() => {
    return () => {
      brickMat.dispose();
    };
  }, [brickMat]);

  useEffect(() => {
    return () => {
      lawnMat.dispose();
    };
  }, [lawnMat]);

  const teakProps = {
    map: teakPBR.map,
    normalMap: teakPBR.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: teakPBR.roughnessMap,
    roughness: 0.58,
  };

  const roofShingleProps = {
    map: roofShinglePBR.map,
    normalMap: roofShinglePBR.normalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: roofShinglePBR.roughnessMap,
    roughness: 0.76,
  };

  const terracottaProps = {
    map: terracottaPBR.map,
    normalMap: terracottaPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: terracottaPBR.roughnessMap,
    roughness: 0.52,
  };

  return (
    <group>
      {/* ================= GROUND PLANE, DRIVEWAYS, SIDE PAVERS & BOUNDARIES ================= */}
      {showFullSite ? (
        <group>
          {/* Lush Tropical Site Lawn (world-space anti-tiling macro variation) */}
          <mesh position={[6.0, -0.05, 0.0]} rotation={[-Math.PI / 2, 0, 0]} material={lawnMat} receiveShadow>
            <planeGeometry args={[72, 72]} />
          </mesh>

          {/* Asphalt Roadway in Front */}
          <mesh position={[6.0, -0.03, 13.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[72, 5.4]} />
            <meshStandardMaterial
              map={asphaltPBR.map}
              normalMap={asphaltPBR.normalMap}
              normalScale={new THREE.Vector2(1.0, 1.0)}
              roughnessMap={asphaltPBR.roughnessMap}
              roughness={0.88}
            />
          </mesh>
          {[-8, -4, 0, 4, 8, 12, 16, 20].map((lx, i) => (
            <mesh key={i} position={[lx, -0.022, 13.8]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.8, 0.09]} />
              <meshStandardMaterial color="#d4cfc4" roughness={0.85} />
            </mesh>
          ))}

          {/* Concrete Sidewalk, Expansion Joints & Utility Pole (front_view.png) */}
          <mesh position={[6.0, -0.005, 10.75]} receiveShadow>
            <boxGeometry args={[32, 0.07, 0.65]} />
            <meshStandardMaterial color="#cbc6bb" roughness={0.84} />
          </mesh>
          <mesh position={[6.0, 0.01, 11.02]} receiveShadow>
            <boxGeometry args={[32, 0.09, 0.14]} />
            <meshStandardMaterial color="#bab4a8" roughness={0.86} />
          </mesh>
          {Array.from({ length: 18 }).map((_, jIdx) => (
            <mesh key={`joint-${jIdx}`} position={[-6.0 + jIdx * 1.4, 0.031, 10.75]}>
              <boxGeometry args={[0.02, 0.006, 0.64]} />
              <meshStandardMaterial color="#9e988c" roughness={0.92} />
            </mesh>
          ))}
          {/* Front-left weathered concrete utility pole & municipal notice plaque */}
          <group position={[0.05, 0, 10.88]}>
            <mesh position={[0, 3.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.17, 6.2, 0.17]} />
              <meshStandardMaterial color="#9c978d" roughness={0.9} />
            </mesh>
            <mesh position={[0, 1.85, 0.092]}>
              <boxGeometry args={[0.18, 0.36, 0.015]} />
              <meshStandardMaterial color="#eab308" roughness={0.65} />
            </mesh>
            <mesh position={[0, 1.25, 0.092]}>
              <boxGeometry args={[0.12, 0.2, 0.015]} />
              <meshStandardMaterial color="#e5e7eb" roughness={0.6} />
            </mesh>
          </group>

          {/* Permeable Grass-Grid Paver Driveway (Front Carport + Deep Right & Left Side Garden Paths) */}
          <mesh position={[8.3, 0.01, 8.58]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[6.85, 4.05]} />
            <meshStandardMaterial
              map={paverPBR.map}
              normalMap={paverPBR.normalMap}
              normalScale={new THREE.Vector2(1.1, 1.1)}
              roughnessMap={paverPBR.roughnessMap}
              roughness={0.86}
            />
          </mesh>
          {/* Deep Right Side Grass-Grid Path (z: -6.2 .. 6.6) */}
          <mesh position={[12.85, 0.008, 0.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[1.75, 12.8]} />
            <meshStandardMaterial
              map={paverPBR.map}
              normalMap={paverPBR.normalMap}
              normalScale={new THREE.Vector2(1.1, 1.1)}
              roughnessMap={paverPBR.roughnessMap}
              roughness={0.86}
            />
          </mesh>
          {/* Deep Left Side Courtyard Grass-Grid Path (z: -6.2 .. 8.8) */}
          <mesh position={[-0.75, 0.008, 1.3]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[1.75, 15.0]} />
            <meshStandardMaterial
              map={paverPBR.map}
              normalMap={paverPBR.normalMap}
              normalScale={new THREE.Vector2(1.1, 1.1)}
              roughnessMap={paverPBR.roughnessMap}
              roughness={0.86}
            />
          </mesh>

          {/* Concrete Stepping Stones along Deep Left & Right Side Garden Paths */}
          {Array.from({ length: 21 }).map((_, idx) => (
            <React.Fragment key={`side-step-${idx}`}>
              <mesh position={[0.14, 0.014, -5.8 + idx * 0.72]} receiveShadow>
                <boxGeometry args={[0.38, 0.025, 0.38]} />
                <meshStandardMaterial color="#cac3b6" roughness={0.86} />
              </mesh>
              <mesh position={[12.02, 0.014, -5.8 + idx * 0.72]} receiveShadow>
                <boxGeometry args={[0.38, 0.025, 0.38]} />
                <meshStandardMaterial color="#cac3b6" roughness={0.86} />
              </mesh>
            </React.Fragment>
          ))}

          {/* Crisp Stone Driveway Border Curbs (z = 6.55..10.425, clear of sidewalk z >= 10.425) */}
          <mesh position={[4.86, 0.02, 8.4875]} receiveShadow>
            <boxGeometry args={[0.12, 0.06, 3.875]} />
            <meshStandardMaterial color="#c2bdb2" roughness={0.82} />
          </mesh>

          {/* Front Garden Soil & River-Pebble Mulch Bed */}
          <mesh position={[2.2, 0.015, 9.42]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[4.4, 2.05]} />
            <meshStandardMaterial color="#3d3024" roughness={0.96} />
          </mesh>

          {/* ================= FRONT, SIDE & REAR BOUNDARY WALLS ================= */}
          <group>
            {/* Front-Left Stucco Boundary Wall, Louvre Screen, Brick Pier & Teak Gate (front_view.png) */}
            <mesh position={[2.0, 0.25, 10.42]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[3.4, 0.5, 0.2]} />
            </mesh>
            <mesh position={[0.45, 0.72, 10.42]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[0.48, 1.44, 0.24]} />
            </mesh>
            <mesh position={[3.08, 0.72, 10.42]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[0.62, 1.44, 0.22]} />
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
            <mesh position={[3.68, 0.72, 10.42]} material={brickMat} castShadow receiveShadow>
              <boxGeometry args={[0.62, 1.44, 0.26]} />
            </mesh>
            <mesh position={[3.68, 1.46, 10.42]} castShadow>
              <boxGeometry args={[0.68, 0.06, 0.3]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>

            {/* Warm Teak Pedestrian Entry Gate */}
            <mesh position={[4.2, 0.72, 10.42]} castShadow receiveShadow>
              <boxGeometry args={[0.4, 1.4, 0.06]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[4.08, 0.76, 10.46]}>
              <boxGeometry args={[0.025, 0.22, 0.03]} />
              <meshStandardMaterial color="#18181b" metalness={0.7} roughness={0.3} />
            </mesh>

            {/* Front-Right Boundary Wall, Return Wall & Sweeping Wing Wall */}
            <mesh position={[11.82, 0.72, 9.65]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[0.2, 1.44, 2.2]} />
            </mesh>
            <mesh position={[11.82, 1.46, 9.66]}>
              <boxGeometry args={[0.24, 0.06, 2.22]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>
            <mesh position={[12.885, 0.72, 8.55]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[1.93, 1.44, 0.2]} />
            </mesh>
            <mesh position={[12.885, 1.46, 8.55]}>
              <boxGeometry args={[1.89, 0.06, 0.24]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>
            <mesh
              geometry={rightWingWallGeo}
              position={[11.72, 0, 8.535]}
              rotation={[0, Math.PI / 2, 0]}
              material={stuccoMat}
              castShadow
              receiveShadow
            />

            {/* Left Property Boundary Wall (x = -1.9, z: -22.0 .. 10.42) */}
            <mesh position={[-1.9, 0.72, -5.79]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[0.2, 1.44, 32.42]} />
            </mesh>
            <mesh position={[-1.9, 1.46, -5.79]}>
              <boxGeometry args={[0.24, 0.06, 32.46]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>
            <mesh position={[-0.82, 0.72, 10.42]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[2.16, 1.44, 0.2]} />
            </mesh>

            {/* Right Property Boundary Wall (x = 13.95, z: -22.0 .. 8.65) */}
            <mesh position={[13.95, 0.72, -6.6725]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[0.2, 1.44, 30.645]} />
            </mesh>
            <mesh position={[13.95, 1.46, -6.6725]}>
              <boxGeometry args={[0.24, 0.06, 30.685]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>

            {/* Rear Property Boundary Wall (z = -22.0, behind Back camera) */}
            <mesh position={[6.02, 0.72, -22.0]} material={stuccoMat} castShadow receiveShadow>
              <boxGeometry args={[16.05, 1.44, 0.2]} />
            </mesh>
            <mesh position={[6.02, 1.46, -22.0]}>
              <boxGeometry args={[16.1, 0.06, 0.24]} />
              <meshStandardMaterial color="#dcd6ca" roughness={0.78} />
            </mesh>
          </group>

          {/* ================= BACKYARD STEPPING STONES, REAR PORCH & SIDE ENTRY STEPS ================= */}
          <group>
            {/* 2 Lower Terracotta-Tiled Steps leading down from Back Porch (g-deck at -6.5..-4.8, y=0.36) */}
            <mesh position={[3.2, 0.12, -6.68]} castShadow receiveShadow>
              <boxGeometry args={[3.2, 0.24, 0.36]} />
              <meshStandardMaterial {...terracottaProps} />
            </mesh>
            <mesh position={[3.2, 0.06, -7.04]} castShadow receiveShadow>
              <boxGeometry args={[3.2, 0.12, 0.36]} />
              <meshStandardMaterial {...terracottaProps} />
            </mesh>

            {/* Two parallel columns of square stepping stones across backyard grass */}
            {Array.from({ length: 6 }).map((_, idx) => (
              <React.Fragment key={`back-stone-${idx}`}>
                <mesh position={[2.65, 0.015, -7.55 - idx * 0.62]} receiveShadow>
                  <boxGeometry args={[0.46, 0.03, 0.46]} />
                  <meshStandardMaterial color="#c49d7d" roughness={0.85} />
                </mesh>
                <mesh position={[3.75, 0.015, -7.55 - idx * 0.62]} receiveShadow>
                  <boxGeometry args={[0.46, 0.03, 0.46]} />
                  <meshStandardMaterial color="#c49d7d" roughness={0.85} />
                </mesh>
              </React.Fragment>
            ))}

            {/* Left Side Door Steps (2 steps at x = 0.0..0.55, z = 4.0..5.0) */}
            <mesh position={[0.32, 0.11, 4.5]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.22, 1.1]} />
              <meshStandardMaterial color="#d2ccc0" roughness={0.8} />
            </mesh>
            <mesh position={[0.14, 0.055, 4.5]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.11, 1.1]} />
              <meshStandardMaterial color="#d2ccc0" roughness={0.8} />
            </mesh>

            {/* Right Side Door Steps (3 steps at x = 11.4..12.15, z = 2.9..3.9) */}
            <mesh position={[11.68, 0.14, 3.4]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.28, 1.1]} />
              <meshStandardMaterial color="#d2ccc0" roughness={0.8} />
            </mesh>
            <mesh position={[11.88, 0.095, 3.4]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.19, 1.1]} />
              <meshStandardMaterial color="#d2ccc0" roughness={0.8} />
            </mesh>
            <mesh position={[12.08, 0.048, 3.4]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.095, 1.1]} />
              <meshStandardMaterial color="#d2ccc0" roughness={0.8} />
            </mesh>
          </group>

          {/* ================= CARPORT CANOPY, TEAK SOFFIT & V-COLUMNS ================= */}
          <group>
            <mesh geometry={carportOuterGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                color="#26292e"
                roughness={0.38}
                metalness={0.4}
                clearcoat={0.35}
                clearcoatRoughness={0.35}
              />
            </mesh>
            <mesh geometry={carportLegOuterGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                color="#26292e"
                roughness={0.38}
                metalness={0.4}
                clearcoat={0.35}
                clearcoatRoughness={0.35}
              />
            </mesh>
            {/* Segmented Standing-Seam Canopy Ribs (leg ribs only for z >= 7.45 clear of entry plinth) */}
            {[6.82, 7.22, 7.62, 8.04, 8.46, 8.88, 9.32, 9.76, 10.22].map((rz, rIdx) => (
              <group key={`car-rib-${rIdx}`} position={[0, 0, rz]}>
                <mesh geometry={carportRibGeo} castShadow>
                  <meshStandardMaterial color="#1b1d22" metalness={0.55} roughness={0.36} />
                </mesh>
                {rz >= 7.45 && (
                  <mesh geometry={carportLegRibGeo} castShadow>
                    <meshStandardMaterial color="#1b1d22" metalness={0.55} roughness={0.36} />
                  </mesh>
                )}
              </group>
            ))}
            <mesh geometry={carportSoffitGeo} receiveShadow>
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh geometry={carportLegSoffitGeo} receiveShadow>
              <meshStandardMaterial {...teakProps} />
            </mesh>

            {[
              [6.35, 2.82, 7.6],
              [9.45, 2.82, 7.6],
              [6.35, 2.82, 9.35],
              [9.45, 2.82, 9.35],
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

            {/* Angled Steel V-Columns, Gusset Baseplate & Anchor Bolts on Right */}
            <mesh position={[11.52, 0.05, 9.88]} receiveShadow>
              <boxGeometry args={[0.38, 0.1, 0.42]} />
              <meshStandardMaterial color="#9e998e" roughness={0.8} />
            </mesh>
            <mesh position={[11.52, 0.108, 9.88]}>
              <boxGeometry args={[0.3, 0.018, 0.34]} />
              <meshStandardMaterial color="#1f2227" metalness={0.7} roughness={0.35} />
            </mesh>
            {[
              [11.4, 9.75],
              [11.64, 9.75],
              [11.4, 10.01],
              [11.64, 10.01],
            ].map(([bx, bz], i) => (
              <mesh key={i} position={[bx, 0.122, bz]}>
                <cylinderGeometry args={[0.012, 0.012, 0.02, 6]} />
                <meshStandardMaterial color="#9ca3af" metalness={0.85} roughness={0.25} />
              </mesh>
            ))}
            <mesh position={[11.65, 1.375, 9.97]} rotation={[0.07, 0, -0.1]} castShadow>
              <cylinderGeometry args={[0.052, 0.052, 2.55, 16]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[11.35, 1.495, 9.78]} rotation={[-0.07, 0, 0.12]} castShadow>
              <cylinderGeometry args={[0.052, 0.052, 2.8, 16]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
          </group>

          <pointLight position={[6.35, 2.65, 8.2]} intensity={isEvening ? 4.5 : 0} distance={7.5} color="#ffd08c" />
          <pointLight position={[9.45, 2.65, 8.4]} intensity={isEvening ? 4.2 : 0} distance={7.5} color="#ffd08c" />

          {/* ================= DETAILED VEHICLES & BOTANICAL LANDSCAPING ================= */}
          <OffroadSUV position={[9.25, 0, 8.62]} rotationY={0} isEvening={isEvening} />
          <AdventureMotorcycle position={[2.65, 0, 11.15]} rotationY={-0.06} />
          <BougainvilleaCascade position={[1.85, 1.56, 10.35]} />
          <TropicalGardenBed />
          <TropicalPlanter position={[7.45, 0.01, 7.28]} scale={0.54} leafCount={9} seed={41} />
          {/* Left & Right Side Door Pots (seated on 0.008 paths, clear of stepping stones & steps) */}
          <TropicalPlanter position={[-0.18, 0.008, 5.3]} scale={0.52} leafCount={8} seed={43} />
          <TropicalPlanter position={[12.56, 0.008, 4.25]} scale={0.55} leafCount={8} seed={44} />
          <TropicalPlanter position={[12.56, 0.008, 2.55]} scale={0.55} leafCount={8} seed={45} />
          {/* Back Porch Terracotta Pots (seated on y = 0.04 deck) & Backyard Lawn Pots (y = -0.05) */}
          <TropicalPlanter position={[1.48, 0.04, -6.12]} scale={0.62} leafCount={9} seed={46} />
          <TropicalPlanter position={[4.38, 0.04, -6.12]} scale={0.62} leafCount={8} seed={47} />
          <TropicalPlanter position={[0.85, -0.05, -7.95]} scale={0.92} leafCount={10} seed={48} />
          <TropicalPlanter position={[1.62, -0.05, -8.45]} scale={0.82} leafCount={9} seed={49} />
          <NeighborhoodCanopy />
        </group>
      ) : (
        /* Clean architectural studio plinth when inspecting Ground or Upper cutaway */
        <mesh position={[6.0, -0.04, 1.6]} receiveShadow>
          <boxGeometry args={[14.6, 0.08, 19.6]} />
          <meshStandardMaterial color="#e8e3d9" roughness={0.92} />
        </mesh>
      )}

      {/* ================= UPPER BALCONY & TERRACE SAFETY PARAPETS/RAILINGS ================= */}
      {showUpper && (
        <group>
          {/* Balcony Side Cheek Walls (extended down to y=3.10 to close front-left wall/slab side gaps) */}
          <mesh position={[0.71, 4.7, 8.65]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.22, 3.2, 1.05]} />
          </mesh>
          <mesh position={[5.09, 4.7, 8.65]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.22, 3.2, 1.05]} />
          </mesh>

          {/* Front Balcony Railing (2.94m inside oval-arch in full shell; full 4.16m span in Upper Cutaway) */}
          <group position={[2.9, HOUSE_META.upperElevation + 0.56, 9.12]}>
            <mesh position={[0, 0.48, 0]} castShadow>
              <boxGeometry args={[showRoofAndShell ? 2.94 : 4.16, 0.035, 0.04]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[0, -0.45, 0]}>
              <boxGeometry args={[showRoofAndShell ? 2.94 : 4.16, 0.03, 0.035]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            {!showRoofAndShell && (
              <mesh position={[0, 0.015, 0]}>
                <boxGeometry args={[4.12, 0.9, 0.014]} />
                <meshPhysicalMaterial
                  color="#d8ecf5"
                  transparent
                  opacity={0.32}
                  roughness={0.05}
                  clearcoat={1}
                  depthWrite={false}
                />
              </mesh>
            )}
            {Array.from({ length: showRoofAndShell ? 21 : 29 }).map((_, idx) => (
              <mesh
                key={idx}
                position={[-(showRoofAndShell ? 1.4 : 1.96) + idx * 0.14, 0, 0]}
                castShadow
              >
                <cylinderGeometry args={[0.011, 0.011, 0.94, 8]} />
                <meshStandardMaterial color="#23262c" metalness={0.65} roughness={0.32} />
              </mesh>
            ))}
          </group>

          {/* Deep Left Upper Balcony Parapet */}
          <mesh position={[0.6, 3.98, 5.47]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.22, 1.36, 5.46]} />
          </mesh>

          {/* Back Balcony Parapet & Dark Metal Vertical Picket Railing */}
          <mesh position={[2.9, 3.025, -6.39]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[4.62, 1.05, 0.22]} />
          </mesh>
          <group position={[2.9, 3.9, -6.39]}>
            <mesh position={[0, 0.36, 0]} castShadow>
              <boxGeometry args={[4.38, 0.04, 0.04]} />
              <meshStandardMaterial color="#23262c" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[0, -0.34, 0]}>
              <boxGeometry args={[4.38, 0.03, 0.035]} />
              <meshStandardMaterial color="#23262c" metalness={0.65} roughness={0.32} />
            </mesh>
            {Array.from({ length: 30 }).map((_, idx) => (
              <mesh key={idx} position={[-2.1 + idx * 0.145, 0, 0]} castShadow>
                <cylinderGeometry args={[0.011, 0.011, 0.72, 8]} />
                <meshStandardMaterial color="#23262c" metalness={0.65} roughness={0.32} />
              </mesh>
            ))}
          </group>

          {/* Upper Terrace Sweeping Front Parapet & East Edge Guard Parapet + Glass/Metal Top Rail */}
          <mesh
            geometry={sweepingParapetGeo}
            position={[5.215, 3.14, 8.05]}
            material={stuccoMat}
            castShadow
            receiveShadow
          />
          <mesh position={[10.95, 3.55, 7.325]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.22, 0.82, 1.45]} />
          </mesh>
          <group position={[10.95, 4.12, 7.33]}>
            <mesh position={[0, 0.16, 0]} castShadow>
              <boxGeometry args={[0.05, 0.035, 1.42]} />
              <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
            </mesh>
            {[-0.67, 0, 0.67].map((pz, idx) => (
              <mesh key={`terrace-post-${idx}`} position={[0, 0, pz]} castShadow>
                <boxGeometry args={[0.035, 0.32, 0.035]} />
                <meshStandardMaterial color="#1f2227" metalness={0.65} roughness={0.32} />
              </mesh>
            ))}
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.014, 0.29, 1.36]} />
              <meshPhysicalMaterial
                color="#d8ecf5"
                transparent
                opacity={0.32}
                roughness={0.05}
                clearcoat={1}
                depthWrite={false}
              />
            </mesh>
          </group>
        </group>
      )}

      {/* ================= FULL EXTERIOR SHELL, SUNSHADES, SCONCES & ROOF ================= */}
      {showRoofAndShell && (
        <group>
          {/* 1. UNIFIED LEFT GABLE + OVAL-ARCH POD */}
          <mesh
            geometry={unifiedGableArchGeo}
            position={[0.6, 2.55, 9.03]}
            material={stuccoMat}
            castShadow
            receiveShadow
          />
          <mesh geometry={archSoffitGeo} castShadow receiveShadow>
            <meshStandardMaterial {...teakProps} />
          </mesh>
          <mesh
            geometry={archApexCrescentGeo}
            position={[0, 0, 8.09]}
            material={stuccoMat}
            castShadow
            receiveShadow
          />

          {/* Front Balcony Teak Soffit under u-balcony overhang (z=8.51..9.01, y=3.07..3.098) */}
          <mesh position={[2.9, 3.084, 8.76]} receiveShadow>
            <boxGeometry args={[4.16, 0.028, 0.5]} />
            <meshStandardMaterial {...teakProps} />
          </mesh>

          {/* Left Balcony Planter Terrace Parapet */}
          <mesh position={[0.38, HOUSE_META.upperElevation + 0.5, 8.65]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.68, 1.05, 1.3]} />
          </mesh>
          <mesh position={[0.34, HOUSE_META.upperElevation + 1.035, 8.65]} receiveShadow>
            <boxGeometry args={[0.5, 0.02, 1.12]} />
            <meshStandardMaterial color="#2a1f18" roughness={0.96} />
          </mesh>
          <TropicalPlanter position={[0.32, HOUSE_META.upperElevation + 1.04, 8.55]} scale={0.44} leafCount={8} seed={62} showPot={false} />

          {/* 2. ARCHED SIDE CUTOUT & CANTILEVERED TEAK BAY */}
          {/* Secondary narrow arched opening behind the front oval-arch pod */}
          <mesh
            geometry={leftSideArchGeo}
            position={[0.49, 4.65, 8.22]}
            rotation={[0, Math.PI / 2, 0]}
            material={stuccoMat}
            castShadow
            receiveShadow
          />
          {/* Cantilevered Teak-Clad Bay Concrete Bottom Sill & End Returns (z = -3.0 .. 2.60) */}
          <mesh position={[0.5, 3.27, -0.215]} castShadow receiveShadow>
            <boxGeometry args={[0.38, 0.1, 5.63]} />
            <meshStandardMaterial color="#eae4da" roughness={0.84} />
          </mesh>
          <mesh position={[0.47, 4.67, -2.98]} castShadow receiveShadow>
            <boxGeometry args={[0.26, 2.7, 0.1]} />
            <meshStandardMaterial {...teakProps} />
          </mesh>
          <mesh position={[0.47, 4.67, 2.56]} castShadow receiveShadow>
            <boxGeometry args={[0.26, 2.7, 0.08]} />
            <meshStandardMaterial {...teakProps} />
          </mesh>

          {/* 3. CONTINUOUS DEEP GROUND RAIN-HOOD / SUNSHADE LEDGES (0.5m projection for crisp window shadows) */}
          <mesh position={[0.35, 2.68, 0.95]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.5, 0.085, 14.9]} />
          </mesh>
          <mesh position={[11.65, 2.68, 0.8]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[0.5, 0.085, 11.65]} />
          </mesh>
          <mesh position={[8.35, 2.68, -5.42]} material={stuccoMat} castShadow receiveShadow>
            <boxGeometry args={[6.3, 0.09, 0.85]} />
          </mesh>

          {/* 4. BACK BALCONY & BACK COVERED PORCH (z = -6.5 .. -4.8) */}
          <mesh position={[2.9, 2.52, -5.62]} receiveShadow>
            <boxGeometry args={[4.45, 0.06, 1.64]} />
            <meshStandardMaterial {...teakProps} />
          </mesh>
          <TropicalPlanter position={[1.25, 3.36, -5.6]} scale={0.48} leafCount={9} seed={71} />
          <TropicalPlanter position={[1.85, 3.36, -5.6]} scale={0.44} leafCount={7} seed={72} />
          <TropicalPlanter position={[4.35, 3.36, -5.6]} scale={0.48} leafCount={9} seed={73} />

          {/* Outdoor Washbasin & Split-AC Units with Outlet Piping */}
          <OutdoorWashbasin position={[0.71, 0.36, -5.85]} />
          <SplitACUnit position={[0.84, 2.02, -5.75]} rotationY={Math.PI / 2} />
          <SplitACUnit position={[0.36, 5.15, -5.18]} rotationY={-Math.PI / 2} />
          {/* Left Ground Wall Dual AC Units (below sunshade y=2.6375..2.7225 & teak bay sill y=3.22) */}
          <SplitACUnit position={[0.35, 2.34, -4.35]} rotationY={-Math.PI / 2} />
          <SplitACUnit position={[0.35, 2.34, -2.55]} rotationY={-Math.PI / 2} />
          {/* Right Ground Wall AC Units (below sunshade y=2.6375..2.7225 & gw-right y=3.10) */}
          <SplitACUnit position={[11.65, 1.72, 0.45]} rotationY={Math.PI / 2} />
          <SplitACUnit position={[11.65, 2.34, -2.55]} rotationY={Math.PI / 2} />

          {/* Architectural Up/Down Wall Sconces across All 4 Facades */}
          {/* Left ground & upper recessed terrace */}
          <WallSconce position={[0.48, 1.68, 8.12]} rotationY={-Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[0.48, 1.68, 6.75]} rotationY={-Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[0.48, 1.68, 5.32]} rotationY={-Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[0.48, 1.68, 3.55]} rotationY={-Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[0.48, 1.68, 1.15]} rotationY={-Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[1.14, 4.95, 6.45]} rotationY={-Math.PI / 2} isEvening={isEvening} />
          {/* Right ground */}
          <WallSconce position={[11.52, 1.68, 4.22]} rotationY={Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[11.52, 1.68, 2.45]} rotationY={Math.PI / 2} isEvening={isEvening} />
          <WallSconce position={[11.52, 1.68, -0.35]} rotationY={Math.PI / 2} isEvening={isEvening} />
          {/* Back ground porch & upper balcony */}
          <WallSconce position={[1.2, 1.68, -4.92]} rotationY={Math.PI} isEvening={isEvening} />
          <WallSconce position={[4.85, 1.68, -4.92]} rotationY={Math.PI} isEvening={isEvening} />
          <WallSconce position={[1.35, 4.95, -4.92]} rotationY={Math.PI} isEvening={isEvening} />
          <WallSconce position={[4.45, 4.95, -4.92]} rotationY={Math.PI} isEvening={isEvening} />
          {/* Front oval-arch & carport entry sconces (clear of uw-master-balcony-wall z=8.31 & gw-main-door x=5.65..7.15) */}
          <WallSconce position={[1.45, 4.95, 8.33]} isEvening={isEvening} />
          <WallSconce position={[4.35, 4.95, 8.33]} isEvening={isEvening} />
          <WallSconce position={[5.42, 1.68, 6.72]} isEvening={isEvening} />

          {/* 5. DEEP MITERED PITCHED GABLE ROOF (z = -6.75 .. 9.85) */}
          <group>
            <mesh
              geometry={gableRoofShellGeo}
              position={[0, 0, -6.75]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial {...roofShingleProps} />
            </mesh>
            <mesh geometry={gableRoofTrimGeo} position={[0, 0, 9.75]} castShadow>
              <meshStandardMaterial color="#272a30" metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh geometry={gableRoofTrimGeo} position={[0, 0, -6.77]} castShadow>
              <meshStandardMaterial color="#272a30" metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh geometry={gableRoofSoffitGeo} position={[0, 0, -6.68]} receiveShadow>
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Front & rear right-eave extensions outside Bedroom 3 / Bath 2 footprint */}
            <mesh
              geometry={gableRightWingShellGeo}
              position={[0, 0, 6.76]}
              scale={[1, 1, 3.09]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial {...roofShingleProps} />
            </mesh>
            <mesh
              geometry={gableRightWingSoffitGeo}
              position={[0, 0, 6.72]}
              scale={[1, 1, 3.06]}
              receiveShadow
            >
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh
              geometry={gableRightWingShellGeo}
              position={[0, 0, -6.75]}
              scale={[1, 1, 1.6]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial {...roofShingleProps} />
            </mesh>
            <mesh
              geometry={gableRightWingSoffitGeo}
              position={[0, 0, -6.68]}
              scale={[1, 1, 1.56]}
              receiveShadow
            >
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[2.9, 8.66, 1.55]} castShadow>
              <boxGeometry args={[0.18, 0.08, 16.66]} />
              <meshStandardMaterial color="#26292e" metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh geometry={rearGableGeo} position={[0.6, 6.27, -4.91]} material={stuccoMat} castShadow receiveShadow />
            {/* Charcoal Eaves Gutters & Vertical Rainwater Downspouts */}
            <mesh position={[0.06, 5.8, 1.55]} castShadow>
              <boxGeometry args={[0.11, 0.08, 16.58]} />
              <meshStandardMaterial color="#26292e" metalness={0.55} roughness={0.36} />
            </mesh>
            <mesh position={[5.74, 5.8, 8.2]} castShadow>
              <boxGeometry args={[0.11, 0.08, 3.24]} />
              <meshStandardMaterial color="#26292e" metalness={0.55} roughness={0.36} />
            </mesh>
            <mesh position={[5.74, 5.8, -5.88]} castShadow>
              <boxGeometry args={[0.11, 0.08, 1.74]} />
              <meshStandardMaterial color="#26292e" metalness={0.55} roughness={0.36} />
            </mesh>
            <mesh position={[0.45, 2.9, -4.85]} castShadow>
              <cylinderGeometry args={[0.036, 0.036, 5.8, 12]} />
              <meshStandardMaterial color="#2c3036" metalness={0.5} roughness={0.38} />
            </mesh>
            <mesh position={[11.52, 3.12, -4.85]} castShadow>
              <cylinderGeometry args={[0.036, 0.036, 6.25, 12]} />
              <meshStandardMaterial color="#2c3036" metalness={0.5} roughness={0.38} />
            </mesh>
          </group>

          {/* 6. UPPER-RIGHT CURVED BRICK CORNERS + DEEP FLAT ROOF SLAB */}
          <mesh geometry={frontBrickCornerGeo} material={brickMat} castShadow receiveShadow />
          <mesh geometry={rearBrickCornerGeo} material={brickMat} castShadow receiveShadow />

          <mesh
            geometry={flatRoofSlabGeo}
            position={[0, HOUSE_META.upperElevation + HOUSE_META.upperHeight, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            material={stuccoMat}
            castShadow
            receiveShadow
          />
        </group>
      )}
    </group>
  );
};
