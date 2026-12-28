import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  getBananaLeafTextures,
  getPalmBarkTextures,
  getTropicalLeafTextures,
} from './materials';

/** Deterministic PRNG in [0, 1) */
function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** True ground surface elevation for exterior garden, path, bed, and road zones */
function getGardenGroundY(x: number, z: number): number {
  if (z >= 10.9) return -0.03;
  if (x >= 0.0 && x <= 4.4 && z >= 8.395 && z <= 10.445) return 0.015;
  if (x >= 4.875 && x <= 11.725 && z >= 6.555 && z <= 10.605) return 0.01;
  if (x >= -1.625 && x <= 0.125 && z >= -6.2 && z <= 8.8) return 0.008;
  if (x >= 11.975 && x <= 13.725 && z >= -6.2 && z <= 6.6) return 0.008;
  return -0.05;
}

/** True when (x, z) +/- margin overlaps any stepping stone, side/rear step, house wall, or boundary wall */
function isOverHardscape(x: number, z: number, margin = 0): boolean {
  // Left & right side stepping stones
  if (x + margin >= -0.05 && x - margin <= 0.33 && z + margin >= -5.99 && z - margin <= 8.79) return true;
  if (x + margin >= 11.83 && x - margin <= 12.21 && z + margin >= -5.99 && z - margin <= 8.79) return true;
  // Left & right side door steps
  if (x + margin >= -0.14 && x - margin <= 0.60 && z + margin >= 3.95 && z - margin <= 5.05) return true;
  if (x + margin >= 11.40 && x - margin <= 12.36 && z + margin >= 2.85 && z - margin <= 3.95) return true;
  // Ground exterior walls (gw-left / gw-porch-left / gw-right)
  if (x + margin >= 0.49 && x - margin <= 0.71 && z + margin >= -6.5 && z - margin <= 8.4) return true;
  if (x + margin >= 11.29 && x - margin <= 11.51 && z + margin >= -5.0 && z - margin <= 6.6) return true;
  // Rear terracotta steps & backyard stepping stones
  if (x + margin >= 1.6 && x - margin <= 4.8 && z + margin >= -7.22 && z - margin <= -6.50) return true;
  if (
    z + margin >= -10.88 &&
    z - margin <= -7.32 &&
    ((x + margin >= 2.42 && x - margin <= 2.88) || (x + margin >= 3.52 && x - margin <= 3.98))
  ) {
    return true;
  }
  // Property boundary walls
  if (x - margin <= -1.80 || x + margin >= 13.85) return true;
  if (x - margin <= 4.4 && z + margin >= 10.32 && z - margin <= 10.52) return true;
  if (x + margin >= 11.72 && z + margin >= 8.45 && z - margin <= 10.75) return true;
  return false;
}

const PALM_BARK_NORMAL_SCALE = new THREE.Vector2(1.2, 1.2);
const BANANA_NORMAL_SCALE = new THREE.Vector2(0.85, 0.85);
const LEAF_NORMAL_SCALE = new THREE.Vector2(0.8, 0.8);

/**
 * Builds a single curved, tapered, V-creased tropical leaf geometry
 * extending along +Z from origin (petiole at 0,0,0; tip at z=length).
 */
