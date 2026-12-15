import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getPalmBarkTexture } from './materials';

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
  segments = 6
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = t * length;
    // Arch up slightly then droop naturally
    const y = Math.sin(t * Math.PI * 0.75) * (length * 0.14) - Math.pow(t, 2.1) * droop;
    // Tapered leaf silhouette
    const widthProfile = Math.sin(Math.pow(t, 0.72) * Math.PI) * maxWidth;

    // 3 vertices across width: left edge, center midrib, right edge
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

/**
 * Builds a complete arched pinnate palm frond (central rachis + 28 angled leaflets)
 * merged into one BufferGeometry for crisp performance.
 */
function createPalmFrondGeometry(length = 2.5): THREE.BufferGeometry {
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

  // Rachis curve helper
  const spineAt = (t: number): [number, number] => {
    const z = t * length;
    const y = Math.sin(t * Math.PI * 0.65) * 0.42 - Math.pow(t, 2.1) * 0.85;
    return [y, z];
  };

  // Central stem rib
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

  // Paired leaflets along the rachis
  const pairs = 15;
  for (let p = 1; p <= pairs; p++) {
    const t = 0.12 + (p / pairs) * 0.86;
    const [sy, sz] = spineAt(t);
    const leafletLen = (0.35 + Math.sin(t * Math.PI) * 0.52) * (length / 2.5);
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

      // Two-segment tapered blade
      pushTri(
        0, sy, sz - halfW * 0.5,
        0, sy, sz + halfW * 0.5,
        midX, midY, midZ + halfW
      );
      pushTri(
        0, sy, sz - halfW * 0.5,
        midX, midY, midZ + halfW,
        midX, midY, midZ - halfW
      );
      pushTri(
        midX, midY, midZ - halfW,
        midX, midY, midZ + halfW,
        tipX, tipY, tipZ
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Shared geometries */
let sharedFrondGeo: THREE.BufferGeometry | null = null;
function getFrondGeometry() {
  if (!sharedFrondGeo) sharedFrondGeo = createPalmFrondGeometry(2.55);
  return sharedFrondGeo;
}

let sharedLeafGeo: THREE.BufferGeometry | null = null;
function getBroadLeafGeometry() {
  if (!sharedLeafGeo) sharedLeafGeo = createTropicalLeafGeometry(0.68, 0.19, 0.22, 0.035, 6);
  return sharedLeafGeo;
}

let sharedBractGeo: THREE.BufferGeometry | null = null;
function getBractGeometry() {
  if (!sharedBractGeo) sharedBractGeo = createTropicalLeafGeometry(0.11, 0.065, 0.03, 0.015, 3);
  return sharedBractGeo;
}

/* ============================================================================
 * 1. TROPICAL COCONUT / ARECA PALM TREE
 * ========================================================================== */
export const PalmTree: React.FC<{
  position: [number, number, number];
  height?: number;
  leanX?: number;
  leanZ?: number;
  seed?: number;
  frondScale?: number;
}> = ({ position, height = 6.8, leanX = 0.45, leanZ = 0.2, seed = 1, frondScale = 1 }) => {
  const barkTex = useMemo(() => getPalmBarkTexture(), []);
  const frondGeo = useMemo(() => getFrondGeometry(), []);

  const trunkGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.22, height * 0.35, leanZ * 0.2),
      new THREE.Vector3(leanX * 0.65, height * 0.72, leanZ * 0.65),
      new THREE.Vector3(leanX, height, leanZ),
    ]);
    const tube = new THREE.TubeGeometry(curve, 18, 0.15, 10, false);
    // Taper trunk radius upward
    const pos = tube.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const t = Math.min(1, Math.max(0, v.y / height));
      const cPt = curve.getPoint(t);
      const scale = 1.25 - t * 0.62;
      v.sub(cPt).multiplyScalar(scale).add(cPt);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    tube.computeVertexNormals();
    return tube;
  }, [height, leanX, leanZ]);

  const fronds = useMemo(() => {
    const count = 13;
    return Array.from({ length: count }).map((_, i) => {
      const ring = i < 5 ? 0 : i < 10 ? 1 : 2;
      const yaw = (i / count) * Math.PI * 2 + rand(seed + i * 7) * 0.45;
      const pitch = ring === 0 ? -0.42 : ring === 1 ? -0.05 : 0.34;
      const roll = (rand(seed + i * 19) - 0.5) * 0.3;
      const s = (0.85 + rand(seed + i * 31) * 0.3) * frondScale;
      const color = ring === 2 ? '#4d7e39' : ring === 1 ? '#3c6b2f' : '#2f5926';
      return { yaw, pitch, roll, s, color };
    });
  }, [seed, frondScale]);

  return (
    <group position={position}>
      {/* Curved Ringed Trunk */}
      <mesh geometry={trunkGeo} castShadow receiveShadow>
        <meshStandardMaterial map={barkTex} roughness={0.92} />
      </mesh>
      {/* Green Crownshaft & Coconut Cluster */}
      <mesh position={[leanX, height - 0.18, leanZ]} castShadow>
        <cylinderGeometry args={[0.11, 0.13, 0.55, 10]} />
        <meshStandardMaterial color="#4b6c36" roughness={0.8} />
      </mesh>
      {/* Arched Pinnate Fronds */}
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
            <meshStandardMaterial
              color={f.color}
              roughness={0.62}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
};

