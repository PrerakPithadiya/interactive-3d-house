import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ============================================================================
 * SHARED VEHICLE MATERIALS & CACHED WHEEL GEOMETRIES
 * ========================================================================== */
function createLicensePlateTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#edf1f7';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 26, 64);
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 140, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface VehicleMaterials {
  tireRubber: THREE.MeshStandardMaterial;
  treadRubber: THREE.MeshStandardMaterial;
  sidewallRubber: THREE.MeshStandardMaterial;
  brakeRotor: THREE.MeshStandardMaterial;
  brakeCaliper: THREE.MeshStandardMaterial;
  rimBarrel: THREE.MeshStandardMaterial;
  alloySpoke: THREE.MeshStandardMaterial;
  hubCap: THREE.MeshStandardMaterial;
  chassisDark: THREE.MeshStandardMaterial;
  bodyTub: THREE.MeshPhysicalMaterial;
  bodyHood: THREE.MeshPhysicalMaterial;
  bodyCabin: THREE.MeshPhysicalMaterial;
  trimMatte: THREE.MeshStandardMaterial;
  grilleFascia: THREE.MeshStandardMaterial;
  grilleSlat: THREE.MeshStandardMaterial;
  chromeBezel: THREE.MeshStandardMaterial;
  steelBumper: THREE.MeshStandardMaterial;
  skidPlate: THREE.MeshStandardMaterial;
  towHook: THREE.MeshStandardMaterial;
  fenderMatte: THREE.MeshStandardMaterial;
  windshieldGlass: THREE.MeshPhysicalMaterial;
  sideGlassFront: THREE.MeshPhysicalMaterial;
  sideGlassRear: THREE.MeshPhysicalMaterial;
  roofMatte: THREE.MeshStandardMaterial;
  motoTire: THREE.MeshStandardMaterial;
  motoRim: THREE.MeshStandardMaterial;
  motoSpoke: THREE.MeshStandardMaterial;
  motoHub: THREE.MeshStandardMaterial;
  motoFrame: THREE.MeshStandardMaterial;
  motoEngine: THREE.MeshStandardMaterial;
  motoCylinder: THREE.MeshStandardMaterial;
  motoSkid: THREE.MeshStandardMaterial;
  motoExhaust: THREE.MeshStandardMaterial;
  motoTankRed: THREE.MeshPhysicalMaterial;
  motoTankPad: THREE.MeshStandardMaterial;
  motoSeat: THREE.MeshStandardMaterial;
  motoFork: THREE.MeshStandardMaterial;
  motoFender: THREE.MeshStandardMaterial;
  motoHeadlightShell: THREE.MeshStandardMaterial;
  motoHeadlightLens: THREE.MeshStandardMaterial;
  motoWindscreen: THREE.MeshPhysicalMaterial;
  motoHandlebar: THREE.MeshStandardMaterial;
}

