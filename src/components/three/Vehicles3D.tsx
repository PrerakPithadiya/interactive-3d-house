import React, { useMemo } from 'react';
import * as THREE from 'three';

/* ============================================================================
 * 1. DETAILED OFF-ROAD 4x4 SUV (Mahindra Thar-inspired, beveled & sculpted)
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

const AlloyWheel: React.FC<{
  position: [number, number, number];
  radius?: number;
  width?: number;
  side?: 1 | -1;
}> = ({ position, radius = 0.36, width = 0.26, side = 1 }) => {
  return (
    <group position={position}>
      {/* Main Rubber Tire */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, width, 28]} />
        <meshStandardMaterial color="#16171a" roughness={0.86} />
      </mesh>
      {/* Circumferential All-Terrain Tire Tread Lugs */}
      {Array.from({ length: 18 }).map((_, i) => {
        const ang = (i * Math.PI * 2) / 18;
        return (
          <mesh
            key={`lug-${i}`}
            position={[0, Math.cos(ang) * radius, Math.sin(ang) * radius]}
            rotation={[ang, 0, 0]}
          >
            <boxGeometry args={[width * 0.92, 0.014, 0.042]} />
            <meshStandardMaterial color="#1c1d21" roughness={0.9} />
          </mesh>
        );
      })}
      {/* Tire Outer Sidewall Bevel Ring */}
      <mesh position={[side * (width * 0.42), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[radius * 0.78, 0.045, 10, 28]} />
        <meshStandardMaterial color="#1d1f23" roughness={0.84} />
      </mesh>
      {/* Internal Ventilated Steel Brake Rotor & Caliper */}
      <mesh position={[side * (width * 0.14), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 0.48, radius * 0.48, 0.028, 22]} />
        <meshStandardMaterial color="#8f96a3" metalness={0.85} roughness={0.32} />
      </mesh>
      <mesh position={[side * (width * 0.18), 0.07, 0.09]}>
        <boxGeometry args={[0.048, 0.09, 0.065]} />
        <meshStandardMaterial color="#b91c1c" metalness={0.4} roughness={0.35} />
      </mesh>
      {/* Dark Gunmetal Alloy Rim Barrel */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 0.62, radius * 0.62, width + 0.014, 24]} />
        <meshStandardMaterial color="#2a2e35" metalness={0.82} roughness={0.24} />
      </mesh>
      {/* 5-Spoke Alloy Face */}
      {[0, 1, 2, 3, 4].map((sp) => {
        const ang = (sp * Math.PI * 2) / 5;
        return (
          <mesh
            key={sp}
            position={[
              side * (width * 0.5 + 0.004),
              Math.cos(ang) * radius * 0.28,
              Math.sin(ang) * radius * 0.28,
            ]}
            rotation={[ang, 0, 0]}
          >
            <boxGeometry args={[0.022, radius * 0.54, 0.052]} />
            <meshStandardMaterial color="#676f7d" metalness={0.88} roughness={0.2} />
          </mesh>
        );
      })}
      {/* Center Hub Cap */}
      <mesh position={[side * (width * 0.51), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.068, 0.068, 0.028, 16]} />
        <meshStandardMaterial color="#151619" metalness={0.75} roughness={0.28} />
      </mesh>
    </group>
  );
};