function createTropicalLeafGeometry(
  length = 0.65,
  maxWidth = 0.22,
  droop = 0.18,
  crease = 0.035,
  segments = 7
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = t * length;
    const y = Math.sin(t * Math.PI * 0.75) * (length * 0.14) - Math.pow(t, 2.1) * droop;
    const widthProfile = Math.sin(Math.pow(t, 0.72) * Math.PI) * maxWidth;

    positions.push(-widthProfile, y + crease * (1 - t * 0.5), z);
    positions.push(0, y, z);
    positions.push(widthProfile, y + crease * (1 - t * 0.5), z);

    uvs.push(0, t, 0.5, t, 1, t);

    if (i < segments) {
      const row = i * 3;
      const next = (i + 1) * 3;
      indices.push(row, row + 1, next);
      indices.push(row + 1, next + 1, next);
      indices.push(row + 1, row + 2, next + 1);
      indices.push(row + 2, next + 2, next + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a large paddle-shaped banana / bird-of-paradise leaf */
function createBananaLeafGeometry(length = 1.25, maxWidth = 0.34): THREE.BufferGeometry {
  return createTropicalLeafGeometry(length, maxWidth, 0.34, 0.045, 9);
}

/** Builds a single tapered curved 3D grass blade for instanced lawn borders */
function createGrassBladeGeometry(): THREE.BufferGeometry {
  const pos = new Float32Array([
    -0.016, 0, 0,
     0.016, 0, 0,
    -0.01, 0.08, 0.012,
     0.01, 0.08, 0.012,
     0.0, 0.17, 0.042,
  ]);
  const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a complete arched pinnate palm frond (central rachis + 32 angled leaflets)
 */
function createPalmFrondGeometry(length = 2.55): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    indices.push(base, base + 1, base + 2);
  };

  const spineAt = (t: number): [number, number] => {
    const z = t * length;
    const y = Math.sin(t * Math.PI * 0.65) * 0.42 - Math.pow(t, 2.1) * 0.85;
    return [y, z];
  };

  const stemSegs = 12;
  for (let i = 0; i < stemSegs; i++) {
    const t0 = i / stemSegs;
    const t1 = (i + 1) / stemSegs;
    const [y0, z0] = spineAt(t0);
    const [y1, z1] = spineAt(t1);
    const w0 = 0.025 * (1 - t0 * 0.7);
    const w1 = 0.025 * (1 - t1 * 0.7);
    pushTri(-w0, y0, z0, w0, y0, z0, w1, y1, z1);
    pushTri(-w0, y0, z0, w1, y1, z1, -w1, y1, z1);
  }

  const pairs = 16;
  for (let p = 1; p <= pairs; p++) {
    const t = 0.1 + (p / pairs) * 0.88;
    const [sy, sz] = spineAt(t);
    const leafletLen = (0.36 + Math.sin(t * Math.PI) * 0.54) * (length / 2.5);
    const halfW = 0.032;

    for (const side of [-1, 1]) {
      const yaw = side * (0.65 + t * 0.35);
      const droop = 0.22 + t * 0.16;
      const tipX = Math.sin(yaw) * leafletLen;
      const tipZ = sz + Math.cos(yaw) * leafletLen * 0.48;
      const tipY = sy - droop;

      const midX = tipX * 0.52;
      const midZ = sz + (tipZ - sz) * 0.52;
      const midY = sy + 0.04;

      pushTri(0, sy, sz - halfW * 0.5, 0, sy, sz + halfW * 0.5, midX, midY, midZ + halfW);
      pushTri(0, sy, sz - halfW * 0.5, midX, midY, midZ + halfW, midX, midY, midZ - halfW);
      pushTri(midX, midY, midZ - halfW, midX, midY, midZ + halfW, tipX, tipY, tipZ);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ============================================================================
 * MODULE-LEVEL SHARED GEOMETRIES & MATERIALS (cut draw calls & shader variants)
 * ========================================================================== */
let sharedFrondGeo: THREE.BufferGeometry | null = null;
function getFrondGeometry() {
  if (!sharedFrondGeo) sharedFrondGeo = createPalmFrondGeometry(2.55);
  return sharedFrondGeo;
}

let sharedLeafGeo: THREE.BufferGeometry | null = null;
function getBroadLeafGeometry() {
  if (!sharedLeafGeo) sharedLeafGeo = createTropicalLeafGeometry(0.68, 0.2, 0.22, 0.035, 7);
  return sharedLeafGeo;
}

let sharedBananaLeafGeo: THREE.BufferGeometry | null = null;
function getBananaLeafGeometry() {
  if (!sharedBananaLeafGeo) sharedBananaLeafGeo = createBananaLeafGeometry(1.18, 0.32);
  return sharedBananaLeafGeo;
}

let sharedBractGeo: THREE.BufferGeometry | null = null;
function getBractGeometry() {
  if (!sharedBractGeo) sharedBractGeo = createTropicalLeafGeometry(0.11, 0.068, 0.03, 0.015, 3);
  return sharedBractGeo;
}

let sharedCrownShaftGeo: THREE.BufferGeometry | null = null;
function getCrownShaftGeometry() {
  if (!sharedCrownShaftGeo) sharedCrownShaftGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.55, 10);
  return sharedCrownShaftGeo;
}

let sharedCoconutGeo: THREE.BufferGeometry | null = null;
function getCoconutGeometry() {
  if (!sharedCoconutGeo) sharedCoconutGeo = new THREE.SphereGeometry(0.095, 10, 10);
  return sharedCoconutGeo;
}

let sharedPseudostemGeo: THREE.BufferGeometry | null = null;
function getPseudostemGeometry() {
  if (!sharedPseudostemGeo) sharedPseudostemGeo = new THREE.CylinderGeometry(0.022, 0.042, 1, 8);
  return sharedPseudostemGeo;
}

let sharedCaneGeo: THREE.BufferGeometry | null = null;
function getCaneGeometry() {
  if (!sharedCaneGeo) sharedCaneGeo = new THREE.CylinderGeometry(0.018, 0.032, 1.3, 6);
  return sharedCaneGeo;
}

let sharedPetioleGeo: THREE.BufferGeometry | null = null;
function getPetioleGeometry() {
  if (!sharedPetioleGeo) sharedPetioleGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.3, 6);
  return sharedPetioleGeo;
}

let sharedPotSaucerGeo: THREE.BufferGeometry | null = null;
let sharedPotBodyGeo: THREE.BufferGeometry | null = null;
let sharedPotRimGeo: THREE.BufferGeometry | null = null;
let sharedPotSoilGeo: THREE.BufferGeometry | null = null;
function getPotGeometries() {
  if (!sharedPotSaucerGeo) {
    sharedPotSaucerGeo = new THREE.CylinderGeometry(0.175, 0.16, 0.03, 20);
    sharedPotBodyGeo = new THREE.CylinderGeometry(0.19, 0.14, 0.42, 20);
    sharedPotRimGeo = new THREE.CylinderGeometry(0.205, 0.2, 0.045, 20);
    sharedPotSoilGeo = new THREE.CircleGeometry(0.18, 16);
  }
  return {
    saucer: sharedPotSaucerGeo,
    body: sharedPotBodyGeo!,
    rim: sharedPotRimGeo!,
    soil: sharedPotSoilGeo!,
  };
}

let sharedCanopyTrunkGeo: THREE.BufferGeometry | null = null;
function getCanopyTrunkGeometry() {
  if (!sharedCanopyTrunkGeo) sharedCanopyTrunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 10);
  return sharedCanopyTrunkGeo;
}

interface SharedMaterials {
  palmBark: THREE.MeshStandardMaterial;
  crownShaft: THREE.MeshStandardMaterial;
  coconut: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshPhysicalMaterial;
  bananaStem: THREE.MeshStandardMaterial;
  bananaLeaf: THREE.MeshPhysicalMaterial;
  bougCane: THREE.MeshStandardMaterial;
  bougLeaf: THREE.MeshPhysicalMaterial;
  bougBract: THREE.MeshPhysicalMaterial;
  potSaucer: THREE.MeshStandardMaterial;
  potBody: THREE.MeshStandardMaterial;
  potRim: THREE.MeshStandardMaterial;
  potSoil: THREE.MeshStandardMaterial;
  petiole: THREE.MeshStandardMaterial;
  broadLeaf: THREE.MeshPhysicalMaterial;
  fernFrond: THREE.MeshPhysicalMaterial;
  grass: THREE.MeshStandardMaterial;
  pebble: THREE.MeshStandardMaterial;
  dryLeaf: THREE.MeshStandardMaterial;
  canopyTrunk: THREE.MeshStandardMaterial;
  canopyLeaf: THREE.MeshPhysicalMaterial;
}

let sharedMaterials: SharedMaterials | null = null;
function getSharedMaterials(): SharedMaterials {
  if (sharedMaterials) return sharedMaterials;

  const barkPBR = getPalmBarkTextures();
  const bananaPBR = getBananaLeafTextures();
  const leafPBR = getTropicalLeafTextures();

  sharedMaterials = {
    palmBark: new THREE.MeshStandardMaterial({
      map: barkPBR.map,
      normalMap: barkPBR.normalMap,
      normalScale: PALM_BARK_NORMAL_SCALE,
      roughnessMap: barkPBR.roughnessMap,
      roughness: 0.92,
    }),
    crownShaft: new THREE.MeshStandardMaterial({ color: '#4b6c36', roughness: 0.78 }),
    coconut: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 }),
    palmFrond: new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.46,
      sheen: 0.28,
      sheenColor: '#a8e070',
      side: THREE.DoubleSide,
    }),
    bananaStem: new THREE.MeshStandardMaterial({ color: '#58853a', roughness: 0.62 }),
    bananaLeaf: new THREE.MeshPhysicalMaterial({
      map: bananaPBR.map,
      normalMap: bananaPBR.normalMap,
      normalScale: BANANA_NORMAL_SCALE,
      roughnessMap: bananaPBR.roughnessMap,
      color: '#ffffff',
      roughness: 0.38,
      clearcoat: 0.28,
      clearcoatRoughness: 0.25,
      sheen: 0.25,
      sheenColor: '#c5f298',
      side: THREE.DoubleSide,
    }),
    bougCane: new THREE.MeshStandardMaterial({ color: '#4a382b', roughness: 0.9 }),
    bougLeaf: new THREE.MeshPhysicalMaterial({
      normalMap: leafPBR.normalMap,
      roughness: 0.48,
      clearcoat: 0.22,
      side: THREE.DoubleSide,
    }),
    bougBract: new THREE.MeshPhysicalMaterial({
      roughness: 0.62,
      sheen: 0.2,
      side: THREE.DoubleSide,
    }),
    potSaucer: new THREE.MeshStandardMaterial({ color: '#9e4e32', roughness: 0.82 }),
    potBody: new THREE.MeshStandardMaterial({ color: '#b35e3f', roughness: 0.78 }),
    potRim: new THREE.MeshStandardMaterial({ color: '#a85537', roughness: 0.75 }),
    potSoil: new THREE.MeshStandardMaterial({ color: '#2a1f18', roughness: 0.96 }),
    petiole: new THREE.MeshStandardMaterial({ color: '#3c6b2d', roughness: 0.68 }),
    broadLeaf: new THREE.MeshPhysicalMaterial({
      map: leafPBR.map,
      normalMap: leafPBR.normalMap,
      normalScale: LEAF_NORMAL_SCALE,
      roughnessMap: leafPBR.roughnessMap,
      color: '#ffffff',
      roughness: 0.36,
      clearcoat: 0.3,
      clearcoatRoughness: 0.22,
      sheen: 0.24,
      sheenColor: '#b9eb8a',
      side: THREE.DoubleSide,
    }),
    fernFrond: new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.48,
      sheen: 0.22,
      sheenColor: '#a4db6b',
      side: THREE.DoubleSide,
    }),
    grass: new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide }),
    pebble: new THREE.MeshStandardMaterial({ roughness: 0.85 }),
    dryLeaf: new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.DoubleSide }),
    canopyTrunk: new THREE.MeshStandardMaterial({
      map: barkPBR.map,
      normalMap: barkPBR.normalMap,
      normalScale: PALM_BARK_NORMAL_SCALE,
      roughness: 0.92,
    }),
    canopyLeaf: new THREE.MeshPhysicalMaterial({
      map: leafPBR.map,
      normalMap: leafPBR.normalMap,
      normalScale: LEAF_NORMAL_SCALE,
      roughnessMap: leafPBR.roughnessMap,
      roughness: 0.42,
      clearcoat: 0.22,
      side: THREE.DoubleSide,
    }),
  };

  return sharedMaterials;
}

