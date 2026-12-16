import React, { useLayoutEffect, useMemo, useRef } from 'react';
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
 * Builds a complete arched pinnate palm frond (central rachis + 30 angled leaflets)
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

/* ============================================================================
 * 1. TROPICAL COCONUT PALM TREE (Normal-Mapped Trunk + Coconut Cluster)
 * ========================================================================== */
export const PalmTree: React.FC<{
  position: [number, number, number];
  height?: number;
  leanX?: number;
  leanZ?: number;
  seed?: number;
  frondScale?: number;
}> = ({ position, height = 6.8, leanX = 0.45, leanZ = 0.2, seed = 1, frondScale = 1 }) => {
  const barkPBR = useMemo(() => getPalmBarkTextures(), []);
  const frondGeo = useMemo(() => getFrondGeometry(), []);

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

  return (
    <group position={position}>
      <mesh geometry={trunkGeo} castShadow receiveShadow>
        <meshStandardMaterial
          map={barkPBR.map}
          normalMap={barkPBR.normalMap}
          normalScale={new THREE.Vector2(1.2, 1.2)}
          roughnessMap={barkPBR.roughnessMap}
          roughness={0.92}
        />
      </mesh>
      <mesh position={[leanX, height - 0.18, leanZ]} castShadow>
        <cylinderGeometry args={[0.11, 0.13, 0.55, 10]} />
        <meshStandardMaterial color="#4b6c36" roughness={0.78} />
      </mesh>
      {/* Coconut Cluster beneath Crownshaft */}
      {[0, 1.4, 2.8, 4.3].map((ang, idx) => (
        <mesh
          key={idx}
          position={[
            leanX + Math.cos(ang + seed) * 0.14,
            height - 0.38 - (idx % 2) * 0.08,
            leanZ + Math.sin(ang + seed) * 0.14,
          ]}
          castShadow
        >
          <sphereGeometry args={[0.095, 10, 10]} />
          <meshStandardMaterial color={idx % 2 === 0 ? '#5c6b2d' : '#6c4f31'} roughness={0.65} />
        </mesh>
      ))}
      <group position={[leanX, height + 0.08, leanZ]}>
        {fronds.map((f, idx) => (
          <mesh
            key={idx}
            geometry={frondGeo}
            rotation={[f.pitch, f.yaw, f.roll]}
            scale={[f.s, f.s, f.s]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color={f.color}
              roughness={0.46}
              sheen={0.28}
              sheenColor="#a8e070"
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
};

/* ============================================================================
 * 2. TROPICAL BANANA / BIRD-OF-PARADISE PLANT (Matches all 4 photos!)
 * ========================================================================== */
export const BananaPlant: React.FC<{
  position: [number, number, number];
  scale?: number;
  seed?: number;
}> = ({ position, scale = 1, seed = 10 }) => {
  const leafPBR = useMemo(() => getBananaLeafTextures(), []);
  const leafGeo = useMemo(() => getBananaLeafGeometry(), []);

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

  return (
    <group position={position} scale={[scale, scale, scale]}>
      {stems.map((s, idx) => (
        <group key={idx} rotation={[0, s.yaw, 0]}>
          {/* Overlapping green pseudostem sheath */}
          <mesh
            position={[0, s.stemH * 0.48, Math.sin(s.tilt) * s.stemH * 0.38]}
            rotation={[s.tilt, 0, 0]}
            castShadow
          >
            <cylinderGeometry args={[0.022, 0.042, s.stemH, 8]} />
            <meshStandardMaterial color="#58853a" roughness={0.62} />
          </mesh>
          {/* Veined Banana Leaf Blade */}
          <mesh
            geometry={leafGeo}
            position={[0, s.stemH * 0.92, Math.sin(s.tilt) * s.stemH * 0.78]}
            rotation={[s.leafPitch + 0.48, 0, 0]}
            scale={[s.leafScale, s.leafScale, s.leafScale]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              map={leafPBR.map}
              normalMap={leafPBR.normalMap}
              normalScale={new THREE.Vector2(0.85, 0.85)}
              roughnessMap={leafPBR.roughnessMap}
              color={s.tint}
              roughness={0.38}
              clearcoat={0.28}
              clearcoatRoughness={0.25}
              sheen={0.25}
              sheenColor="#c5f298"
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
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
  const leafPBR = useMemo(() => getTropicalLeafTextures(), []);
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
    }
  }, []);

  return (
    <group position={position}>
      {/* Woody twisting support canes */}
      {[-0.8, 0.0, 0.75].map((bx, i) => (
        <mesh key={i} position={[bx, -0.3, -0.08]} rotation={[0.28, 0, (i - 1) * 0.22]} castShadow>
          <cylinderGeometry args={[0.018, 0.032, 1.3, 6]} />
          <meshStandardMaterial color="#4a382b" roughness={0.9} />
        </mesh>
      ))}
      <instancedMesh ref={leavesRef} args={[leafGeo, undefined, leafCount]} castShadow receiveShadow>
        <meshPhysicalMaterial
          normalMap={leafPBR.normalMap}
          roughness={0.48}
          clearcoat={0.22}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
      <instancedMesh ref={bractsRef} args={[leafGeo, undefined, bractCount]} castShadow>
        <meshPhysicalMaterial roughness={0.62} sheen={0.2} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
};

/* ============================================================================
 * 4. BROAD-LEAF TROPICAL PLANTER (Normal-Mapped Veined Leaves + Terracotta Pot)
 * ========================================================================== */
export const TropicalPlanter: React.FC<{
  position: [number, number, number];
  scale?: number;
  leafCount?: number;
  seed?: number;
  showPot?: boolean;
}> = ({ position, scale = 1, leafCount = 11, seed = 10, showPot = true }) => {
  const leafGeo = useMemo(() => getBroadLeafGeometry(), []);
  const leafPBR = useMemo(() => getTropicalLeafTextures(), []);

  const leaves = useMemo(() => {
    return Array.from({ length: leafCount }).map((_, i) => {
      const yaw = (i / leafCount) * Math.PI * 2 + rand(seed + i * 11) * 0.45;
      const pitch = -0.78 + rand(seed + i * 17) * 0.48;
      const s = 0.68 + rand(seed + i * 23) * 0.55;
      const color = i % 3 === 0 ? '#a8e37c' : i % 3 === 1 ? '#87c762' : '#c0f095';
      return { yaw, pitch, s, color };
    });
  }, [leafCount, seed]);

  return (
    <group position={position} scale={[scale, scale, scale]}>
      {showPot && (
        <>
          {/* Terracotta Drainage Saucer */}
          <mesh position={[0, 0.015, 0]} receiveShadow>
            <cylinderGeometry args={[0.175, 0.16, 0.03, 20]} />
            <meshStandardMaterial color="#9e4e32" roughness={0.82} />
          </mesh>
          {/* Ribbed Terracotta Pot */}
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.19, 0.14, 0.42, 20]} />
            <meshStandardMaterial color="#b35e3f" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.41, 0]} castShadow>
            <cylinderGeometry args={[0.205, 0.2, 0.045, 20]} />
            <meshStandardMaterial color="#a85537" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.405, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.18, 16]} />
            <meshStandardMaterial color="#2a1f18" roughness={0.96} />
          </mesh>
        </>
      )}

      <group position={[0, showPot ? 0.4 : 0.02, 0]}>
        {leaves.map((l, idx) => (
          <group key={idx} rotation={[0, l.yaw, 0]}>
            <mesh position={[0, 0.14, 0.04]} rotation={[0.28, 0, 0]} castShadow>
              <cylinderGeometry args={[0.008, 0.012, 0.3, 6]} />
              <meshStandardMaterial color="#3c6b2d" roughness={0.68} />
            </mesh>
            <mesh
              geometry={leafGeo}
              position={[0, 0.27, 0.07]}
              rotation={[l.pitch + 0.55, 0, 0]}
              scale={[l.s, l.s, l.s]}
              castShadow
              receiveShadow
            >
              <meshPhysicalMaterial
                map={leafPBR.map}
                normalMap={leafPBR.normalMap}
                normalScale={new THREE.Vector2(0.8, 0.8)}
                roughnessMap={leafPBR.roughnessMap}
                color={l.color}
                roughness={0.36}
                clearcoat={0.32}
                clearcoatRoughness={0.22}
                sheen={0.24}
                sheenColor="#b9eb8a"
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
};

/* ============================================================================
 * 5. INSTANCED 3D BORDER GRASS & RIVER PEBBLE MULCH BED
 * ========================================================================== */
const InstancedGardenDetails: React.FC = () => {
  const bladeGeo = useMemo(() => createGrassBladeGeometry(), []);
  const pebbleGeo = useMemo(() => new THREE.DodecahedronGeometry(0.052, 1), []);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const pebbleRef = useRef<THREE.InstancedMesh>(null);

  const grassCount = 2400;
  const pebbleCount = 380;

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (grassRef.current) {
      const grassPalette = ['#4b7a32', '#5b8c3c', '#3c6828', '#6a9b48', '#45702d'];
      for (let i = 0; i < grassCount; i++) {
        let gx = 0;
        let gz = 0;
        const zone = i % 5;
        if (zone === 0) {
          // Left side garden bed edge (x: -0.05..0.55, z: -6..8.4)
          gx = -0.05 + rand(i * 7 + 1) * 0.58;
          gz = -6.0 + rand(i * 11 + 2) * 14.4;
        } else if (zone === 1) {
          // Left boundary border (x: -1.75..-1.25, z: -8..9)
          gx = -1.75 + rand(i * 7 + 3) * 0.52;
          gz = -8.0 + rand(i * 11 + 4) * 17.0;
        } else if (zone === 2) {
          // Right side garden bed edge (x: 11.45..12.05, z: -5.5..7.5)
          gx = 11.45 + rand(i * 7 + 5) * 0.6;
          gz = -5.5 + rand(i * 11 + 6) * 13.0;
        } else if (zone === 3) {
          // Right boundary border (x: 13.25..13.8, z: -7.5..7.5)
          gx = 13.25 + rand(i * 7 + 7) * 0.55;
          gz = -7.5 + rand(i * 11 + 8) * 15.0;
        } else {
          // Rear backyard lawn fringe around stepping stones (x: 0.4..5.4, z: -9.8..-6.6)
          gx = 0.4 + rand(i * 7 + 9) * 5.0;
          gz = -9.8 + rand(i * 11 + 10) * 3.2;
        }

        dummy.position.set(gx, 0.0, gz);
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
    }

    if (pebbleRef.current) {
      const pebblePalette = ['#8f877d', '#a69e92', '#6f6961', '#b5ada0', '#7a7066', '#9e9183'];
      for (let i = 0; i < pebbleCount; i++) {
        let px = 0;
        let pz = 0;
        if (i < 290) {
          // Front garden soil bed (x: 0.35..4.35, z: 8.55..10.25)
          px = 0.35 + rand(i * 31 + 1) * 4.0;
          pz = 8.55 + rand(i * 37 + 2) * 1.7;
        } else {
          // Rear-left gravel border strip (backside_view.png bottom-right)
          px = -1.6 + rand(i * 31 + 3) * 1.8;
          pz = -8.5 + rand(i * 37 + 4) * 3.8;
        }
        dummy.position.set(px, 0.022, pz);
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
    }
  }, []);

  return (
    <group>
      <instancedMesh ref={grassRef} args={[bladeGeo, undefined, grassCount]} receiveShadow>
        <meshStandardMaterial roughness={0.62} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={pebbleRef} args={[pebbleGeo, undefined, pebbleCount]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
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

      {/* Front Garden Broad-Leaf & Banana Clusters (front_view.png) */}
      <TropicalPlanter position={[1.25, 0.02, 9.35]} scale={1.08} leafCount={12} seed={1} showPot={false} />
      <TropicalPlanter position={[2.25, 0.02, 9.45]} scale={1.02} leafCount={11} seed={2} showPot={false} />
      <TropicalPlanter position={[3.15, 0.02, 9.32]} scale={1.1} leafCount={12} seed={3} showPot={false} />
      <TropicalPlanter position={[0.92, 0.02, 9.55]} scale={0.85} leafCount={9} seed={4} showPot={false} />
      <BananaPlant position={[11.65, 0.02, 6.75]} scale={1.18} seed={60} />

      {/* Deep Left Side Garden Shrubs, Elephant-Ears & Banana Palms (leftside_view.png) */}
      <TropicalPlanter position={[0.26, 0.02, 7.65]} scale={1.05} leafCount={11} seed={15} showPot={false} />
      <TropicalPlanter position={[0.26, 0.02, 6.35]} scale={0.95} leafCount={10} seed={16} showPot={false} />
      <TropicalPlanter position={[0.26, 0.02, 3.35]} scale={1.08} leafCount={11} seed={17} showPot={false} />
      <TropicalPlanter position={[0.26, 0.02, 1.35]} scale={1.12} leafCount={11} seed={35} showPot={false} />
      <TropicalPlanter position={[0.26, 0.02, -0.85]} scale={1.1} leafCount={10} seed={36} showPot={false} />
      <TropicalPlanter position={[0.26, 0.02, -3.1]} scale={1.05} leafCount={10} seed={37} showPot={false} />
      <BananaPlant position={[-1.4, 0.02, -3.4]} scale={1.28} seed={61} />
      <TropicalPlanter position={[-1.45, 0.02, 6.2]} scale={1.15} leafCount={10} seed={38} showPot={false} />
      <TropicalPlanter position={[-1.45, 0.02, 2.4]} scale={1.25} leafCount={11} seed={18} showPot={false} />
      <TropicalPlanter position={[-1.45, 0.02, -1.6]} scale={1.35} leafCount={12} seed={19} showPot={false} />
      <TropicalPlanter position={[-1.45, 0.02, -5.2]} scale={1.3} leafCount={12} seed={39} showPot={false} />

      {/* Deep Right Side Garden Plants, Banana Palms & Boundary Shrubs (rightside_view.png) */}
      <TropicalPlanter position={[11.72, 0.02, 7.55]} scale={1.25} leafCount={12} seed={6} showPot={false} />
      <TropicalPlanter position={[11.72, 0.02, 6.15]} scale={1.1} leafCount={10} seed={20} showPot={false} />
      <TropicalPlanter position={[11.72, 0.02, 4.95]} scale={1.0} leafCount={10} seed={40} showPot={false} />
      <TropicalPlanter position={[11.72, 0.02, 1.85]} scale={1.08} leafCount={11} seed={41} showPot={false} />
      <TropicalPlanter position={[11.72, 0.02, -0.35]} scale={1.12} leafCount={11} seed={42} showPot={false} />
      <TropicalPlanter position={[11.72, 0.02, -2.85]} scale={1.15} leafCount={11} seed={43} showPot={false} />
      <BananaPlant position={[13.35, 0.02, -3.6]} scale={1.25} seed={62} />
      <TropicalPlanter position={[12.55, 0.02, 7.8]} scale={1.15} leafCount={11} seed={21} showPot={false} />
      <TropicalPlanter position={[13.45, 0.02, 5.2]} scale={1.28} leafCount={11} seed={7} showPot={false} />
      <TropicalPlanter position={[13.45, 0.02, 1.4]} scale={1.3} leafCount={11} seed={8} showPot={false} />
      <TropicalPlanter position={[13.45, 0.02, -2.4]} scale={1.35} leafCount={12} seed={44} showPot={false} />
      <TropicalPlanter position={[13.45, 0.02, -5.6]} scale={1.4} leafCount={12} seed={45} showPot={false} />

      {/* Rear Backyard Banana & Tropical Clusters (backside_view.png) */}
      <BananaPlant position={[10.4, 0.02, -6.2]} scale={1.32} seed={63} />
      <BananaPlant position={[-0.75, 0.02, -6.8]} scale={1.12} seed={64} />
      <TropicalPlanter position={[5.6, 0.02, -5.95]} scale={1.25} leafCount={12} seed={9} showPot={false} />
      <TropicalPlanter position={[9.4, 0.02, -5.95]} scale={1.35} leafCount={12} seed={10} showPot={false} />
      <TropicalPlanter position={[0.35, 0.02, -7.45]} scale={1.15} leafCount={10} seed={25} showPot={false} />
      <TropicalPlanter position={[-1.25, 0.02, -8.8]} scale={1.4} leafCount={12} seed={26} showPot={false} />
      <TropicalPlanter position={[12.95, 0.02, -8.5]} scale={1.4} leafCount={12} seed={27} showPot={false} />

      {/* Hanging Green Ivy / Vines Draping Over Side & Backyard Boundary Walls */}
      <TropicalPlanter position={[-1.8, 1.35, -3.5]} scale={0.78} leafCount={10} seed={31} showPot={false} />
      <TropicalPlanter position={[-1.8, 1.35, -7.4]} scale={0.85} leafCount={11} seed={32} showPot={false} />
      <TropicalPlanter position={[13.85, 1.35, -3.8]} scale={0.82} leafCount={10} seed={33} showPot={false} />
      <TropicalPlanter position={[13.85, 1.35, -7.6]} scale={0.88} leafCount={11} seed={34} showPot={false} />
    </group>
  );
};

/* ============================================================================
 * 7. SURROUNDING NEIGHBORHOOD PALMS & CANOPY BACKDROP
 * ========================================================================== */
export const NeighborhoodCanopy: React.FC = () => {
  const palms: Array<{
    pos: [number, number, number];
    h: number;
    lx: number;
    lz: number;
    seed: number;
    fs?: number;
  }> = [
    { pos: [-1.45, 0, 9.8], h: 6.4, lx: 0.65, lz: 0.25, seed: 11, fs: 1.05 },
    { pos: [-2.8, 0, 5.4], h: 8.6, lx: 0.8, lz: -0.3, seed: 22, fs: 1.15 },
    { pos: [-2.6, 0, -2.5], h: 7.8, lx: 0.6, lz: 0.3, seed: 28, fs: 1.1 },
    { pos: [13.5, 0, 5.2], h: 7.4, lx: -0.6, lz: 0.3, seed: 33, fs: 1.1 },
    { pos: [13.6, 0, -2.4], h: 8.0, lx: -0.5, lz: 0.3, seed: 38, fs: 1.1 },
    { pos: [12.6, 0, -8.2], h: 8.4, lx: -0.5, lz: 0.4, seed: 44, fs: 1.15 },
    { pos: [9.5, 0, -9.0], h: 9.0, lx: 0.4, lz: 0.3, seed: 55, fs: 1.15 },
    { pos: [4.2, 0, -9.6], h: 7.8, lx: -0.4, lz: 0.5, seed: 66, fs: 1.05 },
    { pos: [-2.4, 0, -8.8], h: 7.4, lx: 0.5, lz: 0.4, seed: 77, fs: 1.05 },
  ];

  return (
    <group>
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

      <TropicalPlanter position={[6.5, 0.02, -6.5]} scale={2.4} leafCount={14} seed={81} showPot={false} />
      <TropicalPlanter position={[8.6, 0.02, -6.8]} scale={2.6} leafCount={14} seed={82} showPot={false} />
      <TropicalPlanter position={[10.8, 0.02, -6.4]} scale={2.3} leafCount={13} seed={83} showPot={false} />
    </group>
  );
};