export const OffroadSUV: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  isEvening?: boolean;
}> = ({ position, rotationY = 0, isEvening = false }) => {
  const w = 1.82;
  const plateTex = useMemo(() => createLicensePlateTexture('KL 03 T 7913'), []);

  const { tubGeo, hoodGeo, fenderGeo, cabinGeo } = useMemo(() => {
    // Beveled main lower body tub extruded across width
    const tubShape = new THREE.Shape();
    tubShape.moveTo(-1.72, 0.44);
    tubShape.lineTo(1.66, 0.44);
    tubShape.lineTo(1.68, 0.96);
    tubShape.lineTo(0.48, 0.99);
    tubShape.lineTo(0.45, 1.02);
    tubShape.lineTo(-1.72, 1.02);
    tubShape.closePath();
    const tub = new THREE.ExtrudeGeometry(tubShape, {
      depth: w - 0.34,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 3,
    });
    tub.center();

    // Sculpted beveled bonnet/hood
    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(0, 0);
    hoodShape.lineTo(1.16, 0);
    hoodShape.lineTo(1.12, 0.075);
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

    // Curved flared wheel-arch fender
    const fShape = new THREE.Shape();
    fShape.moveTo(-0.46, 0);
    fShape.lineTo(-0.34, 0.18);
    fShape.lineTo(0.34, 0.18);
    fShape.lineTo(0.46, 0);
    fShape.lineTo(0.34, 0);
    fShape.lineTo(0.24, 0.11);
    fShape.lineTo(-0.24, 0.11);
    fShape.lineTo(-0.34, 0);
    fShape.closePath();
    const fender = new THREE.ExtrudeGeometry(fShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    fender.center();

    // Beveled hardtop cabin
    const cabShape = new THREE.Shape();
    cabShape.moveTo(-1.02, 0);
    cabShape.lineTo(0.92, 0);
    cabShape.lineTo(0.76, 0.68);
    cabShape.lineTo(-0.98, 0.68);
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

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Chassis Underbody */}
      <mesh position={[0, 0.34, 0]} castShadow>
        <boxGeometry args={[w - 0.38, 0.16, 3.3]} />
        <meshStandardMaterial color="#111215" roughness={0.86} />
      </mesh>

      {/* Beveled Gloss Metallic Graphite-Black Lower Body Tub (rotated +Y90 so local X maps to +Z) */}
      <mesh
        geometry={tubGeo}
        position={[0, 0.72, -0.06]}
        rotation={[0, -Math.PI / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color="#1d2127"
          metalness={0.65}
          roughness={0.18}
          envMapIntensity={1.6}
          clearcoat={1}
          clearcoatRoughness={0.07}
        />
      </mesh>

      {/* Sculpted Beveled Hood */}
      <mesh
        geometry={hoodGeo}
        position={[0, 1.05, 1.04]}
        rotation={[0, -Math.PI / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color="#21252c"
          metalness={0.65}
          roughness={0.16}
          envMapIntensity={1.65}
          clearcoat={1}
          clearcoatRoughness={0.06}
        />
      </mesh>
      {/* Hood Cowl Vent & Side Latches */}
      <mesh position={[0, 1.11, 0.56]}>
        <boxGeometry args={[0.72, 0.022, 0.16]} />
        <meshStandardMaterial color="#131518" roughness={0.6} />
      </mesh>
      {[-0.64, 0.64].map((lx, i) => (
        <mesh key={`latch-${i}`} position={[lx, 0.99, 1.48]}>
          <boxGeometry args={[0.04, 0.08, 0.05]} />
          <meshStandardMaterial color="#111215" roughness={0.45} />
        </mesh>
      ))}

      {/* Front Grille Fascia + Chrome/Silver Inner Slats */}
      <mesh position={[0, 0.82, 1.69]} castShadow>
        <boxGeometry args={[w - 0.36, 0.44, 0.1]} />
        <meshStandardMaterial color="#16181c" roughness={0.5} metalness={0.3} />
      </mesh>
      {[-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36].map((gx, i) => (
        <mesh key={i} position={[gx, 0.83, 1.745]}>
          <boxGeometry args={[0.062, 0.29, 0.028]} />
          <meshStandardMaterial color="#0b0c0e" roughness={0.38} metalness={0.45} />
        </mesh>
      ))}

      {/* Circular LED Halo Headlights */}
      {[-0.62, 0.62].map((hx, idx) => (
        <group key={idx} position={[hx, 0.84, 1.735]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.04, 22]} />
            <meshStandardMaterial color="#9ca3af" metalness={0.88} roughness={0.18} />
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
      <mesh position={[0, 0.48, 1.77]} castShadow receiveShadow>
        <boxGeometry args={[w - 0.14, 0.19, 0.2]} />
        <meshStandardMaterial color="#18191d" roughness={0.62} metalness={0.32} />
      </mesh>
      <mesh position={[0, 0.35, 1.75]} rotation={[0.35, 0, 0]}>
        <boxGeometry args={[0.92, 0.18, 0.04]} />
        <meshStandardMaterial color="#8d939e" metalness={0.75} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.48, 1.876]}>
        <planeGeometry args={[0.42, 0.1]} />
        <meshStandardMaterial map={plateTex} roughness={0.4} />
      </mesh>
      {[-0.45, 0.45].map((tx, i) => (
        <mesh key={`tow-${i}`} position={[tx, 0.45, 1.875]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.028, 0.008, 8, 14]} />
          <meshStandardMaterial color="#b91c1c" metalness={0.4} roughness={0.4} />
        </mesh>
      ))}
      {[-0.64, 0.64].map((fx, i) => (
        <mesh key={i} position={[fx, 0.49, 1.872]} rotation={[Math.PI / 2, 0, 0]}>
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
        [-w * 0.46, 0.72, 1.18],
        [w * 0.46, 0.72, 1.18],
        [-w * 0.46, 0.72, -1.16],
        [w * 0.46, 0.72, -1.16],
      ].map(([fx, fy, fz], idx) => (
        <mesh
          key={idx}
          geometry={fenderGeo}
          position={[fx, fy, fz]}
          rotation={[0, -Math.PI / 2, 0]}
          castShadow
        >
          <meshStandardMaterial color="#191b1f" roughness={0.7} />
        </mesh>
      ))}
      {[-w * 0.46, w * 0.46].map((sx, idx) => (
        <mesh key={idx} position={[sx, 0.36, 0]} castShadow>
          <boxGeometry args={[0.14, 0.055, 1.48]} />
          <meshStandardMaterial color="#1b1d21" roughness={0.7} metalness={0.3} />
        </mesh>
      ))}

      {/* Beveled Hardtop Cabin & Raked Windshield with Wipers */}
      <mesh
        geometry={cabinGeo}
        position={[0, 1.38, -0.42]}
        rotation={[0, -Math.PI / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color="#1a1d23"
          roughness={0.32}
          metalness={0.25}
          envMapIntensity={1.4}
          clearcoat={0.45}
        />
      </mesh>
      <mesh position={[0, 1.75, -0.45]} castShadow>
        <boxGeometry args={[w - 0.36, 0.055, 1.9]} />
        <meshStandardMaterial color="#21242a" roughness={0.42} />
      </mesh>
      {/* Raked Windshield Frame, Reflective Glass & Dual Wiper Blades */}
      <group position={[0, 1.37, 0.56]} rotation={[-0.24, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[w - 0.32, 0.66, 0.08]} />
          <meshStandardMaterial color="#1b1e23" roughness={0.4} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0.01, 0.03]}>
          <boxGeometry args={[w - 0.48, 0.52, 0.04]} />
          <meshPhysicalMaterial
            color="#1c2a36"
            roughness={0.025}
            metalness={0.18}
            ior={1.52}
            reflectivity={0.97}
            envMapIntensity={1.9}
            clearcoat={1}
          />
        </mesh>
        {[-0.3, 0.25].map((wx, i) => (
          <mesh key={`wiper-${i}`} position={[wx, -0.2, 0.055]} rotation={[0, 0, -0.14]}>
            <boxGeometry args={[0.42, 0.014, 0.014]} />
            <meshStandardMaterial color="#111215" roughness={0.5} />
          </mesh>
        ))}
      </group>

      {/* Side Windows, Mirrors & Handles */}
      {[-1, 1].map((side) => (
        <React.Fragment key={side}>
          <mesh position={[side * (w / 2 - 0.145), 1.37, 0.08]}>
            <boxGeometry args={[0.02, 0.46, 0.72]} />
            <meshPhysicalMaterial color="#18222a" roughness={0.04} metalness={0.15} clearcoat={1} envMapIntensity={1.6} />
          </mesh>
          <mesh position={[side * (w / 2 - 0.145), 1.37, -0.95]}>
            <boxGeometry args={[0.02, 0.44, 0.85]} />
            <meshPhysicalMaterial color="#141c24" roughness={0.04} metalness={0.15} clearcoat={1} envMapIntensity={1.6} />
          </mesh>
          <mesh position={[side * (w / 2 - 0.02), 1.14, 0.52]} castShadow>
            <boxGeometry args={[0.16, 0.13, 0.09]} />
            <meshStandardMaterial color="#17191d" roughness={0.48} />
          </mesh>
          <mesh position={[side * (w / 2 - 0.1), 0.92, -0.18]}>
            <boxGeometry args={[0.03, 0.04, 0.14]} />
            <meshStandardMaterial color="#111215" roughness={0.4} />
          </mesh>
        </React.Fragment>
      ))}

      {/* Rear Bumper & Taillights */}
      <mesh position={[0, 0.48, -1.86]} castShadow>
        <boxGeometry args={[w - 0.18, 0.18, 0.16]} />
        <meshStandardMaterial color="#18191d" roughness={0.68} />
      </mesh>
      {[-0.72, 0.72].map((tx, i) => (
        <mesh key={i} position={[tx, 0.82, -1.86]}>
          <boxGeometry args={[0.14, 0.24, 0.04]} />
          <meshStandardMaterial color="#991b1b" emissive="#dc2626" emissiveIntensity={isEvening ? 1.2 : 0.2} />
        </mesh>
      ))}

      {/* Tailgate-Mounted Spare Tire */}
      <group position={[0, 0.94, -1.96]} rotation={[0, Math.PI / 2, 0]}>
        <AlloyWheel position={[0, 0, 0]} radius={0.34} width={0.22} side={-1} />
      </group>

      {/* 4 Grounded Alloy Wheels */}
      <AlloyWheel position={[-w * 0.44, 0.36, 1.18]} side={-1} />
      <AlloyWheel position={[w * 0.44, 0.36, 1.18]} side={1} />
      <AlloyWheel position={[-w * 0.44, 0.36, -1.16]} side={-1} />
      <AlloyWheel position={[w * 0.44, 0.36, -1.16]} side={1} />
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
  return (
    <group position={position}>
      <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
        <torusGeometry args={[radius - tireWidth * 0.42, tireWidth * 0.48, 14, 30]} />
        <meshStandardMaterial color="#17181c" roughness={0.88} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[radius - tireWidth * 0.85, 0.018, 8, 28]} />
        <meshStandardMaterial color="#27292e" metalness={0.75} roughness={0.28} />
      </mesh>
      {Array.from({ length: 16 }).map((_, i) => (
        <mesh key={i} rotation={[(i * Math.PI) / 16, 0, 0]}>
          <cylinderGeometry args={[0.004, 0.004, (radius - tireWidth * 0.85) * 2, 4]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.11, 0.11, 0.048, 16]} />
        <meshStandardMaterial color="#9ca3af" metalness={0.85} roughness={0.28} />
      </mesh>
    </group>
  );
};

export const AdventureMotorcycle: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[1.02, 1.02, 1.02]}>
      <group rotation={[0, Math.PI / 2, 0]}>
        <SpokedWheel position={[0, 0.31, -0.72]} radius={0.31} tireWidth={0.12} />
        <SpokedWheel position={[0, 0.34, 0.76]} radius={0.34} tireWidth={0.1} />

        <mesh position={[0, 0.38, -0.38]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.16, 0.06, 0.68]} />
          <meshStandardMaterial color="#212328" metalness={0.5} roughness={0.45} />
        </mesh>

        <mesh position={[0, 0.38, -0.04]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.14, 0.14, 0.22, 16]} />
          <meshStandardMaterial color="#27292e" metalness={0.65} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.56, 0.03]} rotation={[0.15, 0, 0]} castShadow>
          <cylinderGeometry args={[0.095, 0.105, 0.24, 14]} />
          <meshStandardMaterial color="#32353c" metalness={0.68} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.26, 0.06]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.2, 0.06, 0.34]} />
          <meshStandardMaterial color="#a1a1aa" metalness={0.82} roughness={0.28} />
        </mesh>

        <mesh position={[0.15, 0.42, -0.52]} rotation={[0.32, 0, 0]} castShadow>
          <cylinderGeometry args={[0.048, 0.038, 0.62, 14]} />
          <meshStandardMaterial color="#a8aeb8" metalness={0.88} roughness={0.22} />
        </mesh>

        <mesh position={[0, 0.85, 0.16]} rotation={[1.38, 0, 0]} castShadow>
          <capsuleGeometry args={[0.135, 0.26, 8, 16]} />
          <meshPhysicalMaterial
            color="#a61d24"
            metalness={0.55}
            roughness={0.16}
            envMapIntensity={1.65}
            clearcoat={1}
            clearcoatRoughness={0.07}
          />
        </mesh>
        <mesh position={[0, 0.82, 0.26]}>
          <boxGeometry args={[0.3, 0.08, 0.34]} />
          <meshStandardMaterial color="#1a1c20" roughness={0.55} metalness={0.4} />
        </mesh>

        <mesh position={[0, 0.76, -0.26]} rotation={[-0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.22, 0.11, 0.52]} />
          <meshStandardMaterial color="#1c1d21" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.83, -0.66]}>
          <boxGeometry args={[0.2, 0.035, 0.22]} />
          <meshStandardMaterial color="#27292e" metalness={0.5} roughness={0.4} />
        </mesh>

        {[-0.085, 0.085].map((fx, i) => (
          <mesh key={i} position={[fx, 0.66, 0.56]} rotation={[-0.45, 0, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.02, 0.72, 10]} />
            <meshStandardMaterial color="#27292e" metalness={0.68} roughness={0.32} />
          </mesh>
        ))}

        <mesh position={[0, 0.73, 0.78]} rotation={[0.25, 0, 0]} castShadow>
          <boxGeometry args={[0.13, 0.035, 0.36]} />
          <meshStandardMaterial color="#1c1e22" roughness={0.55} />
        </mesh>

        <mesh position={[0, 0.96, 0.6]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.095, 0.095, 0.12, 16]} />
          <meshStandardMaterial color="#18191c" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.96, 0.662]}>
          <circleGeometry args={[0.08, 16]} />
          <meshStandardMaterial color="#e5eef5" roughness={0.08} metalness={0.25} />
        </mesh>
        <mesh position={[0, 1.15, 0.56]} rotation={[-0.48, 0, 0]}>
          <boxGeometry args={[0.24, 0.26, 0.015]} />
          <meshPhysicalMaterial color="#dce8f0" transparent opacity={0.38} roughness={0.05} clearcoat={1} />
        </mesh>

        <mesh position={[0, 1.03, 0.42]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.014, 0.014, 0.68, 8]} />
          <meshStandardMaterial color="#1f2126" metalness={0.6} roughness={0.35} />
        </mesh>
        {[-0.26, 0.26].map((mx, i) => (
          <mesh key={i} position={[mx, 1.16, 0.43]}>
            <cylinderGeometry args={[0.045, 0.045, 0.015, 12]} />
            <meshStandardMaterial color="#18191d" roughness={0.4} />
          </mesh>
        ))}

        <mesh position={[0, 0.65, -0.82]} rotation={[-0.65, 0, 0]}>
          <boxGeometry args={[0.14, 0.035, 0.32]} />
          <meshStandardMaterial color="#18191d" roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
};