/* ============================================================================
 * 1. TROPICAL COCONUT PALM TREE (Normal-Mapped Trunk + Instanced Crown)
 * ========================================================================== */
export const PalmTree: React.FC<{
  position: [number, number, number];
  height?: number;
  leanX?: number;
  leanZ?: number;
  seed?: number;
  frondScale?: number;
}> = ({ position, height = 6.8, leanX = 0.45, leanZ = 0.2, seed = 1, frondScale = 1 }) => {
  const mats = useMemo(() => getSharedMaterials(), []);
  const frondGeo = useMemo(() => getFrondGeometry(), []);
  const crownShaftGeo = useMemo(() => getCrownShaftGeometry(), []);
  const coconutGeo = useMemo(() => getCoconutGeometry(), []);

  const frondsRef = useRef<THREE.InstancedMesh>(null);
  const coconutsRef = useRef<THREE.InstancedMesh>(null);

  const trunkGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.22, height * 0.35, leanZ * 0.2),
      new THREE.Vector3(leanX * 0.65, height * 0.72, leanZ * 0.65),
      new THREE.Vector3(leanX, height, leanZ),
    ]);
    const tube = new THREE.TubeGeometry(curve, 18, 0.15, 10, false);
    const pos = tube.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const t = Math.min(1, Math.max(0, v.y / height));
      const cPt = curve.getPoint(t);
      const scale = 1.28 - t * 0.64;
      v.sub(cPt).multiplyScalar(scale).add(cPt);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    tube.computeVertexNormals();
    return tube;
  }, [height, leanX, leanZ]);

  useEffect(() => {
    return () => {
      trunkGeo.dispose();
    };
  }, [trunkGeo]);

  const fronds = useMemo(() => {
    const count = 15;
    return Array.from({ length: count }).map((_, i) => {
      const ring = i < 5 ? 0 : i < 10 ? 1 : 2;
      const yaw = (i / count) * Math.PI * 2 + rand(seed + i * 7) * 0.45;
      const pitch = ring === 0 ? -0.44 : ring === 1 ? -0.05 : 0.35;
      const roll = (rand(seed + i * 19) - 0.5) * 0.32;
      const s = (0.85 + rand(seed + i * 31) * 0.3) * frondScale;
      const color = ring === 2 ? '#55873f' : ring === 1 ? '#3f7031' : '#2e5925';
      return { yaw, pitch, roll, s, color };
    });
  }, [seed, frondScale]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (coconutsRef.current) {
      const coconutAngles = [0, 1.4, 2.8, 4.3];
      for (let idx = 0; idx < coconutAngles.length; idx++) {
        const ang = coconutAngles[idx];
        dummy.position.set(
          Math.cos(ang + seed) * 0.14,
          -0.46 - (idx % 2) * 0.08,
          Math.sin(ang + seed) * 0.14
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        coconutsRef.current.setMatrixAt(idx, dummy.matrix);
        color.set(idx % 2 === 0 ? '#5c6b2d' : '#6c4f31');
        coconutsRef.current.setColorAt(idx, color);
      }
      coconutsRef.current.instanceMatrix.needsUpdate = true;
      if (coconutsRef.current.instanceColor) coconutsRef.current.instanceColor.needsUpdate = true;
      coconutsRef.current.computeBoundingSphere();
    }

    if (frondsRef.current) {
      // 'YXZ' matches nested <group rotation={[0, yaw, 0]}><group rotation={[pitch, 0, roll]}>
      for (let idx = 0; idx < fronds.length; idx++) {
        const f = fronds[idx];
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');
        dummy.scale.set(f.s, f.s, f.s);
        dummy.updateMatrix();
        frondsRef.current.setMatrixAt(idx, dummy.matrix);
        color.set(f.color);
        frondsRef.current.setColorAt(idx, color);
      }
      frondsRef.current.instanceMatrix.needsUpdate = true;
      if (frondsRef.current.instanceColor) frondsRef.current.instanceColor.needsUpdate = true;
      frondsRef.current.computeBoundingSphere();
    }
  }, [fronds, seed]);

  return (
    <group position={position}>
      <mesh geometry={trunkGeo} material={mats.palmBark} castShadow receiveShadow />
      <mesh
        position={[leanX, height - 0.18, leanZ]}
        geometry={crownShaftGeo}
        material={mats.crownShaft}
        castShadow
      />
      <group position={[leanX, height + 0.08, leanZ]}>
        <instancedMesh
          ref={coconutsRef}
          args={[coconutGeo, mats.coconut, 4]}
        />
        <instancedMesh
          ref={frondsRef}
          args={[frondGeo, mats.palmFrond, fronds.length]}
          castShadow
          receiveShadow
        />
      </group>
    </group>
  );
};

/* ============================================================================
 * 2. TROPICAL BANANA / BIRD-OF-PARADISE PLANT (Instanced Stems & Blades)
 * ========================================================================== */