let sharedVehicleMats: VehicleMaterials | null = null;
function getVehicleMaterials(): VehicleMaterials {
  if (sharedVehicleMats) return sharedVehicleMats;

  sharedVehicleMats = {
    tireRubber: new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.86 }),
    treadRubber: new THREE.MeshStandardMaterial({ color: '#1c1d21', roughness: 0.9 }),
    sidewallRubber: new THREE.MeshStandardMaterial({ color: '#1d1f23', roughness: 0.84 }),
    brakeRotor: new THREE.MeshStandardMaterial({ color: '#8f96a3', metalness: 0.85, roughness: 0.32 }),
    brakeCaliper: new THREE.MeshStandardMaterial({ color: '#b91c1c', metalness: 0.4, roughness: 0.35 }),
    rimBarrel: new THREE.MeshStandardMaterial({ color: '#2a2e35', metalness: 0.82, roughness: 0.24 }),
    alloySpoke: new THREE.MeshStandardMaterial({ color: '#676f7d', metalness: 0.88, roughness: 0.2 }),
    hubCap: new THREE.MeshStandardMaterial({ color: '#151619', metalness: 0.75, roughness: 0.28 }),
    chassisDark: new THREE.MeshStandardMaterial({ color: '#111215', roughness: 0.86 }),
    bodyTub: new THREE.MeshPhysicalMaterial({
      color: '#1d2127',
      metalness: 0.65,
      roughness: 0.18,
      envMapIntensity: 1.6,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
    }),
    bodyHood: new THREE.MeshPhysicalMaterial({
      color: '#21252c',
      metalness: 0.65,
      roughness: 0.16,
      envMapIntensity: 1.65,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    }),
    bodyCabin: new THREE.MeshPhysicalMaterial({
      color: '#1a1d23',
      roughness: 0.32,
      metalness: 0.25,
      envMapIntensity: 1.4,
      clearcoat: 0.45,
    }),
    trimMatte: new THREE.MeshStandardMaterial({ color: '#131518', roughness: 0.6 }),
    grilleFascia: new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.5, metalness: 0.3 }),
    grilleSlat: new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 0.38, metalness: 0.45 }),
    chromeBezel: new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 0.88, roughness: 0.18 }),
    steelBumper: new THREE.MeshStandardMaterial({ color: '#18191d', roughness: 0.62, metalness: 0.32 }),
    skidPlate: new THREE.MeshStandardMaterial({ color: '#8d939e', metalness: 0.75, roughness: 0.32 }),
    towHook: new THREE.MeshStandardMaterial({ color: '#b91c1c', metalness: 0.4, roughness: 0.4 }),
    fenderMatte: new THREE.MeshStandardMaterial({ color: '#191b1f', roughness: 0.7 }),
    windshieldGlass: new THREE.MeshPhysicalMaterial({
      color: '#1c2a36',
      roughness: 0.025,
      metalness: 0.18,
      ior: 1.52,
      reflectivity: 0.97,
      envMapIntensity: 1.9,
      clearcoat: 1,
    }),
    sideGlassFront: new THREE.MeshPhysicalMaterial({
      color: '#18222a',
      roughness: 0.04,
      metalness: 0.15,
      clearcoat: 1,
      envMapIntensity: 1.6,
    }),
    sideGlassRear: new THREE.MeshPhysicalMaterial({
      color: '#141c24',
      roughness: 0.04,
      metalness: 0.15,
      clearcoat: 1,
      envMapIntensity: 1.6,
    }),
    roofMatte: new THREE.MeshStandardMaterial({ color: '#21242a', roughness: 0.42 }),
    motoTire: new THREE.MeshStandardMaterial({ color: '#17181c', roughness: 0.88 }),
    motoRim: new THREE.MeshStandardMaterial({ color: '#27292e', metalness: 0.75, roughness: 0.28 }),
    motoSpoke: new THREE.MeshStandardMaterial({ color: '#a1a1aa', metalness: 0.85, roughness: 0.25 }),
    motoHub: new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 0.85, roughness: 0.28 }),
    motoFrame: new THREE.MeshStandardMaterial({ color: '#212328', metalness: 0.5, roughness: 0.45 }),
    motoEngine: new THREE.MeshStandardMaterial({ color: '#27292e', metalness: 0.65, roughness: 0.38 }),
    motoCylinder: new THREE.MeshStandardMaterial({ color: '#32353c', metalness: 0.68, roughness: 0.4 }),
    motoSkid: new THREE.MeshStandardMaterial({ color: '#a1a1aa', metalness: 0.82, roughness: 0.28 }),
    motoExhaust: new THREE.MeshStandardMaterial({ color: '#a8aeb8', metalness: 0.88, roughness: 0.22 }),
    motoTankRed: new THREE.MeshPhysicalMaterial({
      color: '#a61d24',
      metalness: 0.55,
      roughness: 0.16,
      envMapIntensity: 1.65,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
    }),
    motoTankPad: new THREE.MeshStandardMaterial({ color: '#1a1c20', roughness: 0.55, metalness: 0.4 }),
    motoSeat: new THREE.MeshStandardMaterial({ color: '#1c1d21', roughness: 0.82 }),
    motoFork: new THREE.MeshStandardMaterial({ color: '#27292e', metalness: 0.68, roughness: 0.32 }),
    motoFender: new THREE.MeshStandardMaterial({ color: '#1c1e22', roughness: 0.55 }),
    motoHeadlightShell: new THREE.MeshStandardMaterial({ color: '#18191c', roughness: 0.4 }),
    motoHeadlightLens: new THREE.MeshStandardMaterial({ color: '#e5eef5', roughness: 0.08, metalness: 0.25 }),
    motoWindscreen: new THREE.MeshPhysicalMaterial({
      color: '#dce8f0',
      transparent: true,
      opacity: 0.38,
      roughness: 0.05,
      clearcoat: 1,
    }),
    motoHandlebar: new THREE.MeshStandardMaterial({ color: '#1f2126', metalness: 0.6, roughness: 0.35 }),
  };

  return sharedVehicleMats;
}

