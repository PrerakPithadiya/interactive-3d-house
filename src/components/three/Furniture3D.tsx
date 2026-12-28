import React, { useMemo } from 'react';
import { FURNITURE, HOUSE_META, type FloorId, type FurnitureDef } from '../../data/houseModel';
import { TropicalPlanter } from './Foliage3D';
import { getTeakTextures, getTerrazzoTextures, type PBRTextureSet } from './materials';

interface Furniture3DProps {
  visibleFloors: FloorId[];
  isEvening: boolean;
}

const FurnitureItem: React.FC<{
  item: FurnitureDef;
  baseY: number;
  teakPBR: PBRTextureSet;
  terrazzoPBR: PBRTextureSet;
  isEvening: boolean;
}> = ({ item, baseY, teakPBR, terrazzoPBR, isEvening }) => {
  const { width: w, depth: d, height: h } = item;

  const teakProps = {
    map: teakPBR.map,
    bumpMap: teakPBR.bumpMap,
    bumpScale: 0.012,
    roughnessMap: teakPBR.roughnessMap,
    roughness: 0.58,
  };

  const terrazzoProps = {
    map: terrazzoPBR.map,
    roughnessMap: terrazzoPBR.roughnessMap,
    roughness: 0.32,
  };

  const renderModel = () => {
    switch (item.type) {
      case 'rug':
        return (
          <group>
            <mesh position={[0, 0.012, 0]} receiveShadow>
              <boxGeometry args={[w, 0.018, d]} />
              <meshStandardMaterial color="#dfd8ca" roughness={0.96} />
            </mesh>
            {/* Subtle woven border */}
            <mesh position={[0, 0.014, 0]} receiveShadow>
              <boxGeometry args={[w - 0.16, 0.018, d - 0.16]} />
              <meshStandardMaterial color="#e6e0d4" roughness={0.95} />
            </mesh>
          </group>
        );

      case 'sofa-l':
        return (
          <group>
            {/* Tapered Teak Legs */}
            {[
              [-w * 0.45, -d * 0.42],
              [w * 0.45, -d * 0.42],
              [-w * 0.45, d * 0.04],
              [w * 0.16, d * 0.04],
              [w * 0.16, d * 0.44],
              [w * 0.45, d * 0.44],
            ].map(([lx, lz], i) => (
              <mesh key={i} position={[lx, 0.06, lz]} castShadow>
                <cylinderGeometry args={[0.022, 0.014, 0.12, 8]} />
                <meshStandardMaterial {...teakProps} />
              </mesh>
            ))}
            {/* Teak Plinth Frame */}
            <mesh position={[0, 0.14, -d * 0.2]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.06, d * 0.56]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[w * 0.32, 0.14, 0]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.36, 0.06, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Plush Seat Cushions */}
            {[-w * 0.33, 0].map((cx, i) => (
              <mesh key={i} position={[cx, 0.27, -d * 0.18]} castShadow receiveShadow>
                <boxGeometry args={[w * 0.31, 0.18, d * 0.5]} />
                <meshStandardMaterial color="#ece6db" roughness={0.9} />
              </mesh>
            ))}
            {/* Chaise Cushion */}
            <mesh position={[w * 0.32, 0.27, 0.02]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.34, 0.18, d * 0.94]} />
              <meshStandardMaterial color="#ece6db" roughness={0.9} />
            </mesh>
            {/* Armrests */}
            <mesh position={[-w * 0.46, 0.34, -d * 0.2]} castShadow>
              <boxGeometry args={[0.12, 0.34, d * 0.56]} />
              <meshStandardMaterial color="#e4ddd1" roughness={0.9} />
            </mesh>
            {/* Backrest Frame + Back Cushions */}
            <mesh position={[0, 0.46, -d * 0.44]} castShadow>
              <boxGeometry args={[w, 0.52, 0.14]} />
              <meshStandardMaterial color="#dfd7ca" roughness={0.9} />
            </mesh>
            {[-w * 0.31, 0, w * 0.31].map((cx, i) => (
              <mesh key={i} position={[cx, 0.52, -d * 0.33]} rotation={[-0.14, 0, 0]} castShadow>
                <boxGeometry args={[w * 0.29, 0.36, 0.14]} />
                <meshStandardMaterial color="#ede7dc" roughness={0.92} />
              </mesh>
            ))}
            {/* Terracotta & Olive Accent Pillows */}
            <mesh position={[-w * 0.34, 0.48, -d * 0.22]} rotation={[0.22, 0.28, 0.08]} castShadow>
              <boxGeometry args={[0.36, 0.32, 0.13]} />
              <meshStandardMaterial color="#b4573a" roughness={0.86} />
            </mesh>
            <mesh position={[w * 0.33, 0.48, -d * 0.22]} rotation={[0.22, -0.26, -0.08]} castShadow>
              <boxGeometry args={[0.36, 0.32, 0.13]} />
              <meshStandardMaterial color="#4b6950" roughness={0.86} />
            </mesh>
          </group>
        );

      case 'armchair':
        return (
          <group>
            {/* Timber Frame Base */}
            <mesh position={[0, 0.14, 0]} castShadow>
              <boxGeometry args={[w * 0.92, 0.05, d * 0.9]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[0, 0.28, 0.04]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.86, 0.18, d * 0.82]} />
              <meshStandardMaterial color="#58745c" roughness={0.88} />
            </mesh>
            <mesh position={[0, 0.52, -d * 0.34]} rotation={[-0.14, 0, 0]} castShadow>
              <boxGeometry args={[w * 0.86, 0.42, 0.16]} />
              <meshStandardMaterial color="#4e6952" roughness={0.88} />
            </mesh>
            {/* Teak Armrest Rails */}
            {[-w * 0.44, w * 0.44].map((ax, i) => (
              <mesh key={i} position={[ax, 0.32, 0]} castShadow>
                <boxGeometry args={[0.06, 0.36, d * 0.85]} />
                <meshStandardMaterial {...teakProps} />
              </mesh>
            ))}
          </group>
        );

      case 'coffee-table':
        return (
          <group>
            <mesh position={[0, h - 0.025, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.045, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Steel Cross Base */}
            {[
              [-w * 0.38, -d * 0.34],
              [w * 0.38, -d * 0.34],
              [-w * 0.38, d * 0.34],
              [w * 0.38, d * 0.34],
            ].map(([lx, lz], i) => (
              <mesh key={i} position={[lx, (h - 0.04) / 2, lz]} castShadow>
                <cylinderGeometry args={[0.018, 0.015, h - 0.04, 8]} />
                <meshStandardMaterial color="#23252a" metalness={0.65} roughness={0.35} />
              </mesh>
            ))}
            {/* Ceramic Vase + Coffee Table Book */}
            <mesh position={[0.18, h + 0.1, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.075, 0.2, 16]} />
              <meshStandardMaterial color="#b95a3c" roughness={0.65} />
            </mesh>
            <mesh position={[-0.14, h + 0.018, 0.04]} rotation={[0, 0.15, 0]} castShadow>
              <boxGeometry args={[0.26, 0.032, 0.2]} />
              <meshStandardMaterial color="#eae4d8" roughness={0.7} />
            </mesh>
          </group>
        );

      case 'tv-console':
        return (
          <group>
            <mesh position={[0, h / 2 + 0.06, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h - 0.1, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Matte Black Legs */}
            {[-w * 0.44, w * 0.44].map((lx, i) => (
              <mesh key={i} position={[lx, 0.06, 0]} castShadow>
                <boxGeometry args={[0.04, 0.12, d * 0.78]} />
                <meshStandardMaterial color="#1f2126" metalness={0.6} roughness={0.35} />
              </mesh>
            ))}
            {/* Slim OLED TV */}
            <mesh position={[0, h + 0.56, 0.04]} castShadow>
              <boxGeometry args={[1.42, 0.8, 0.032]} />
              <meshStandardMaterial color="#16181c" roughness={0.18} metalness={0.35} />
            </mesh>
            <mesh position={[0, h + 0.56, 0.022]}>
              <planeGeometry args={[1.36, 0.74]} />
              <meshPhysicalMaterial color="#11151c" roughness={0.06} clearcoat={1} />
            </mesh>
          </group>
        );

      case 'kitchen-counter':
        return (
          <group>
            <mesh position={[0, (h - 0.05) / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h - 0.05, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[0, h - 0.025, 0]} castShadow receiveShadow>
              <boxGeometry args={[w + 0.04, 0.05, d + 0.04]} />
              <meshStandardMaterial {...terrazzoProps} />
            </mesh>
            {/* Induction Cooktop */}
            <mesh position={[-w * 0.28, h + 0.008, 0]}>
              <boxGeometry args={[0.68, 0.016, 0.48]} />
              <meshPhysicalMaterial color="#15171b" roughness={0.1} clearcoat={1} />
            </mesh>
            {/* Stainless Sink + Gooseneck Faucet */}
            <mesh position={[w * 0.18, h + 0.004, 0]}>
              <boxGeometry args={[0.62, 0.012, 0.44]} />
              <meshStandardMaterial color="#b4b8c0" metalness={0.82} roughness={0.22} />
            </mesh>
            <mesh position={[w * 0.18, h + 0.18, -0.18]} castShadow>
              <cylinderGeometry args={[0.014, 0.016, 0.34, 10]} />
              <meshStandardMaterial color="#d4d8df" metalness={0.88} roughness={0.18} />
            </mesh>
          </group>
        );

      case 'kitchen-island':
        return (
          <group>
            <mesh position={[0, (h - 0.06) / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w - 0.08, h - 0.06, d * 0.82]} />
              <meshStandardMaterial color="#ebe5da" roughness={0.72} />
            </mesh>
            {/* Waterfall Terrazzo Top */}
            <mesh position={[0, h - 0.03, 0]} castShadow receiveShadow>
              <boxGeometry args={[w + 0.08, 0.06, d]} />
              <meshStandardMaterial {...terrazzoProps} />
            </mesh>
            <mesh position={[-w / 2 - 0.01, (h - 0.03) / 2, 0]} castShadow>
              <boxGeometry args={[0.05, h - 0.03, d]} />
              <meshStandardMaterial {...terrazzoProps} />
            </mesh>
            <mesh position={[w / 2 + 0.01, (h - 0.03) / 2, 0]} castShadow>
              <boxGeometry args={[0.05, h - 0.03, d]} />
              <meshStandardMaterial {...terrazzoProps} />
            </mesh>
            {/* 3 Barstools */}
            {[-w * 0.3, 0, w * 0.3].map((sx, i) => (
              <group key={i} position={[sx, 0, d * 0.62]}>
                <mesh position={[0, 0.63, 0]} castShadow>
                  <cylinderGeometry args={[0.17, 0.16, 0.045, 20]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[0, 0.31, 0]} castShadow>
                  <cylinderGeometry args={[0.022, 0.032, 0.62, 10]} />
                  <meshStandardMaterial color="#23252a" metalness={0.65} roughness={0.35} />
                </mesh>
                <mesh position={[0, 0.015, 0]}>
                  <cylinderGeometry args={[0.15, 0.16, 0.025, 16]} />
                  <meshStandardMaterial color="#23252a" metalness={0.65} roughness={0.35} />
                </mesh>
              </group>
            ))}
          </group>
        );

      case 'dining-table':
        return (
          <group>
            <mesh position={[0, h - 0.025, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.05, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Centerpiece Ceramic Bowl */}
            <mesh position={[0, h + 0.04, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.1, 0.08, 18]} />
              <meshStandardMaterial color="#dfd8ca" roughness={0.6} />
            </mesh>
            {[
              [-w * 0.42, -d * 0.38],
              [w * 0.42, -d * 0.38],
              [-w * 0.42, d * 0.38],
              [w * 0.42, d * 0.38],
            ].map(([lx, lz], i) => (
              <mesh key={i} position={[lx, (h - 0.04) / 2, lz]} castShadow>
                <cylinderGeometry args={[0.03, 0.022, h - 0.04, 10]} />
                <meshStandardMaterial {...teakProps} />
              </mesh>
            ))}
            {/* 6 Dining Chairs */}
            {[-w * 0.3, 0, w * 0.3].map((cx, idx) => (
              <React.Fragment key={idx}>
                {[-1, 1].map((side) => (
                  <group key={side} position={[cx, 0, side * d * 0.62]}>
                    <mesh position={[0, 0.43, 0]} castShadow>
                      <boxGeometry args={[0.42, 0.05, 0.42]} />
                      <meshStandardMaterial color="#ddd6c8" roughness={0.86} />
                    </mesh>
                    <mesh position={[0, 0.66, side * 0.19]} castShadow>
                      <boxGeometry args={[0.42, 0.42, 0.045]} />
                      <meshStandardMaterial {...teakProps} />
                    </mesh>
                    {[
                      [-0.17, -0.17],
                      [0.17, -0.17],
                      [-0.17, 0.17],
                      [0.17, 0.17],
                    ].map(([clx, clz], li) => (
                      <mesh key={li} position={[clx, 0.21, clz]} castShadow>
                        <cylinderGeometry args={[0.015, 0.012, 0.42, 6]} />
                        <meshStandardMaterial {...teakProps} />
                      </mesh>
                    ))}
                  </group>
                ))}
              </React.Fragment>
            ))}
          </group>
        );

      case 'bed-king':
      case 'bed-queen':
        return (
          <group>
            {/* Teak Frame Base */}
            <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.22, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Upholstered Linen Headboard */}
            <mesh position={[0, h * 0.54, -d / 2 + 0.06]} castShadow>
              <boxGeometry args={[w + 0.1, h, 0.09]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[0, h * 0.56, -d / 2 + 0.11]} castShadow>
              <boxGeometry args={[w - 0.04, h * 0.8, 0.05]} />
              <meshStandardMaterial color="#dcd3c4" roughness={0.92} />
            </mesh>
            {/* Mattress & Folded Duvet */}
            <mesh position={[0, 0.37, 0.03]} castShadow receiveShadow>
              <boxGeometry args={[w - 0.08, 0.24, d - 0.14]} />
              <meshStandardMaterial color="#f6f4ef" roughness={0.92} />
            </mesh>
            <mesh position={[0, 0.42, d * 0.15]} castShadow>
              <boxGeometry args={[w - 0.04, 0.2, d * 0.62]} />
              <meshStandardMaterial color="#ebe5da" roughness={0.94} />
            </mesh>
            {/* Terracotta Bed Runner Throw */}
            <mesh position={[0, 0.525, d * 0.28]} castShadow>
              <boxGeometry args={[w + 0.02, 0.035, d * 0.28]} />
              <meshStandardMaterial color="#b45a3c" roughness={0.88} />
            </mesh>
            {/* Layered Pillows */}
            {[-w * 0.24, w * 0.24].map((px, i) => (
              <React.Fragment key={i}>
                <mesh position={[px, 0.56, -d * 0.36]} rotation={[0.25, 0, 0]} castShadow>
                  <boxGeometry args={[w * 0.4, 0.13, 0.38]} />
                  <meshStandardMaterial color="#ede8de" roughness={0.92} />
                </mesh>
                <mesh position={[px, 0.57, -d * 0.25]} rotation={[0.35, 0, 0]} castShadow>
                  <boxGeometry args={[w * 0.3, 0.11, 0.24]} />
                  <meshStandardMaterial color="#b45a3c" roughness={0.88} />
                </mesh>
              </React.Fragment>
            ))}
          </group>
        );

      case 'nightstand':
        return (
          <group>
            <mesh position={[0, h / 2 + 0.05, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h - 0.08, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Ceramic Lamp Base & Warm Linen Shade */}
            <mesh position={[0, h + 0.06, 0]} castShadow>
              <cylinderGeometry args={[0.045, 0.065, 0.1, 14]} />
              <meshStandardMaterial color="#b96446" roughness={0.7} />
            </mesh>
            <mesh position={[0, h + 0.2, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.135, 0.2, 18]} />
              <meshStandardMaterial
                color="#f5ead4"
                emissive={isEvening ? '#ffbe6b' : '#000000'}
                emissiveIntensity={isEvening ? 0.85 : 0}
                roughness={0.75}
              />
            </mesh>
          </group>
        );

      case 'wardrobe':
        return (
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial {...teakProps} />
          </mesh>
        );

      case 'desk':
        return (
          <group>
            {/* Teak Desktop */}
            <mesh position={[0, h - 0.022, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.044, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Left Drawer Pedestal */}
            <mesh position={[-w * 0.34, (h - 0.044) / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.24, h - 0.044, d - 0.04]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            {/* Right Matte-Black Steel Frame Legs */}
            {[-d * 0.42, d * 0.42].map((lz, idx) => (
              <mesh key={idx} position={[w * 0.44, (h - 0.044) / 2, lz]} castShadow>
                <boxGeometry args={[0.04, h - 0.044, 0.04]} />
                <meshStandardMaterial color="#1f2126" metalness={0.65} roughness={0.35} />
              </mesh>
            ))}
            {/* Office Chair on front (-Z) side facing the desk (+Z) */}
            <group position={[0.12, 0, -d / 2 - 0.24]}>
              {/* Swivel Base & Stem */}
              <mesh position={[0, 0.025, 0]}>
                <cylinderGeometry args={[0.24, 0.26, 0.03, 5]} />
                <meshStandardMaterial color="#1f2126" metalness={0.65} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.23, 0]} castShadow>
                <cylinderGeometry args={[0.025, 0.028, 0.4, 10]} />
                <meshStandardMaterial color="#1f2126" metalness={0.7} roughness={0.3} />
              </mesh>
              {/* Cushioned Seat */}
              <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.46, 0.065, 0.44]} />
                <meshStandardMaterial color="#4e6952" roughness={0.88} />
              </mesh>
              {/* Angled Backrest on -Z side */}
              <mesh position={[0, 0.72, -0.2]} rotation={[-0.1, 0, 0]} castShadow>
                <boxGeometry args={[0.44, 0.46, 0.06]} />
                <meshStandardMaterial color="#4e6952" roughness={0.88} />
              </mesh>
              {/* Armrests */}
              {[-0.24, 0.24].map((ax, idx) => (
                <mesh key={idx} position={[ax, 0.57, -0.02]} castShadow>
                  <boxGeometry args={[0.04, 0.04, 0.28]} />
                  <meshStandardMaterial color="#1f2126" metalness={0.5} roughness={0.4} />
                </mesh>
              ))}
            </group>
          </group>
        );

      case 'toilet':
        return (
          <group>
            <mesh position={[0, 0.38, -d * 0.28]} castShadow>
              <boxGeometry args={[w, 0.76, d * 0.3]} />
              <meshPhysicalMaterial color="#ffffff" roughness={0.14} clearcoat={0.8} />
            </mesh>
            <mesh position={[0, 0.22, d * 0.14]} castShadow>
              <cylinderGeometry args={[w * 0.4, w * 0.32, 0.42, 20]} />
              <meshPhysicalMaterial color="#ffffff" roughness={0.14} clearcoat={0.8} />
            </mesh>
          </group>
        );

      case 'vanity':
        return (
          <group>
            <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h, d]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[0, h + 0.025, 0]}>
              <boxGeometry args={[w + 0.04, 0.05, d + 0.04]} />
              <meshStandardMaterial {...terrazzoProps} />
            </mesh>
            <mesh position={[0, h + 0.1, 0]}>
              <cylinderGeometry args={[0.18, 0.15, 0.11, 20]} />
              <meshPhysicalMaterial color="#ffffff" roughness={0.1} clearcoat={0.9} />
            </mesh>
            {/* Chrome Faucet */}
            <mesh position={[0, h + 0.14, -0.15]}>
              <cylinderGeometry args={[0.014, 0.016, 0.18, 10]} />
              <meshStandardMaterial color="#d4d8df" metalness={0.88} roughness={0.18} />
            </mesh>
          </group>
        );

      case 'shower':
        return (
          <group>
            <mesh position={[0, 0.04, 0]} receiveShadow>
              <boxGeometry args={[w, 0.08, d]} />
              <meshStandardMaterial color="#dcd8cf" roughness={0.38} />
            </mesh>
            <mesh position={[-w / 2, h / 2, 0]}>
              <boxGeometry args={[0.018, h, d]} />
              <meshPhysicalMaterial
                color="#d8eef7"
                transparent
                opacity={0.28}
                roughness={0.04}
                clearcoat={1}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, h / 2, d / 2]}>
              <boxGeometry args={[w, h, 0.018]} />
              <meshPhysicalMaterial
                color="#d8eef7"
                transparent
                opacity={0.28}
                roughness={0.04}
                clearcoat={1}
                depthWrite={false}
              />
            </mesh>
          </group>
        );

      case 'patio-table': {
        const chairRadius = w * 0.56;
        return (
          <group>
            <mesh position={[0, h, 0]} castShadow>
              <cylinderGeometry args={[w * 0.42, w * 0.42, 0.05, 24]} />
              <meshStandardMaterial {...teakProps} />
            </mesh>
            <mesh position={[0, h / 2, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.18, h, 16]} />
              <meshStandardMaterial color="#23252a" metalness={0.5} roughness={0.45} />
            </mesh>
            {/* 4 Patio Chairs matching PlanView2D CAD layout */}
            {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((ang, idx) => (
              <group
                key={idx}
                position={[Math.cos(ang) * chairRadius, 0, Math.sin(ang) * chairRadius]}
                rotation={[0, Math.PI / 2 - ang, 0]}
              >
                <mesh position={[0, 0.43, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.38, 0.04, 0.36]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[0, 0.64, 0.16]} rotation={[0.1, 0, 0]} castShadow>
                  <boxGeometry args={[0.38, 0.38, 0.035]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                {[
                  [-0.16, -0.15],
                  [0.16, -0.15],
                  [-0.16, 0.15],
                  [0.16, 0.15],
                ].map(([lx, lz], li) => (
                  <mesh key={li} position={[lx, 0.215, lz]} castShadow>
                    <cylinderGeometry args={[0.014, 0.011, 0.43, 6]} />
                    <meshStandardMaterial color="#23252a" metalness={0.55} roughness={0.4} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        );
      }

      case 'plant': {
        const plantScale = item.id.startsWith('f-plant-bal') ? 0.36 : 0.54;
        return <TropicalPlanter position={[0, 0, 0]} scale={plantScale} leafCount={8} seed={Math.round(item.x * 13)} />;
      }

      case 'suv':
        // Rendered with full multi-part detail inside ExteriorArchitecture
        return null;
    }
  };

  return (
    <group position={[item.x, baseY, item.z]} rotation={[0, item.rotationY, 0]}>
      {renderModel()}
    </group>
  );
};

export const BuildingStructureFurniture: React.FC<Furniture3DProps> = ({
  visibleFloors,
  isEvening,
}) => {
  const teakPBR = useMemo(() => getTeakTextures(), []);
  const terrazzoPBR = useMemo(() => getTerrazzoTextures(), []);

  return (
    <group>
      {FURNITURE.filter((f) => visibleFloors.includes(f.floor)).map((f) => (
        <FurnitureItem
          key={f.id}
          item={f}
          baseY={
            f.floor === 'ground'
              ? f.id === 'f-patio'
                ? 0.04
                : 0.05
              : HOUSE_META.upperElevation + 0.04
          }
          teakPBR={teakPBR}
          terrazzoPBR={terrazzoPBR}
          isEvening={isEvening}
        />
      ))}
    </group>
  );
};