export const BananaPlant: React.FC<{
  position: [number, number, number];
  scale?: number;
  seed?: number;
}> = ({ position, scale = 1, seed = 10 }) => {
  const mats = useMemo(() => getSharedMaterials(), []);
  const leafGeo = useMemo(() => getBananaLeafGeometry(), []);
  const stemGeo = useMemo(() => getPseudostemGeometry(), []);

  const stemsRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);

  const stems = useMemo(() => {
    const count = 8;
    return Array.from({ length: count }).map((_, i) => {
      const yaw = (i / count) * Math.PI * 2 + rand(seed + i * 11) * 0.5;
      const stemH = 0.72 + (i % 3) * 0.28 + rand(seed + i * 17) * 0.18;
      const tilt = 0.16 + rand(seed + i * 23) * 0.22;
      const leafPitch = -0.52 + rand(seed + i * 29) * 0.42;
      const leafScale = 0.78 + rand(seed + i * 37) * 0.36;
      const tint = i % 3 === 0 ? '#9de070' : i % 2 === 0 ? '#b7eb88' : '#85cc5e';
      return { yaw, stemH, tilt, leafPitch, leafScale, tint };
    });
  }, [seed]);

  useLayoutEffect(() => {
    const parentMat = new THREE.Matrix4();
    const childMat = new THREE.Matrix4();
    const finalMat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const sc = new THREE.Vector3();
    const color = new THREE.Color();

    if (stemsRef.current && leavesRef.current) {
      for (let idx = 0; idx < stems.length; idx++) {
        const s = stems[idx];
        parentMat.makeRotationY(s.yaw);

        pos.set(0, s.stemH * 0.48, Math.sin(s.tilt) * s.stemH * 0.38);
        quat.setFromEuler(euler.set(s.tilt, 0, 0, 'XYZ'));
        sc.set(1, s.stemH, 1);
        childMat.compose(pos, quat, sc);
        finalMat.multiplyMatrices(parentMat, childMat);
        stemsRef.current.setMatrixAt(idx, finalMat);

        pos.set(0, s.stemH * 0.92, Math.sin(s.tilt) * s.stemH * 0.78);
        quat.setFromEuler(euler.set(s.leafPitch + 0.48, 0, 0, 'XYZ'));
        sc.set(s.leafScale, s.leafScale, s.leafScale);
        childMat.compose(pos, quat, sc);
        finalMat.multiplyMatrices(parentMat, childMat);
        leavesRef.current.setMatrixAt(idx, finalMat);
        color.set(s.tint);
        leavesRef.current.setColorAt(idx, color);
      }
      stemsRef.current.instanceMatrix.needsUpdate = true;
      stemsRef.current.computeBoundingSphere();
      leavesRef.current.instanceMatrix.needsUpdate = true;
      if (leavesRef.current.instanceColor) leavesRef.current.instanceColor.needsUpdate = true;
      leavesRef.current.computeBoundingSphere();
    }
  }, [stems]);

  return (
    <group position={position} scale={[scale, scale, scale]}>
      <instancedMesh
        ref={stemsRef}
        args={[stemGeo, mats.bananaStem, stems.length]}
      />
      <instancedMesh
        ref={leavesRef}
        args={[leafGeo, mats.bananaLeaf, stems.length]}
        receiveShadow
      />
    </group>
  );
};

/* ============================================================================
 * 3. CASCADING MAGENTA BOUGAINVILLEA (Woody Stems + Veined Leaves + Bracts)
 * ========================================================================== */
export const BougainvilleaCascade: React.FC<{
  position: [number, number, number];
}> = ({ position }) => {
  const leafGeo = useMemo(() => getBractGeometry(), []);
  const caneGeo = useMemo(() => getCaneGeometry(), []);
  const mats = useMemo(() => getSharedMaterials(), []);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const bractsRef = useRef<THREE.InstancedMesh>(null);

  const leafCount = 440;
  const bractCount = 780;

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (leavesRef.current) {
      const leafPalette = ['#29592c', '#356c34', '#417c3c', '#224c25'];
      for (let i = 0; i < leafCount; i++) {
        const u = rand(i * 3 + 1);
        const arc = (u - 0.5) * 3.25;
        const x = arc + (rand(i * 5 + 2) - 0.5) * 0.45;
        const y =
          Math.cos(arc * 0.68) * 0.36 +
          (rand(i * 7 + 3) - 0.5) * 0.56 -
          (rand(i * 11) > 0.65 ? 0.34 : 0);
        const z = (rand(i * 13 + 4) - 0.35) * 0.74;

        dummy.position.set(x, y, z);
        dummy.rotation.set(
          (rand(i * 17) - 0.3) * 1.4,
          rand(i * 19) * Math.PI * 2,
          (rand(i * 23) - 0.5) * 1.2
        );
        const sc = 0.9 + rand(i * 29) * 0.9;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        leavesRef.current.setMatrixAt(i, dummy.matrix);

        color.set(leafPalette[i % leafPalette.length]);
        leavesRef.current.setColorAt(i, color);
      }
      leavesRef.current.instanceMatrix.needsUpdate = true;
      if (leavesRef.current.instanceColor) leavesRef.current.instanceColor.needsUpdate = true;
      leavesRef.current.computeBoundingSphere();
    }

    if (bractsRef.current) {
      const bractPalette = ['#d6287c', '#e03e8c', '#b91c68', '#ec4899', '#c22574', '#f472b6'];
      for (let i = 0; i < bractCount; i++) {
        const cluster = i % 8;
        const cx = -1.3 + cluster * 0.38 + (rand(cluster * 31) - 0.5) * 0.22;
        const cy = 0.16 + Math.sin(cluster * 0.9) * 0.25 - (i % 3 === 0 ? 0.3 : 0);
        const cz = 0.08 + (cluster % 2) * 0.16;

        const r = rand(i * 37 + 5) * 0.48;
        const theta = rand(i * 41 + 6) * Math.PI * 2;
        const phi = (rand(i * 43 + 7) - 0.5) * Math.PI;

        dummy.position.set(
          cx + Math.cos(theta) * Math.cos(phi) * r,
          cy + Math.sin(phi) * r * 0.85,
          cz + Math.sin(theta) * Math.cos(phi) * r * 0.75
        );
        dummy.rotation.set(
          rand(i * 47) * Math.PI,
          rand(i * 53) * Math.PI * 2,
          rand(i * 59) * Math.PI
        );
        const sc = 0.75 + rand(i * 61) * 0.85;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        bractsRef.current.setMatrixAt(i, dummy.matrix);

        color.set(bractPalette[Math.floor(rand(i * 67) * bractPalette.length)]);
        bractsRef.current.setColorAt(i, color);
      }
      bractsRef.current.instanceMatrix.needsUpdate = true;
      if (bractsRef.current.instanceColor) bractsRef.current.instanceColor.needsUpdate = true;
      bractsRef.current.computeBoundingSphere();
    }
  }, []);

  return (
    <group position={position}>
      {/* Woody twisting support canes */}
      {[-0.8, 0.0, 0.75].map((bx, i) => (
        <mesh
          key={i}
          position={[bx, -0.3, -0.08]}
          rotation={[0.28, 0, (i - 1) * 0.22]}
          geometry={caneGeo}
          material={mats.bougCane}
        />
      ))}
      <instancedMesh
        ref={leavesRef}
        args={[leafGeo, mats.bougLeaf, leafCount]}
        receiveShadow
      />
      <instancedMesh
        ref={bractsRef}
        args={[leafGeo, mats.bougBract, bractCount]}
      />
    </group>
  );
};

/* ============================================================================
 * 4. BROAD-LEAF TROPICAL PLANTER (Instanced Veined Leaves + Shared Materials)
 * ========================================================================== */