interface AlloyWheelGeoSet {
  tire: THREE.BufferGeometry;
  treadLugs: THREE.BufferGeometry;
  sidewall: THREE.BufferGeometry;
  rotor: THREE.BufferGeometry;
  caliper: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  spokesPos: THREE.BufferGeometry;
  spokesNeg: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
}

const alloyWheelGeoCache = new Map<string, AlloyWheelGeoSet>();

function getAlloyWheelGeometries(radius: number, width: number): AlloyWheelGeoSet {
  const key = `${radius.toFixed(3)}:${width.toFixed(3)}`;
  const cached = alloyWheelGeoCache.get(key);
  if (cached) return cached;

  const tire = new THREE.CylinderGeometry(radius - 0.007, radius - 0.007, width, 28);
  tire.rotateZ(Math.PI / 2);

  // Merge all 18 circumferential tread lugs into a single BufferGeometry (outer radius = radius)
  const lugTemplate = new THREE.BoxGeometry(width * 0.92, 0.014, 0.042);
  const lugParts: THREE.BufferGeometry[] = [];
  const lugMat = new THREE.Matrix4();
  const lugPos = new THREE.Vector3();
  const lugQuat = new THREE.Quaternion();
  const lugEuler = new THREE.Euler();
  const oneScale = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < 18; i++) {
    const ang = (i * Math.PI * 2) / 18;
    const part = lugTemplate.clone();
    lugPos.set(0, Math.cos(ang) * (radius - 0.007), Math.sin(ang) * (radius - 0.007));
    lugQuat.setFromEuler(lugEuler.set(ang, 0, 0));
    lugMat.compose(lugPos, lugQuat, oneScale);
    part.applyMatrix4(lugMat);
    lugParts.push(part);
  }
  lugTemplate.dispose();
  const treadLugs = mergeGeometries(lugParts, false);
  lugParts.forEach((p) => p.dispose());

  const sidewall = new THREE.TorusGeometry(radius * 0.78, 0.045, 10, 28);
  sidewall.rotateY(Math.PI / 2);

  const rotor = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.028, 22);
  rotor.rotateZ(Math.PI / 2);

  const caliper = new THREE.BoxGeometry(0.048, 0.09, 0.065);

  const rim = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.014, 24);
  rim.rotateZ(Math.PI / 2);

  const buildSpokes = (side: 1 | -1): THREE.BufferGeometry => {
    const spokeTemplate = new THREE.BoxGeometry(0.022, radius * 0.54, 0.052);
    const parts: THREE.BufferGeometry[] = [];
    for (let sp = 0; sp < 5; sp++) {
      const ang = (sp * Math.PI * 2) / 5;
      const part = spokeTemplate.clone();
      lugPos.set(
        side * (width * 0.5 + 0.004),
        Math.cos(ang) * radius * 0.28,
        Math.sin(ang) * radius * 0.28
      );
      lugQuat.setFromEuler(lugEuler.set(ang, 0, 0));
      lugMat.compose(lugPos, lugQuat, oneScale);
      part.applyMatrix4(lugMat);
      parts.push(part);
    }
    spokeTemplate.dispose();
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return merged;
  };

  const hub = new THREE.CylinderGeometry(0.068, 0.068, 0.028, 16);
  hub.rotateZ(Math.PI / 2);

  const set: AlloyWheelGeoSet = {
    tire,
    treadLugs,
    sidewall,
    rotor,
    caliper,
    rim,
    spokesPos: buildSpokes(1),
    spokesNeg: buildSpokes(-1),
    hub,
  };
  alloyWheelGeoCache.set(key, set);
  return set;
}