/* ============================================================================
 * 2. CASCADING MAGENTA BOUGAINVILLEA (Instanced Leaves + Flower Bracts)
 * ========================================================================== */
export const BougainvilleaCascade: React.FC<{
  position: [number, number, number];
}> = ({ position }) => {
  const leafGeo = useMemo(() => getBractGeometry(), []);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const bractsRef = useRef<THREE.InstancedMesh>(null);

  const leafCount = 340;
  const bractCount = 560;

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (leavesRef.current) {
      const leafPalette = ['#265128', '#316330', '#3d7438', '#204522'];
      for (let i = 0; i < leafCount; i++) {
        const u = rand(i * 3 + 1);
        const arc = (u - 0.5) * 3.1;
        const x = arc + (rand(i * 5 + 2) - 0.5) * 0.45;
        const y = Math.cos(arc * 0.7) * 0.35 + (rand(i * 7 + 3) - 0.5) * 0.55 - (rand(i * 11) > 0.65 ? 0.32 : 0);
        const z = (rand(i * 13 + 4) - 0.35) * 0.72;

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
        // Cluster around 7 natural floral sprays cascading over the wall
        const cluster = i % 7;
        const cx = -1.25 + cluster * 0.42 + (rand(cluster * 31) - 0.5) * 0.2;
        const cy = 0.15 + Math.sin(cluster * 0.9) * 0.25 - (i % 3 === 0 ? 0.28 : 0);
        const cz = 0.08 + (cluster % 2) * 0.14;

        const r = rand(i * 37 + 5) * 0.45;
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
        const sc = 0.75 + rand(i * 61) * 0.8;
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
      <instancedMesh ref={leavesRef} args={[leafGeo, undefined, leafCount]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.62} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={bractsRef} args={[leafGeo, undefined, bractCount]} castShadow>
        <meshStandardMaterial roughness={0.72} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
};

/* ============================================================================
 * 3. BROAD-LEAF TROPICAL PLANTER (Terracotta Pot + Arched Botanical Leaves)
 * ========================================================================== */
export const TropicalPlanter: React.FC<{
  position: [number, number, number];
  scale?: number;
  leafCount?: number;
  seed?: number;
  showPot?: boolean;
}> = ({ position, scale = 1, leafCount = 11, seed = 10, showPot = true }) => {
  const leafGeo = useMemo(() => getBroadLeafGeometry(), []);

  const leaves = useMemo(() => {
    return Array.from({ length: leafCount }).map((_, i) => {
      const yaw = (i / leafCount) * Math.PI * 2 + rand(seed + i * 11) * 0.45;
      const pitch = -0.78 + rand(seed + i * 17) * 0.48;
      const s = 0.65 + rand(seed + i * 23) * 0.55;
      const color = i % 3 === 0 ? '#3f7634' : i % 3 === 1 ? '#2f6129' : '#4d873d';
      return { yaw, pitch, s, color };
    });
  }, [leafCount, seed]);

  return (
    <group position={position} scale={[scale, scale, scale]}>
      {showPot && (
        <>
          {/* Ribbed Terracotta Pot */}
          <mesh position={[0, 0.21, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.19, 0.14, 0.42, 20]} />
            <meshStandardMaterial color="#b35e3f" roughness={0.78} />
          </mesh>
          {/* Top Rim Collar */}
          <mesh position={[0, 0.4, 0]} castShadow>
            <cylinderGeometry args={[0.205, 0.20, 0.045, 20]} />
            <meshStandardMaterial color="#a85537" roughness={0.75} />
          </mesh>
          {/* Dark Soil */}
          <mesh position={[0, 0.395, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.18, 16]} />
            <meshStandardMaterial color="#2e231b" roughness={0.96} />
          </mesh>
        </>
      )}

      {/* Fan of Arched Glossy Tropical Leaves */}
      <group position={[0, showPot ? 0.39 : 0.02, 0]}>
        {leaves.map((l, idx) => (
          <group key={idx} rotation={[0, l.yaw, 0]}>
            {/* Leaf Petiole Stem */}
            <mesh position={[0, 0.14, 0.04]} rotation={[0.28, 0, 0]} castShadow>
              <cylinderGeometry args={[0.008, 0.012, 0.3, 6]} />
              <meshStandardMaterial color="#3c6b2d" roughness={0.7} />
            </mesh>
            {/* Leaf Blade */}
            <mesh
              geometry={leafGeo}
              position={[0, 0.27, 0.07]}
              rotation={[l.pitch + 0.55, 0, 0]}
              scale={[l.s, l.s, l.s]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial
                color={l.color}
                roughness={0.42}
                metalness={0.04}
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
 * 4. TROPICAL GARDEN CLUSTERS (Front Bed, Side Borders & Backyard)
 * ========================================================================== */
export const TropicalGardenBed: React.FC = () => {
  return (
    <group>
      {/* Front Garden Broad-Leaf Clumps */}
      <TropicalPlanter position={[1.25, 0.02, 9.35]} scale={1.08} leafCount={12} seed={1} showPot={false} />
      <TropicalPlanter position={[2.25, 0.02, 9.45]} scale={1.02} leafCount={11} seed={2} showPot={false} />
      <TropicalPlanter position={[3.15, 0.02, 9.32]} scale={1.1} leafCount={12} seed={3} showPot={false} />
      <TropicalPlanter position={[0.92, 0.02, 9.55]} scale={0.85} leafCount={9} seed={4} showPot={false} />

      {/* Left Side Garden Shrubs along House Wall & Left Boundary (leftside_view.png) */}
      <TropicalPlanter position={[0.25, 0.02, 7.65]} scale={0.95} leafCount={10} seed={15} showPot={false} />
      <TropicalPlanter position={[0.25, 0.02, 6.45]} scale={0.9} leafCount={9} seed={16} showPot={false} />
      <TropicalPlanter position={[0.25, 0.02, 3.65]} scale={1.05} leafCount={10} seed={17} showPot={false} />
      <TropicalPlanter position={[-1.35, 0.02, 1.8]} scale={1.2} leafCount={11} seed={18} showPot={false} />
      <TropicalPlanter position={[-1.25, 0.02, -1.6]} scale={1.35} leafCount={12} seed={19} showPot={false} />

      {/* Right Side Garden Plants along House & Right Boundary (rightside_view.png) */}
      <TropicalPlanter position={[11.68, 0.02, 6.9]} scale={1.25} leafCount={12} seed={6} showPot={false} />
      <TropicalPlanter position={[11.68, 0.02, 6.1]} scale={1.05} leafCount={10} seed={20} showPot={false} />
      <TropicalPlanter position={[12.55, 0.02, 7.8]} scale={1.15} leafCount={11} seed={21} showPot={false} />
      <TropicalPlanter position={[13.35, 0.02, 4.8]} scale={1.25} leafCount={11} seed={7} showPot={false} />
      <TropicalPlanter position={[13.35, 0.02, 1.9]} scale={1.3} leafCount={11} seed={8} showPot={false} />

      {/* Rear Backyard Banana & Tropical Clusters (backside_view.png) */}
      <TropicalPlanter position={[5.6, 0.02, 0.35]} scale={1.25} leafCount={12} seed={9} showPot={false} />
      <TropicalPlanter position={[9.8, 0.02, 0.25]} scale={1.35} leafCount={12} seed={10} showPot={false} />
      <TropicalPlanter position={[10.8, 0.02, -0.45]} scale={1.45} leafCount={13} seed={24} showPot={false} />
      <TropicalPlanter position={[0.35, 0.02, -1.25]} scale={1.15} leafCount={10} seed={25} showPot={false} />
      <TropicalPlanter position={[-1.1, 0.02, -3.3]} scale={1.4} leafCount={12} seed={26} showPot={false} />
      <TropicalPlanter position={[12.8, 0.02, -2.8]} scale={1.4} leafCount={12} seed={27} showPot={false} />

      {/* Hanging Green Ivy / Vines Draping Over Backyard Boundary Walls */}
      <TropicalPlanter position={[-1.65, 1.35, -0.4]} scale={0.78} leafCount={10} seed={31} showPot={false} />
      <TropicalPlanter position={[-1.65, 1.35, -2.1]} scale={0.85} leafCount={11} seed={32} showPot={false} />
      <TropicalPlanter position={[13.75, 1.35, -0.6]} scale={0.82} leafCount={10} seed={33} showPot={false} />
      <TropicalPlanter position={[13.75, 1.35, -2.4]} scale={0.88} leafCount={11} seed={34} showPot={false} />
    </group>
  );
};

/* ============================================================================
 * 5. SURROUNDING NEIGHBORHOOD PALMS & CANOPY BACKDROP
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
    // Left foreground & midground framing palms (matching exterior.png!)
    { pos: [-1.45, 0, 9.8], h: 6.4, lx: 0.65, lz: 0.25, seed: 11, fs: 1.05 },
    { pos: [-2.6, 0, 6.2], h: 8.6, lx: 0.8, lz: -0.3, seed: 22, fs: 1.15 },
    // Right & rear tropical skyline palms (peeking above flat concrete roof!)
    { pos: [13.3, 0, 5.8], h: 7.4, lx: -0.6, lz: 0.3, seed: 33, fs: 1.1 },
    { pos: [12.4, 0, -1.6], h: 8.2, lx: -0.5, lz: 0.4, seed: 44, fs: 1.15 },
    { pos: [9.5, 0, -2.5], h: 8.8, lx: 0.4, lz: 0.3, seed: 55, fs: 1.15 },
    { pos: [4.2, 0, -3.2], h: 7.6, lx: -0.4, lz: 0.5, seed: 66, fs: 1.05 },
    { pos: [-2.4, 0, -2.2], h: 7.2, lx: 0.5, lz: 0.4, seed: 77, fs: 1.05 },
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

      {/* Lush Rooftop & Rear Shrubbery Peeking Behind Flat Roof */}
      <TropicalPlanter position={[6.5, 6.38, 2.2]} scale={1.45} leafCount={13} seed={81} showPot={false} />
      <TropicalPlanter position={[8.2, 6.38, 1.8]} scale={1.65} leafCount={14} seed={82} showPot={false} />
      <TropicalPlanter position={[10.0, 6.38, 2.4]} scale={1.35} leafCount={12} seed={83} showPot={false} />
    </group>
  );
};