export const TropicalPlanter: React.FC<{
  position: [number, number, number];
  scale?: number;
  leafCount?: number;
  seed?: number;
  showPot?: boolean;
}> = ({ position, scale = 1, leafCount = 11, seed = 10, showPot = true }) => {
  const leafGeo = useMemo(() => getBroadLeafGeometry(), []);
  const petioleGeo = useMemo(() => getPetioleGeometry(), []);
  const potGeos = useMemo(() => getPotGeometries(), []);
  const mats = useMemo(() => getSharedMaterials(), []);

  const petiolesRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);

  const leaves = useMemo(() => {
    return Array.from({ length: leafCount }).map((_, i) => {
      const yaw = (i / leafCount) * Math.PI * 2 + rand(seed + i * 11) * 0.45;
      // Keep leaf pitch high enough that drooping tips stay above stem base (y_local >= 0)
      const pitch = -0.82 + rand(seed + i * 17) * 0.36;
      const s = 0.68 + rand(seed + i * 23) * 0.55;
      const color = i % 3 === 0 ? '#a8e37c' : i % 3 === 1 ? '#87c762' : '#c0f095';
      return { yaw, pitch, s, color };
    });
  }, [leafCount, seed]);

  useLayoutEffect(() => {
    const parentMat = new THREE.Matrix4();
    const childMat = new THREE.Matrix4();
    const finalMat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const sc = new THREE.Vector3();
    const color = new THREE.Color();

    if (petiolesRef.current && leavesRef.current) {
      for (let idx = 0; idx < leaves.length; idx++) {
        const l = leaves[idx];
        parentMat.makeRotationY(l.yaw);

        pos.set(0, 0.14, 0.04);
        quat.setFromEuler(euler.set(0.28, 0, 0, 'XYZ'));
        sc.set(1, 1, 1);
        childMat.compose(pos, quat, sc);
        finalMat.multiplyMatrices(parentMat, childMat);
        petiolesRef.current.setMatrixAt(idx, finalMat);

        pos.set(0, 0.27, 0.07);
        quat.setFromEuler(euler.set(l.pitch + 0.55, 0, 0, 'XYZ'));
        sc.set(l.s, l.s, l.s);
        childMat.compose(pos, quat, sc);
        finalMat.multiplyMatrices(parentMat, childMat);
        leavesRef.current.setMatrixAt(idx, finalMat);
        color.set(l.color);
        leavesRef.current.setColorAt(idx, color);
      }
      petiolesRef.current.instanceMatrix.needsUpdate = true;
      petiolesRef.current.computeBoundingSphere();
      leavesRef.current.instanceMatrix.needsUpdate = true;
      if (leavesRef.current.instanceColor) leavesRef.current.instanceColor.needsUpdate = true;
      leavesRef.current.computeBoundingSphere();
    }
  }, [leaves]);

  return (
    <group position={position} scale={[scale, scale, scale]}>
      {showPot && (
        <>
          {/* Terracotta Drainage Saucer */}
          <mesh position={[0, 0.015, 0]} geometry={potGeos.saucer} material={mats.potSaucer} receiveShadow />
          {/* Ribbed Terracotta Pot */}
          <mesh position={[0, 0.22, 0]} geometry={potGeos.body} material={mats.potBody} receiveShadow />
          <mesh position={[0, 0.41, 0]} geometry={potGeos.rim} material={mats.potRim} />
          <mesh position={[0, 0.405, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={potGeos.soil} material={mats.potSoil} />
        </>
      )}

      <group position={[0, showPot ? 0.4 : 0.02, 0]}>
        <instancedMesh
          ref={petiolesRef}
          args={[petioleGeo, mats.petiole, leaves.length]}
        />
        <instancedMesh
          ref={leavesRef}
          args={[leafGeo, mats.broadLeaf, leaves.length]}
          receiveShadow
        />
      </group>
    </group>
  );
};

/* ============================================================================
 * 5. TROPICAL FERN ROSETTE & INSTANCED GARDEN UNDERGROWTH + RIVER PEBBLES
 * ========================================================================== */
const TropicalFern: React.FC<{
  position: [number, number, number];
  scale?: number;
  seed?: number;
}> = ({ position, scale = 1, seed = 100 }) => {
  const frondGeo = useMemo(() => getFrondGeometry(), []);
  const mats = useMemo(() => getSharedMaterials(), []);
  const frondsRef = useRef<THREE.InstancedMesh>(null);

  const fronds = useMemo(() => {
    const count = 12;
    return Array.from({ length: count }).map((_, i) => {
      const yaw = (i / count) * Math.PI * 2 + rand(seed + i * 7) * 0.4;
      // Keep pitch in [-0.85, -0.41] so arched frond leaflets stay strictly above ground
      const pitch = -0.85 + (i % 3) * 0.16 + rand(seed + i * 13) * 0.12;
      const s = 0.22 + (i % 2) * 0.06 + rand(seed + i * 19) * 0.05;
      const color = i % 2 === 0 ? '#4d8236' : '#3a6a29';
      return { yaw, pitch, s, color };
    });
  }, [seed]);

  useLayoutEffect(() => {
    if (!frondsRef.current) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // 'YXZ' applies yaw around Y first, then pitch around local X (matching BananaPlant)
    for (let idx = 0; idx < fronds.length; idx++) {
      const f = fronds[idx];
      dummy.position.set(0, 0.04, 0);
      dummy.rotation.set(f.pitch, f.yaw, 0, 'YXZ');
      dummy.scale.set(f.s, f.s, f.s);
      dummy.updateMatrix();
      frondsRef.current.setMatrixAt(idx, dummy.matrix);
      color.set(f.color);
      frondsRef.current.setColorAt(idx, color);
    }
    frondsRef.current.instanceMatrix.needsUpdate = true;
    if (frondsRef.current.instanceColor) frondsRef.current.instanceColor.needsUpdate = true;
    frondsRef.current.computeBoundingSphere();
  }, [fronds]);

  return (
    <group position={position} scale={[scale, scale, scale]}>
      <instancedMesh
        ref={frondsRef}
        args={[frondGeo, mats.fernFrond, fronds.length]}
        receiveShadow
      />
    </group>
  );
};

const InstancedGardenDetails: React.FC = () => {
  const bladeGeo = useMemo(() => createGrassBladeGeometry(), []);
  const leafGeo = useMemo(() => getBroadLeafGeometry(), []);
  const pebbleGeo = useMemo(() => new THREE.DodecahedronGeometry(0.052, 1), []);
  const dryLeafGeo = useMemo(() => createTropicalLeafGeometry(0.11, 0.045, 0.015, 0.01, 2), []);
  const mats = useMemo(() => getSharedMaterials(), []);

  useEffect(() => {
    return () => {
      bladeGeo.dispose();
      pebbleGeo.dispose();
      dryLeafGeo.dispose();
    };
  }, [bladeGeo, pebbleGeo, dryLeafGeo]);

  const grassRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const pebbleRef = useRef<THREE.InstancedMesh>(null);
  const streetLeafRef = useRef<THREE.InstancedMesh>(null);

  const grassCount = 2400;
  const shrubCount = 1500;
  const pebbleCount = 380;
  const streetLeafCount = 90;

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (grassRef.current) {
      const grassPalette = ['#4b7a32', '#5b8c3c', '#3c6828', '#6a9b48', '#45702d'];
      for (let i = 0; i < grassCount; i++) {
        let gx = 0;
        let gz = 0;
        for (let attempt = 0; attempt < 6; attempt++) {
          const s = i + attempt * 997;
          const zone = i % 5;
          if (zone === 0) {
            // Left side path strictly west of stepping stones (x <= -0.15) & side steps (x <= -0.14)
            gx = -1.1 + rand(s * 7 + 1) * 0.85;
            gz = -6.0 + rand(s * 11 + 2) * 14.4;
          } else if (zone === 1) {
            // Left boundary margin strictly inside wall (x > -1.80)
            gx = -1.70 + rand(s * 7 + 3) * 0.54;
            gz = -8.0 + rand(s * 11 + 4) * 16.4;
          } else if (zone === 2) {
            // Right side path strictly east of stepping stones (x >= 12.21) & side steps (x >= 12.36)
            gx = 12.44 + rand(s * 7 + 5) * 0.64;
            gz = -5.5 + rand(s * 11 + 6) * 11.9;
          } else if (zone === 3) {
            // Right boundary margin strictly inside wall (x < 13.85)
            gx = 13.10 + rand(s * 7 + 7) * 0.62;
            gz = -7.8 + rand(s * 11 + 8) * 14.2;
          } else {
            // Backyard lawn clear of rear terracotta steps (z < -7.22) and stepping stones (x in 2.42..3.98)
            gx = 0.2 + rand(s * 7 + 9) * 5.2;
            if (gx >= 2.30 && gx <= 4.10) {
              gx = gx < 3.2 ? 2.22 - (gx - 2.30) * 0.5 : 4.18 + (4.10 - gx) * 0.5;
            }
            gz = -10.8 + rand(s * 11 + 10) * 3.4;
            if (gx >= 1.5 && gx <= 4.9 && gz > -7.35) {
              gz = -7.35 - (gz + 7.35);
            }
          }
          if (!isOverHardscape(gx, gz, 0.06)) break;
        }
        const gy = getGardenGroundY(gx, gz);

        dummy.position.set(gx, gy, gz);
        dummy.rotation.set(
          (rand(i * 13 + 1) - 0.5) * 0.25,
          rand(i * 17 + 2) * Math.PI * 2,
          (rand(i * 19 + 3) - 0.5) * 0.25
        );
        const sc = 0.65 + rand(i * 23 + 4) * 0.9;
        dummy.scale.set(sc, sc * (0.8 + rand(i * 29) * 0.6), sc);
        dummy.updateMatrix();
        grassRef.current.setMatrixAt(i, dummy.matrix);

        color.set(grassPalette[i % grassPalette.length]);
        grassRef.current.setColorAt(i, color);
      }
      grassRef.current.instanceMatrix.needsUpdate = true;
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
      grassRef.current.computeBoundingSphere();
    }

    if (shrubRef.current) {
      const shrubPalette = ['#9be06c', '#7ec758', '#b5ec8a', '#6ab547', '#d1f2a5'];
      for (let i = 0; i < shrubCount; i++) {
        let sx = 0;
        let sz = 0;
        let sc = 0.4;
        for (let attempt = 0; attempt < 6; attempt++) {
          const s = i + attempt * 997;
          const zone = i % 5;
          if (zone === 0 || zone === 1) {
            // Left garden border strictly clear of boundary wall (x=-1.80), steps (-0.14), stones (-0.05), gw-left (0.49)
            sx = -1.18 + rand(s * 5 + (zone === 0 ? 1 : 3)) * 0.42;
            sz = zone === 0 ? -4.5 + rand(s * 7 + 2) * 12.6 : -8.2 + rand(s * 7 + 4) * 16.3;
            sc = 0.40 + rand(s * 23) * 0.36;
          } else if (zone === 2 || zone === 3) {
            // Right garden border strictly clear of right steps (12.36), stones (12.21), gw-right (11.51), boundary (13.85)
            sx = 12.92 + rand(s * 5 + (zone === 2 ? 5 : 7)) * 0.32;
            sz = zone === 2 ? -4.8 + rand(s * 7 + 6) * 11.2 : -8.2 + rand(s * 7 + 8) * 14.6;
            sc = 0.40 + rand(s * 23) * 0.32;
          } else if (i % 10 === 4) {
            // Front garden soil bed clear of house wall (z=8.51) and front boundary wall (z=10.32)
            sx = 0.70 + rand(s * 5 + 9) * 3.1;
            sz = 9.10 + rand(s * 7 + 10) * 0.62;
            sc = 0.40 + rand(s * 23) * 0.32;
          } else {
            // Rear backyard shrubs strictly clear of rear terracotta steps (z <= -7.22) & stepping stones (x in 2.42..3.98)
            sx = rand(s * 5 + 9) < 0.5 ? 0.35 + rand(s * 5 + 11) * 1.45 : 4.58 + rand(s * 5 + 13) * 1.47;
            sz = -9.6 + rand(s * 7 + 10) * 1.75;
            sc = 0.40 + rand(s * 23) * 0.36;
          }
          if (!isOverHardscape(sx, sz, 0.68 * sc + 0.02)) break;
        }
        const groundY = getGardenGroundY(sx, sz);
        const sy = groundY + 0.04 + rand(i * 11) * 0.34;
        dummy.position.set(sx, sy, sz);
        dummy.rotation.set(
          -0.25 + (rand(i * 13) - 0.5) * 0.55,
          rand(i * 17) * Math.PI * 2,
          (rand(i * 19) - 0.5) * 0.35
        );
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        shrubRef.current.setMatrixAt(i, dummy.matrix);

        color.set(shrubPalette[i % shrubPalette.length]);
        shrubRef.current.setColorAt(i, color);
      }
      shrubRef.current.instanceMatrix.needsUpdate = true;
      if (shrubRef.current.instanceColor) shrubRef.current.instanceColor.needsUpdate = true;
      shrubRef.current.computeBoundingSphere();
    }

    if (pebbleRef.current) {
      const pebblePalette = ['#8f877d', '#a69e92', '#6f6961', '#b5ada0', '#7a7066', '#9e9183'];
      for (let i = 0; i < pebbleCount; i++) {
        let px = 0;
        let pz = 0;
        if (i < 290) {
          // Front garden soil bed (z = 8.40..10.30, y = 0.015), clear of house & boundary walls
          px = 0.35 + rand(i * 31 + 1) * 3.9;
          pz = 8.62 + rand(i * 37 + 2) * 1.56;
        } else {
          // Rear left border clear of stepping stones (x < -0.05) and boundary wall (x > -1.80)
          px = -1.62 + rand(i * 31 + 3) * 1.38;
          pz = -8.5 + rand(i * 37 + 4) * 2.1;
        }
        const py = getGardenGroundY(px, pz) + 0.008;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rand(i * 41) * Math.PI, rand(i * 43) * Math.PI, rand(i * 47) * Math.PI);
        const sx = 0.7 + rand(i * 53) * 0.9;
        const sy = 0.4 + rand(i * 59) * 0.4;
        const sz = 0.7 + rand(i * 61) * 0.8;
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        pebbleRef.current.setMatrixAt(i, dummy.matrix);

        color.set(pebblePalette[i % pebblePalette.length]);
        pebbleRef.current.setColorAt(i, color);
      }
      pebbleRef.current.instanceMatrix.needsUpdate = true;
      if (pebbleRef.current.instanceColor) pebbleRef.current.instanceColor.needsUpdate = true;
      pebbleRef.current.computeBoundingSphere();
    }

    if (streetLeafRef.current) {
      const dryPalette = ['#8a6942', '#735634', '#9b7b4e', '#634a2d'];
      for (let i = 0; i < streetLeafCount; i++) {
        const lx = -1.5 + rand(i * 41 + 1) * 15.0;
        // Clear of curb (z = 10.95..11.09) and seated flush on asphalt roadway (y = -0.03)
        const lz = 11.25 + rand(i * 43 + 2) * 1.75;
        dummy.position.set(lx, getGardenGroundY(lx, lz) + 0.005, lz);
        dummy.rotation.set(0.05, rand(i * 47) * Math.PI * 2, 0.04);
        const sc = 0.7 + rand(i * 53) * 0.6;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        streetLeafRef.current.setMatrixAt(i, dummy.matrix);
        color.set(dryPalette[i % dryPalette.length]);
        streetLeafRef.current.setColorAt(i, color);
      }
      streetLeafRef.current.instanceMatrix.needsUpdate = true;
      if (streetLeafRef.current.instanceColor) streetLeafRef.current.instanceColor.needsUpdate = true;
      streetLeafRef.current.computeBoundingSphere();
    }
  }, []);

  return (
    <group>
      <instancedMesh ref={grassRef} args={[bladeGeo, mats.grass, grassCount]} receiveShadow />
      <instancedMesh ref={shrubRef} args={[leafGeo, mats.broadLeaf, shrubCount]} receiveShadow />
      <instancedMesh ref={pebbleRef} args={[pebbleGeo, mats.pebble, pebbleCount]} receiveShadow />
      <instancedMesh ref={streetLeafRef} args={[dryLeafGeo, mats.dryLeaf, streetLeafCount]} receiveShadow />
    </group>
  );
};