interface SpokedWheelGeoSet {
  tire: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  spokes: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
}

const spokedWheelGeoCache = new Map<string, SpokedWheelGeoSet>();

function getSpokedWheelGeometries(radius: number, tireWidth: number): SpokedWheelGeoSet {
  const key = `${radius.toFixed(3)}:${tireWidth.toFixed(3)}`;
  const cached = spokedWheelGeoCache.get(key);
  if (cached) return cached;

  // Major radius + tube radius == exact `radius` so tires rest cleanly without dipping underground
  const tubeR = tireWidth * 0.46;
  const tire = new THREE.TorusGeometry(radius - tubeR, tubeR, 14, 30);
  tire.rotateY(Math.PI / 2);

  const rim = new THREE.TorusGeometry(radius - tireWidth * 0.88, 0.018, 8, 28);
  rim.rotateY(Math.PI / 2);

  // Merge all 16 wire spokes into a single BufferGeometry
  const spokeLen = (radius - tireWidth * 0.88) * 2;
  const spokeTemplate = new THREE.CylinderGeometry(0.004, 0.004, spokeLen, 4);
  const parts: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  for (let i = 0; i < 16; i++) {
    const part = spokeTemplate.clone();
    mat4.makeRotationX((i * Math.PI) / 16);
    part.applyMatrix4(mat4);
    parts.push(part);
  }
  spokeTemplate.dispose();
  const spokes = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());

  const hub = new THREE.CylinderGeometry(0.11, 0.11, 0.048, 16);
  hub.rotateZ(Math.PI / 2);

  const set: SpokedWheelGeoSet = { tire, rim, spokes, hub };
  spokedWheelGeoCache.set(key, set);
  return set;
}

/* ============================================================================
 * 1. DETAILED OFF-ROAD 4x4 SUV (Compact 3.47m SWB, Seated Flush at y = 0.01)
 * ========================================================================== */
const AlloyWheel: React.FC<{
  position: [number, number, number];
  radius?: number;
  width?: number;
  side?: 1 | -1;
}> = ({ position, radius = 0.35, width = 0.25, side = 1 }) => {
  const mats = useMemo(() => getVehicleMaterials(), []);
  const geos = useMemo(() => getAlloyWheelGeometries(radius, width), [radius, width]);

  return (
    <group position={position}>
      <mesh geometry={geos.tire} material={mats.tireRubber} castShadow receiveShadow />
      <mesh geometry={geos.treadLugs} material={mats.treadRubber} />
      <mesh position={[side * (width * 0.42), 0, 0]} geometry={geos.sidewall} material={mats.sidewallRubber} />
      <mesh position={[side * (width * 0.14), 0, 0]} geometry={geos.rotor} material={mats.brakeRotor} />
      <mesh position={[side * (width * 0.18), 0.07, 0.09]} geometry={geos.caliper} material={mats.brakeCaliper} />
      <mesh geometry={geos.rim} material={mats.rimBarrel} />
      <mesh geometry={side === 1 ? geos.spokesPos : geos.spokesNeg} material={mats.alloySpoke} />
      <mesh position={[side * (width * 0.51), 0, 0]} geometry={geos.hub} material={mats.hubCap} />
    </group>
  );
};