/* ============================================================================
 * 6. TROPICAL GARDEN CLUSTERS (Front Bed, Deep Side Borders & Backyard)
 * ========================================================================== */
export const TropicalGardenBed: React.FC = () => {
  return (
    <group>
      <InstancedGardenDetails />

      {/* Front Garden Broad-Leaf & Banana Clusters (centered between z=8.51 wall and z=10.30 boundary) */}
      <TropicalPlanter position={[1.25, 0.015, 9.42]} scale={0.82} leafCount={12} seed={1} showPot={false} />
      <TropicalPlanter position={[2.25, 0.015, 9.46]} scale={0.82} leafCount={11} seed={2} showPot={false} />
      <TropicalPlanter position={[3.15, 0.015, 9.42]} scale={0.82} leafCount={12} seed={3} showPot={false} />
      <TropicalPlanter position={[0.92, 0.015, 9.48]} scale={0.78} leafCount={9} seed={4} showPot={false} />
      <BananaPlant position={[13.05, -0.05, 7.25]} scale={0.56} seed={60} />

      {/* Deep Left Side Garden Shrubs, Elephant-Ears & Banana Palms (strictly between x=-1.80 wall and steps/stones) */}
      <TropicalPlanter position={[-0.92, 0.008, 7.65]} scale={0.76} leafCount={11} seed={15} showPot={false} />
      <TropicalPlanter position={[-0.92, 0.008, 6.35]} scale={0.74} leafCount={10} seed={16} showPot={false} />
      <TropicalPlanter position={[-0.96, 0.008, 3.35]} scale={0.76} leafCount={11} seed={17} showPot={false} />
      <TropicalPlanter position={[-0.92, 0.008, 1.35]} scale={0.76} leafCount={11} seed={35} showPot={false} />
      <TropicalPlanter position={[-0.92, 0.008, -0.85]} scale={0.76} leafCount={10} seed={36} showPot={false} />
      <TropicalPlanter position={[-0.92, 0.008, -3.1]} scale={0.74} leafCount={10} seed={37} showPot={false} />
      <BananaPlant position={[-0.95, 0.008, -3.4]} scale={0.58} seed={61} />
      <TropicalPlanter position={[-0.98, 0.008, 6.2]} scale={0.76} leafCount={10} seed={38} showPot={false} />
      <TropicalPlanter position={[-0.98, 0.008, 2.4]} scale={0.78} leafCount={11} seed={18} showPot={false} />
      <TropicalPlanter position={[-0.98, 0.008, -1.6]} scale={0.78} leafCount={12} seed={19} showPot={false} />
      <TropicalPlanter position={[-0.98, 0.008, -5.2]} scale={0.78} leafCount={12} seed={39} showPot={false} />

      {/* Deep Right Side Garden Plants, Banana Palms & Boundary Shrubs (between right steps/stones and x=13.85 wall) */}
      <TropicalPlanter position={[13.06, -0.05, 7.65]} scale={0.74} leafCount={12} seed={6} showPot={false} />
      <TropicalPlanter position={[13.06, 0.008, 6.15]} scale={0.74} leafCount={10} seed={20} showPot={false} />
      <TropicalPlanter position={[13.06, 0.008, 4.95]} scale={0.74} leafCount={10} seed={40} showPot={false} />
      <TropicalPlanter position={[13.06, 0.008, 1.85]} scale={0.74} leafCount={11} seed={41} showPot={false} />
      <TropicalPlanter position={[13.06, 0.008, -0.35]} scale={0.74} leafCount={11} seed={42} showPot={false} />
      <TropicalPlanter position={[13.06, 0.008, -2.85]} scale={0.74} leafCount={11} seed={43} showPot={false} />
      <BananaPlant position={[13.05, 0.008, -3.6]} scale={0.56} seed={62} />
      <TropicalPlanter position={[13.08, -0.05, 7.7]} scale={0.72} leafCount={11} seed={21} showPot={false} />
      <TropicalPlanter position={[13.08, 0.008, 5.2]} scale={0.72} leafCount={11} seed={7} showPot={false} />
      <TropicalPlanter position={[13.08, 0.008, 1.4]} scale={0.72} leafCount={11} seed={8} showPot={false} />
      <TropicalPlanter position={[13.08, 0.008, -2.4]} scale={0.72} leafCount={12} seed={44} showPot={false} />
      <TropicalPlanter position={[13.08, 0.008, -5.6]} scale={0.72} leafCount={12} seed={45} showPot={false} />

      {/* Rear Backyard Banana, Fern & Tropical Clusters (seated on lawn y = -0.05, clear of steps, stones & gw-left) */}
      <BananaPlant position={[10.4, -0.05, -7.65]} scale={1.15} seed={63} />
      <BananaPlant position={[-0.58, -0.05, -7.85]} scale={0.78} seed={64} />
      <TropicalFern position={[1.25, -0.05, -7.95]} scale={0.86} seed={101} />
      <TropicalFern position={[5.65, -0.05, -7.55]} scale={0.88} seed={102} />
      <TropicalFern position={[13.05, 0.008, 5.45]} scale={0.75} seed={103} />
      <TropicalFern position={[-0.95, 0.008, 6.85]} scale={0.76} seed={104} />
      <TropicalFern position={[1.55, 0.015, 9.45]} scale={0.88} seed={105} />
      <TropicalPlanter position={[5.85, -0.05, -6.75]} scale={0.95} leafCount={12} seed={9} showPot={false} />
      <TropicalPlanter position={[9.4, -0.05, -6.75]} scale={1.05} leafCount={12} seed={10} showPot={false} />
      <TropicalPlanter position={[0.35, -0.05, -7.75]} scale={1.0} leafCount={10} seed={25} showPot={false} />
      <TropicalPlanter position={[-0.35, -0.05, -8.8]} scale={1.25} leafCount={12} seed={26} showPot={false} />
      <TropicalPlanter position={[12.55, -0.05, -8.5]} scale={1.2} leafCount={12} seed={27} showPot={false} />

      {/* Hanging Green Ivy / Vines Seated Cleanly Above Side & Backyard Boundary Wall Caps (cap top y = 1.49) */}
      <TropicalPlanter position={[-1.9, 1.49, -3.5]} scale={0.78} leafCount={10} seed={31} showPot={false} />
      <TropicalPlanter position={[-1.9, 1.49, -7.4]} scale={0.85} leafCount={11} seed={32} showPot={false} />
      <TropicalPlanter position={[13.95, 1.49, -3.8]} scale={0.82} leafCount={10} seed={33} showPot={false} />
      <TropicalPlanter position={[13.95, 1.49, -7.6]} scale={0.88} leafCount={11} seed={34} showPot={false} />
    </group>
  );
};