export const OffroadSUV: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  isEvening?: boolean;
}> = ({ position, rotationY = 0, isEvening = false }) => {
  const w = 1.8;
  const mats = useMemo(() => getVehicleMaterials(), []);
  const plateTex = useMemo(() => createLicensePlateTexture('KL 03 T 7913'), []);

  // Compact SWB dimensions: z_local spans [-1.80 (spare tire), +1.67 (tow hooks)] = 3.47m
  // Fitting cleanly inside the 3.715m carport clearance (z = 6.71..10.425) at position z = 8.62
  const { tubGeo, hoodGeo, fenderGeo, cabinGeo } = useMemo(() => {
    const tubShape = new THREE.Shape();
    tubShape.moveTo(-1.48, 0.44);
    tubShape.lineTo(1.44, 0.44);
    tubShape.lineTo(1.46, 0.96);
    tubShape.lineTo(0.42, 0.99);
    tubShape.lineTo(0.39, 1.02);
    tubShape.lineTo(-1.48, 1.02);
    tubShape.closePath();
    const tub = new THREE.ExtrudeGeometry(tubShape, {
      depth: w - 0.34,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 3,
    });
    tub.center();

    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(0, 0);
    hoodShape.lineTo(1.02, 0);
    hoodShape.lineTo(0.98, 0.075);
    hoodShape.lineTo(0.02, 0.11);
    hoodShape.closePath();
    const hood = new THREE.ExtrudeGeometry(hoodShape, {
      depth: w - 0.56,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.032,
      bevelSegments: 3,
    });
    hood.center();

    const fShape = new THREE.Shape();
    fShape.moveTo(-0.44, 0);
    fShape.lineTo(-0.32, 0.18);
    fShape.lineTo(0.32, 0.18);
    fShape.lineTo(0.44, 0);
    fShape.lineTo(0.32, 0);
    fShape.lineTo(0.22, 0.11);
    fShape.lineTo(-0.22, 0.11);
    fShape.lineTo(-0.32, 0);
    fShape.closePath();
    const fender = new THREE.ExtrudeGeometry(fShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    fender.center();

    const cabShape = new THREE.Shape();
    cabShape.moveTo(-0.9, 0);
    cabShape.lineTo(0.8, 0);
    cabShape.lineTo(0.66, 0.68);
    cabShape.lineTo(-0.86, 0.68);
    cabShape.closePath();
    const cabin = new THREE.ExtrudeGeometry(cabShape, {
      depth: w - 0.38,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    cabin.center();

    return { tubGeo: tub, hoodGeo: hood, fenderGeo: fender, cabinGeo: cabin };
  }, [w]);

  useEffect(() => {
    return () => {
      plateTex.dispose();
    };
  }, [plateTex]);

  useEffect(() => {
    return () => {
      tubGeo.dispose();
      hoodGeo.dispose();
      fenderGeo.dispose();
      cabinGeo.dispose();
    };
  }, [tubGeo, hoodGeo, fenderGeo, cabinGeo]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Offset +0.01 in Y so wheel tread bottoms rest flush on the y = 0.01 driveway pavers */}
      <group position={[0, 0.01, 0]}>
        {/* Chassis Underbody */}
        <mesh position={[0, 0.34, -0.04]} material={mats.chassisDark} castShadow>
          <boxGeometry args={[w - 0.38, 0.16, 2.86]} />
        </mesh>

        {/* Beveled Gloss Metallic Graphite-Black Lower Body Tub */}
        <mesh
          geometry={tubGeo}
          material={mats.bodyTub}
          position={[0, 0.72, -0.04]}
          rotation={[0, -Math.PI / 2, 0]}
          castShadow
          receiveShadow
        />

        {/* Sculpted Beveled Hood */}
        <mesh
          geometry={hoodGeo}
          material={mats.bodyHood}
          position={[0, 1.05, 0.9]}
          rotation={[0, -Math.PI / 2, 0]}
          castShadow
          receiveShadow
        />
        {/* Hood Cowl Vent & Side Latches */}
        <mesh position={[0, 1.11, 0.48]} material={mats.trimMatte}>
          <boxGeometry args={[0.72, 0.022, 0.16]} />
        </mesh>
        {[-0.64, 0.64].map((lx, i) => (
          <mesh key={`latch-${i}`} position={[lx, 0.99, 1.3]} material={mats.chassisDark}>
            <boxGeometry args={[0.04, 0.08, 0.05]} />
          </mesh>
        ))}

        {/* Front Grille Fascia + Inner Slats */}
        <mesh position={[0, 0.82, 1.46]} material={mats.grilleFascia} castShadow>
          <boxGeometry args={[w - 0.36, 0.44, 0.1]} />
        </mesh>
        {[-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36].map((gx, i) => (
          <mesh key={i} position={[gx, 0.83, 1.515]} material={mats.grilleSlat}>
            <boxGeometry args={[0.062, 0.29, 0.028]} />
          </mesh>
        ))}

        {/* Circular LED Halo Headlights */}
        {[-0.62, 0.62].map((hx, idx) => (
          <group key={idx} position={[hx, 0.84, 1.505]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chromeBezel}>
              <cylinderGeometry args={[0.11, 0.11, 0.04, 22]} />
            </mesh>
            <mesh position={[0, 0, 0.022]}>
              <torusGeometry args={[0.086, 0.013, 10, 24]} />
              <meshStandardMaterial
                color="#fff9e6"
                emissive="#fff3cc"
                emissiveIntensity={isEvening ? 2.2 : 0.65}
              />
            </mesh>
            <mesh position={[0, 0, 0.018]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.058, 0.058, 0.02, 16]} />
              <meshStandardMaterial
                color="#dce8f2"
                emissive="#ffeac2"
                emissiveIntensity={isEvening ? 1.2 : 0.18}
                roughness={0.08}
                metalness={0.65}
              />
            </mesh>
          </group>
        ))}

        {/* Rugged Front Steel Bumper + Tow Hooks + Textured License Plate */}
        <mesh position={[0, 0.48, 1.54]} material={mats.steelBumper} castShadow receiveShadow>
          <boxGeometry args={[w - 0.14, 0.19, 0.18]} />
        </mesh>
        <mesh position={[0, 0.35, 1.52]} rotation={[0.35, 0, 0]} material={mats.skidPlate}>
          <boxGeometry args={[0.92, 0.18, 0.04]} />
        </mesh>
        <mesh position={[0, 0.48, 1.632]}>
          <planeGeometry args={[0.42, 0.1]} />
          <meshStandardMaterial map={plateTex} roughness={0.4} />
        </mesh>
        {[-0.45, 0.45].map((tx, i) => (
          <mesh key={`tow-${i}`} position={[tx, 0.45, 1.63]} rotation={[Math.PI / 2, 0, 0]} material={mats.towHook}>
            <torusGeometry args={[0.028, 0.008, 8, 14]} />
          </mesh>
        ))}
        {[-0.64, 0.64].map((fx, i) => (
          <mesh key={i} position={[fx, 0.49, 1.628]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.046, 0.046, 0.02, 16]} />
            <meshStandardMaterial
              color="#fff8dc"
              emissive={isEvening ? '#ffe3a3' : '#000000'}
              emissiveIntensity={isEvening ? 1.0 : 0}
            />
          </mesh>
        ))}

        {/* Sculpted Curved Wheel Arch Fenders + Side Steps */}
        {[
          [-w * 0.46, 0.72, 1.02],
          [w * 0.46, 0.72, 1.02],
          [-w * 0.46, 0.72, -1.0],
          [w * 0.46, 0.72, -1.0],
        ].map(([fx, fy, fz], idx) => (
          <mesh
            key={idx}
            geometry={fenderGeo}
            material={mats.fenderMatte}
            position={[fx, fy, fz]}
            rotation={[0, -Math.PI / 2, 0]}
            castShadow
          />
        ))}
        {[-w * 0.46, w * 0.46].map((sx, idx) => (
          <mesh key={idx} position={[sx, 0.36, -0.02]} material={mats.fenderMatte} castShadow>
            <boxGeometry args={[0.14, 0.055, 1.28]} />
          </mesh>
        ))}

        {/* Beveled Hardtop Cabin & Raked Windshield with Wipers */}
        <mesh
          geometry={cabinGeo}
          material={mats.bodyCabin}
          position={[0, 1.38, -0.36]}
          rotation={[0, -Math.PI / 2, 0]}
          castShadow
          receiveShadow
        />
        <mesh position={[0, 1.75, -0.39]} material={mats.roofMatte} castShadow>
          <boxGeometry args={[w - 0.36, 0.055, 1.64]} />
        </mesh>
        {/* Raked Windshield Frame, Reflective Glass & Dual Wiper Blades */}
        <group position={[0, 1.37, 0.47]} rotation={[-0.24, 0, 0]}>
          <mesh material={mats.fenderMatte} castShadow>
            <boxGeometry args={[w - 0.32, 0.66, 0.08]} />
          </mesh>
          <mesh position={[0, 0.01, 0.03]} material={mats.windshieldGlass}>
            <boxGeometry args={[w - 0.48, 0.52, 0.04]} />
          </mesh>
          {[-0.3, 0.25].map((wx, i) => (
            <mesh key={`wiper-${i}`} position={[wx, -0.2, 0.055]} rotation={[0, 0, -0.14]} material={mats.chassisDark}>
              <boxGeometry args={[0.42, 0.014, 0.014]} />
            </mesh>
          ))}
        </group>

        {/* Side Windows, Mirrors & Handles */}
        {[-1, 1].map((side) => (
          <React.Fragment key={side}>
            <mesh position={[side * (w / 2 - 0.145), 1.37, 0.04]} material={mats.sideGlassFront}>
              <boxGeometry args={[0.02, 0.46, 0.62]} />
            </mesh>
            <mesh position={[side * (w / 2 - 0.145), 1.37, -0.82]} material={mats.sideGlassRear}>
              <boxGeometry args={[0.02, 0.44, 0.74]} />
            </mesh>
            <mesh position={[side * (w / 2 - 0.02), 1.14, 0.44]} material={mats.fenderMatte} castShadow>
              <boxGeometry args={[0.16, 0.13, 0.09]} />
            </mesh>
            <mesh position={[side * (w / 2 - 0.1), 0.92, -0.15]} material={mats.chassisDark}>
              <boxGeometry args={[0.03, 0.04, 0.14]} />
            </mesh>
          </React.Fragment>
        ))}

        {/* Rear Bumper & Taillights */}
        <mesh position={[0, 0.48, -1.59]} material={mats.steelBumper} castShadow>
          <boxGeometry args={[w - 0.18, 0.18, 0.14]} />
        </mesh>
        {[-0.71, 0.71].map((tx, i) => (
          <mesh key={i} position={[tx, 0.82, -1.59]}>
            <boxGeometry args={[0.14, 0.24, 0.04]} />
            <meshStandardMaterial color="#991b1b" emissive="#dc2626" emissiveIntensity={isEvening ? 1.2 : 0.2} />
          </mesh>
        ))}

        {/* Tailgate-Mounted Spare Tire (rear face at z_local = -1.798) */}
        <group position={[0, 0.94, -1.68]} rotation={[0, Math.PI / 2, 0]}>
          <AlloyWheel position={[0, 0, 0]} radius={0.31} width={0.2} side={-1} />
        </group>

        {/* 4 Grounded Alloy Wheels */}
        <AlloyWheel position={[-w * 0.44, 0.35, 1.02]} side={-1} />
        <AlloyWheel position={[w * 0.44, 0.35, 1.02]} side={1} />
        <AlloyWheel position={[-w * 0.44, 0.35, -1.0]} side={-1} />
        <AlloyWheel position={[w * 0.44, 0.35, -1.0]} side={1} />
      </group>
    </group>
  );
};