/* ============================================================================
 * 7. OVERHEAD DAPPLED-SHADOW CANOPY TREE & NEIGHBORHOOD PALMS
 * ========================================================================== */
const TropicalCanopyTree: React.FC<{
  position: [number, number, number];
  height?: number;
  seed?: number;
}> = ({ position, height = 7.4, seed = 200 }) => {
  const leafGeo = useMemo(() => getBroadLeafGeometry(), []);
  const trunkGeo = useMemo(() => getCanopyTrunkGeometry(), []);
  const mats = useMemo(() => getSharedMaterials(), []);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const leafCount = 420;

  useLayoutEffect(() => {
    if (!crownRef.current) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = ['#8ad45b', '#6ab845', '#a6e378', '#5aa339', '#77c44e'];
    for (let i = 0; i < leafCount; i++) {
      const cluster = i % 6;
      const ca = (cluster / 6) * Math.PI * 2 + rand(seed + cluster) * 0.6;
      const cr = cluster === 0 ? 0.3 : 1.1 + rand(seed + cluster * 3) * 0.85;
      const cx = Math.cos(ca) * cr;
      const cz = Math.sin(ca) * cr;
      const cy = height + (cluster === 0 ? 0.9 : 0.25 + rand(seed + cluster * 5) * 0.65);

      const r = rand(seed + i * 7) * 1.15;
      const th = rand(seed + i * 11) * Math.PI * 2;
      const ph = (rand(seed + i * 13) - 0.5) * Math.PI;
      dummy.position.set(
        cx + Math.cos(th) * Math.cos(ph) * r,
        cy + Math.sin(ph) * r * 0.6,
        cz + Math.sin(th) * Math.cos(ph) * r
      );
      dummy.rotation.set(
        (rand(seed + i * 17) - 0.5) * 1.2,
        rand(seed + i * 19) * Math.PI * 2,
        (rand(seed + i * 23) - 0.5) * 0.8
      );
      const sc = 0.72 + rand(seed + i * 29) * 0.58;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      crownRef.current.setMatrixAt(i, dummy.matrix);
      color.set(palette[i % palette.length]);
      crownRef.current.setColorAt(i, color);
    }
    crownRef.current.instanceMatrix.needsUpdate = true;
    if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
    crownRef.current.computeBoundingSphere();
  }, [height, seed]);

  return (
    <group position={position}>
      <mesh
        position={[0, height * 0.45, 0]}
        rotation={[0.04, 0, -0.05]}
        scale={[1, height * 0.9, 1]}
        geometry={trunkGeo}
        material={mats.canopyTrunk}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={crownRef}
        args={[leafGeo, mats.canopyLeaf, leafCount]}
        castShadow
        receiveShadow
      />
    </group>
  );
};

export const NeighborhoodCanopy: React.FC = () => {
  const palms: Array<{
    pos: [number, number, number];
    h: number;
    lx: number;
    lz: number;
    seed: number;
    fs?: number;
  }> = [
    // Seated on lawn (y = -0.05) or side path (y = 0.008), clear of sidewalk (z=10.425..11.075) and road (z=10.9..16.3)
    { pos: [-2.55, -0.05, 9.75], h: 7.2, lx: 0.35, lz: 0.2, seed: 11, fs: 1.0 },
    { pos: [-2.8, -0.05, 5.4], h: 8.6, lx: 0.8, lz: -0.3, seed: 22, fs: 1.15 },
    { pos: [-2.6, -0.05, -2.5], h: 7.8, lx: 0.6, lz: 0.3, seed: 28, fs: 1.1 },
    { pos: [13.55, 0.008, 5.2], h: 8.3, lx: -0.25, lz: 0.25, seed: 33, fs: 1.05 },
    { pos: [13.55, 0.008, -2.4], h: 8.6, lx: -0.25, lz: 0.25, seed: 38, fs: 1.05 },
    { pos: [12.6, -0.05, -8.2], h: 8.4, lx: -0.5, lz: 0.4, seed: 44, fs: 1.15 },
    { pos: [9.5, -0.05, -9.0], h: 9.0, lx: 0.4, lz: 0.3, seed: 55, fs: 1.15 },
    { pos: [4.2, -0.05, -9.6], h: 7.8, lx: -0.4, lz: 0.5, seed: 66, fs: 1.05 },
    { pos: [-2.4, -0.05, -8.8], h: 7.4, lx: 0.5, lz: 0.4, seed: 77, fs: 1.05 },
  ];

  return (
    <group>
      {/* Front Verge & Rear Shade Trees casting dappled leaf shadows, clear of sidewalk & road */}
      <TropicalCanopyTree position={[-3.6, -0.05, 9.5]} height={6.8} seed={211} />
      <TropicalCanopyTree position={[14.8, -0.05, -7.2]} height={7.6} seed={212} />

      {palms.map((p, idx) => (
        <PalmTree
          key={idx}
          position={p.pos}
          height={p.h}
          leanX={p.lx}
          leanZ={p.lz}
          seed={p.seed}
          frondScale={p.fs}
        />
      ))}

      <TropicalPlanter position={[6.7, -0.05, -8.65]} scale={2.2} leafCount={14} seed={81} showPot={false} />
      <TropicalPlanter position={[8.6, -0.05, -8.8]} scale={2.5} leafCount={14} seed={82} showPot={false} />
      <TropicalPlanter position={[10.8, -0.05, -8.4]} scale={2.3} leafCount={13} seed={83} showPot={false} />
    </group>
  );
};