/* ============================================================================
 * 2. RED & BLACK ADVENTURE MOTORCYCLE (Royal Enfield Himalayan-inspired)
 * ========================================================================== */
const SpokedWheel: React.FC<{
  position: [number, number, number];
  radius: number;
  tireWidth: number;
}> = ({ position, radius, tireWidth }) => {
  const mats = useMemo(() => getVehicleMaterials(), []);
  const geos = useMemo(() => getSpokedWheelGeometries(radius, tireWidth), [radius, tireWidth]);

  return (
    <group position={position}>
      <mesh geometry={geos.tire} material={mats.motoTire} castShadow />
      <mesh geometry={geos.rim} material={mats.motoRim} />
      <mesh geometry={geos.spokes} material={mats.motoSpoke} />
      <mesh geometry={geos.hub} material={mats.motoHub} />
    </group>
  );
};

export const AdventureMotorcycle: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const mats = useMemo(() => getVehicleMaterials(), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Offset y = -0.03 onto asphalt roadway and z = +0.36 clear of concrete curb (z = 10.95..11.09) */}
      <group position={[0, -0.03, 0.36]} scale={[1.02, 1.02, 1.02]}>
        <group rotation={[0, Math.PI / 2, 0]}>
          <SpokedWheel position={[0, 0.31, -0.72]} radius={0.31} tireWidth={0.12} />
          <SpokedWheel position={[0, 0.34, 0.76]} radius={0.34} tireWidth={0.1} />

          <mesh position={[0, 0.38, -0.38]} rotation={[0.14, 0, 0]} material={mats.motoFrame} castShadow>
            <boxGeometry args={[0.16, 0.06, 0.68]} />
          </mesh>

          <mesh position={[0, 0.38, -0.04]} rotation={[0, 0, Math.PI / 2]} material={mats.motoEngine} castShadow>
            <cylinderGeometry args={[0.14, 0.14, 0.22, 16]} />
          </mesh>
          <mesh position={[0, 0.56, 0.03]} rotation={[0.15, 0, 0]} material={mats.motoCylinder} castShadow>
            <cylinderGeometry args={[0.095, 0.105, 0.24, 14]} />
          </mesh>
          <mesh position={[0, 0.26, 0.06]} rotation={[0.25, 0, 0]} material={mats.motoSkid}>
            <boxGeometry args={[0.2, 0.06, 0.34]} />
          </mesh>

          <mesh position={[0.15, 0.42, -0.52]} rotation={[0.32, 0, 0]} material={mats.motoExhaust} castShadow>
            <cylinderGeometry args={[0.048, 0.038, 0.62, 14]} />
          </mesh>

          <mesh position={[0, 0.85, 0.16]} rotation={[1.38, 0, 0]} material={mats.motoTankRed} castShadow>
            <capsuleGeometry args={[0.135, 0.26, 8, 16]} />
          </mesh>
          <mesh position={[0, 0.82, 0.26]} material={mats.motoTankPad}>
            <boxGeometry args={[0.3, 0.08, 0.34]} />
          </mesh>

          <mesh position={[0, 0.76, -0.26]} rotation={[-0.08, 0, 0]} material={mats.motoSeat} castShadow>
            <boxGeometry args={[0.22, 0.11, 0.52]} />
          </mesh>
          <mesh position={[0, 0.83, -0.66]} material={mats.motoEngine}>
            <boxGeometry args={[0.2, 0.035, 0.22]} />
          </mesh>

          {[-0.085, 0.085].map((fx, i) => (
            <mesh key={i} position={[fx, 0.66, 0.56]} rotation={[-0.45, 0, 0]} material={mats.motoFork} castShadow>
              <cylinderGeometry args={[0.022, 0.02, 0.72, 10]} />
            </mesh>
          ))}

          <mesh position={[0, 0.73, 0.78]} rotation={[0.25, 0, 0]} material={mats.motoFender} castShadow>
            <boxGeometry args={[0.13, 0.035, 0.36]} />
          </mesh>

          <mesh position={[0, 0.96, 0.6]} rotation={[Math.PI / 2, 0, 0]} material={mats.motoHeadlightShell} castShadow>
            <cylinderGeometry args={[0.095, 0.095, 0.12, 16]} />
          </mesh>
          <mesh position={[0, 0.96, 0.662]} material={mats.motoHeadlightLens}>
            <circleGeometry args={[0.08, 16]} />
          </mesh>
          <mesh position={[0, 1.15, 0.56]} rotation={[-0.48, 0, 0]} material={mats.motoWindscreen}>
            <boxGeometry args={[0.24, 0.26, 0.015]} />
          </mesh>

          <mesh position={[0, 1.03, 0.42]} rotation={[0, 0, Math.PI / 2]} material={mats.motoHandlebar}>
            <cylinderGeometry args={[0.014, 0.014, 0.68, 8]} />
          </mesh>
          {[-0.26, 0.26].map((mx, i) => (
            <mesh key={i} position={[mx, 1.16, 0.43]} material={mats.motoHeadlightShell}>
              <cylinderGeometry args={[0.045, 0.045, 0.015, 12]} />
            </mesh>
          ))}

          <mesh position={[0, 0.65, -0.82]} rotation={[-0.65, 0, 0]} material={mats.motoHeadlightShell}>
            <boxGeometry args={[0.14, 0.035, 0.32]} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
