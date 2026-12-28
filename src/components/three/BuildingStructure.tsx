import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  HOUSE_META,
  ROOMS,
  STAIRS,
  WALLS,
  type FloorId,
  type OpeningDef,
  type WallDef,
} from '../../data/houseModel';
import {
  getBrickTextures,
  getStuccoTextures,
  getTeakTextures,
  getTerracottaTileTextures,
  getTerrazzoTextures,
  getWoodFloorTextures,
  type PBRTextureSet,
} from './materials';
import { patchBrickMaterial, patchStuccoMaterial } from './shaders';

interface BuildingStructureProps {
  visibleFloors: FloorId[];
  showRoofAndShell: boolean;
  isCutaway: boolean;
  isEvening: boolean;
}

/** Pleated sheer linen curtain hanging behind exterior glazing */
const SheerCurtains: React.FC<{
  width: number;
  height: number;
  zOffset: number;
  isEvening: boolean;
}> = ({ width, height, zOffset, isEvening }) => {
  const pleats = Math.max(4, Math.round(width / 0.28));
  const pleatW = (width - 0.12) / pleats;
  return (
    <group position={[0, 0, zOffset]}>
      {Array.from({ length: pleats }).map((_, i) => {
        const px = -(width - 0.12) / 2 + (i + 0.5) * pleatW;
        const angle = (i % 2 === 0 ? 1 : -1) * 0.22;
        return (
          <mesh key={i} position={[px, 0, (i % 2) * 0.015]} rotation={[0, angle, 0]}>
            <planeGeometry args={[pleatW * 1.15, height - 0.12]} />
            <meshStandardMaterial
              color={isEvening ? '#f6ebd8' : '#f7f5f0'}
              emissive={isEvening ? '#ffcf8f' : '#ffffff'}
              emissiveIntensity={isEvening ? 0.22 : 0.04}
              roughness={0.92}
              transparent
              opacity={0.78}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
};

/** BoxGeometry with real-world meter UV scaling so brick, teak, and stucco never stretch */
const ScaledWallBox: React.FC<{
  width: number;
  height: number;
  depth: number;
  uScale: number;
  vScale: number;
  position?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
  material: THREE.Material;
}> = ({
  width,
  height,
  depth,
  uScale,
  vScale,
  position = [0, 0, 0],
  castShadow,
  receiveShadow,
  material,
}) => {
  const geo = useMemo(() => {
    const g = new THREE.BoxGeometry(width, height, depth);
    const uv = g.attributes.uv;
    const faceDims: Array<[number, number]> = [
      [depth, height], // +X
      [depth, height], // -X
      [width, depth],  // +Y
      [width, depth],  // -Y
      [width, height], // +Z
      [width, height], // -Z
    ];
    for (let f = 0; f < 6; f++) {
      const [fw, fh] = faceDims[f];
      for (let v = 0; v < 4; v++) {
        const idx = f * 4 + v;
        uv.setXY(idx, uv.getX(idx) * fw * uScale, uv.getY(idx) * fh * vScale);
      }
    }
    uv.needsUpdate = true;
    return g;
  }, [width, height, depth, uScale, vScale]);

  useEffect(() => {
    return () => {
      geo.dispose();
    };
  }, [geo]);

  return (
    <mesh
      geometry={geo}
      material={material}
      position={position}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  );
};

const WallSegment3D: React.FC<{
  wall: WallDef;
  baseY: number;
  wallMaterials: Record<'brick' | 'stucco' | 'teak-clad' | 'interior', THREE.MeshStandardMaterial>;
  teakPBR: PBRTextureSet;
  isCutaway: boolean;
  isEvening: boolean;
  trimStart?: number;
  trimEnd?: number;
}> = ({
  wall,
  baseY,
  wallMaterials,
  teakPBR,
  isCutaway,
  isEvening,
  trimStart = 0,
  trimEnd = 0,
}) => {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const fullLen = Math.hypot(dx, dz);
  const startOffset = Math.max(0, trimStart);
  const endLimit = Math.max(startOffset, fullLen - trimEnd);
  if (endLimit - startOffset < 0.01) return null;

  const angle = Math.atan2(dz, dx);
  const openings = [...(wall.openings ?? [])]
    .filter((op) => op.offset + op.width > startOffset + 0.01 && op.offset < endLimit - 0.01)
    .sort((a, b) => a.offset - b.offset);

  // Build horizontal solid segments & header/sill blocks around openings
  const solidSpans: Array<[number, number]> = [];
  let cursor = startOffset;
  for (const op of openings) {
    if (op.offset > cursor + 0.005) {
      solidSpans.push([cursor, Math.min(endLimit, op.offset)]);
    }
    cursor = Math.max(cursor, op.offset + op.width);
  }
  if (cursor < endLimit - 0.005) {
    solidSpans.push([cursor, endLimit]);
  }

  const wallMat = wallMaterials[wall.material];

  const teakProps = {
    map: teakPBR.map,
    normalMap: teakPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: teakPBR.roughnessMap,
    roughness: 0.56,
  };

  const isExteriorWall =
    wall.material === 'stucco' || wall.material === 'brick' || wall.material === 'teak-clad';

  // uw-rear-gable runs west-to-east (+X), pointing local -Z outdoors onto the Back Balcony;
  // flip its curtain offset to +Z so sheer curtains hang strictly inside u-gallery (z > -4.8).
  const curtainZOffset = (wall.id === 'uw-rear-gable' ? 1 : -1) * wall.thickness * 0.45;

  const uvScale =
    wall.material === 'brick'
      ? { u: 0.42, v: 0.42 }
      : wall.material === 'teak-clad'
        ? { u: 0.55, v: 0.45 }
        : { u: 0.35, v: 0.35 };

  return (
    <group position={[wall.x1, baseY, wall.z1]} rotation={[0, -angle, 0]}>
      {/* Full-height solid wall segments */}
      {solidSpans.map(([s, e], idx) => {
        const segW = e - s;
        if (segW < 0.01) return null;
        return (
          <group key={`seg-${idx}`} position={[s + segW / 2, 0, 0]}>
            <ScaledWallBox
              width={segW}
              height={wall.height}
              depth={wall.thickness}
              uScale={uvScale.u}
              vScale={uvScale.v}
              position={[0, wall.height / 2, 0]}
              material={wallMat}
              castShadow
              receiveShadow
            />
            {/* Architectural Skirting / Baseboard */}
            {!isExteriorWall && (
              <mesh position={[0, 0.055, 0]}>
                <boxGeometry args={[segW, 0.09, wall.thickness + 0.018]} />
                <meshStandardMaterial color="#e6dfd3" roughness={0.65} />
              </mesh>
            )}
            {/* Crisp Dark Cutaway Section Cap */}
            {isCutaway && (
              <mesh position={[0, wall.height + 0.008, 0]}>
                <boxGeometry args={[segW, 0.016, wall.thickness + 0.004]} />
                <meshStandardMaterial color="#27292e" roughness={0.7} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Openings: Sill, Header, Recessed Teak Frames, Glazing & Sheer Curtains */}
      {openings.map((op: OpeningDef) => {
        const cx = op.offset + op.width / 2;
        const headerH = Math.max(0, wall.height - (op.sillHeight + op.height));

        return (
          <group key={op.id} position={[cx, 0, 0]}>
            {/* Sill wall below window */}
            {op.sillHeight > 0.01 && (
              <group>
                <ScaledWallBox
                  width={op.width}
                  height={op.sillHeight}
                  depth={wall.thickness}
                  uScale={uvScale.u}
                  vScale={uvScale.v}
                  position={[0, op.sillHeight / 2, 0]}
                  material={wallMat}
                  castShadow
                  receiveShadow
                />
                {/* Stone/Teak Window Sill Lip (projects slightly to cast crisp shadow) */}
                <mesh position={[0, op.sillHeight + 0.012, 0]} castShadow receiveShadow>
                  <boxGeometry args={[op.width + 0.05, 0.032, wall.thickness + 0.06]} />
                  <meshStandardMaterial color="#d8d1c5" roughness={0.72} />
                </mesh>
              </group>
            )}

            {/* Header wall above opening */}
            {headerH > 0.01 && (
              <group>
                <ScaledWallBox
                  width={op.width}
                  height={headerH}
                  depth={wall.thickness}
                  uScale={uvScale.u}
                  vScale={uvScale.v}
                  position={[0, op.sillHeight + op.height + headerH / 2, 0]}
                  material={wallMat}
                  castShadow
                  receiveShadow
                />
                {isCutaway && (
                  <mesh position={[0, wall.height + 0.008, 0]}>
                    <boxGeometry args={[op.width, 0.016, wall.thickness + 0.004]} />
                    <meshStandardMaterial color="#27292e" roughness={0.7} />
                  </mesh>
                )}
              </group>
            )}

            {/* Window Trim, Double-Stepped Casement Sashes, Physical Glass & Curtains */}
            {op.type === 'window' && (
              <group position={[0, op.sillHeight + op.height / 2, 0]}>
                {/* Recessed Outer Teak Casing Frame */}
                <mesh position={[0, op.height / 2 - 0.032, 0]} castShadow receiveShadow>
                  <boxGeometry args={[op.width, 0.064, wall.thickness - 0.03]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[0, -op.height / 2 + 0.032, 0]} castShadow receiveShadow>
                  <boxGeometry args={[op.width, 0.064, wall.thickness - 0.03]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[-op.width / 2 + 0.032, 0, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.064, op.height, wall.thickness - 0.03]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[op.width / 2 - 0.032, 0, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.064, op.height, wall.thickness - 0.03]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>

                {/* Mullions & Inner Stepped Casement Sash Frames per Bay */}
                {(() => {
                  const bayCount = op.bays ?? (op.width >= 2.2 ? 3 : op.width >= 1.1 ? 2 : 1);
                  const mullions: number[] = [];
                  for (let b = 1; b < bayCount; b++) {
                    mullions.push(-op.width / 2 + (b / bayCount) * op.width);
                  }
                  const bayW = (op.width - 0.08) / bayCount;
                  const bayH = op.height - 0.08;
                  return (
                    <>
                      {mullions.map((mx, mIdx) => (
                        <mesh key={mIdx} position={[mx, 0, 0]} castShadow receiveShadow>
                          <boxGeometry args={[0.048, bayH, 0.085]} />
                          <meshStandardMaterial {...teakProps} />
                        </mesh>
                      ))}
                      {/* Inner Casement Sash Stiles & Latch Handles */}
                      {Array.from({ length: bayCount }).map((_, bIdx) => {
                        const bx = -op.width / 2 + 0.04 + (bIdx + 0.5) * bayW;
                        return (
                          <group key={`sash-${bIdx}`} position={[bx, 0, -0.014]}>
                            <mesh position={[0, bayH / 2 - 0.018, 0]} castShadow>
                              <boxGeometry args={[bayW - 0.01, 0.032, 0.042]} />
                              <meshStandardMaterial {...teakProps} />
                            </mesh>
                            <mesh position={[0, -bayH / 2 + 0.018, 0]} castShadow>
                              <boxGeometry args={[bayW - 0.01, 0.032, 0.042]} />
                              <meshStandardMaterial {...teakProps} />
                            </mesh>
                            <mesh position={[-bayW / 2 + 0.02, 0, 0]} castShadow>
                              <boxGeometry args={[0.03, bayH, 0.042]} />
                              <meshStandardMaterial {...teakProps} />
                            </mesh>
                            <mesh position={[bayW / 2 - 0.02, 0, 0]} castShadow>
                              <boxGeometry args={[0.03, bayH, 0.042]} />
                              <meshStandardMaterial {...teakProps} />
                            </mesh>
                            {/* Small dark anodized window casement handle */}
                            <mesh position={[bayW * 0.36, -0.06, 0.024]}>
                              <boxGeometry args={[0.016, 0.055, 0.016]} />
                              <meshStandardMaterial color="#1f2126" metalness={0.75} roughness={0.28} />
                            </mesh>
                          </group>
                        );
                      })}
                    </>
                  );
                })()}

                {/* Optional Horizontal Transom / Grille Bars */}
                {op.hasHorizontalBars &&
                  [-op.height * 0.2, op.height * 0.18].map((hy, hIdx) => (
                    <mesh key={`hbar-${hIdx}`} position={[0, hy, 0]} castShadow receiveShadow>
                      <boxGeometry args={[op.width - 0.06, 0.036, 0.072]} />
                      <meshStandardMaterial {...teakProps} />
                    </mesh>
                  ))}

                {/* Physical Reflective Architectural Glass (receives reveal & sunshade shadows + sky/cloud IBL) */}
                <mesh position={[0, 0, -0.012]} receiveShadow>
                  <boxGeometry args={[op.width - 0.08, op.height - 0.08, 0.018]} />
                  <meshPhysicalMaterial
                    color="#b7d2df"
                    transparent
                    opacity={0.44}
                    roughness={0.025}
                    metalness={0.06}
                    ior={1.52}
                    reflectivity={0.97}
                    envMapIntensity={1.85}
                    clearcoat={1}
                    clearcoatRoughness={0.02}
                    depthWrite={false}
                  />
                </mesh>

                {/* Soft Pleated Sheer Curtains behind large front/side windows */}
                {isExteriorWall && op.width >= 1.2 && (
                  <SheerCurtains
                    width={op.width}
                    height={op.height}
                    zOffset={curtainZOffset}
                    isEvening={isEvening}
                  />
                )}
              </group>
            )}

            {/* Multi-Panel Sliding Glass Doors */}
            {op.type === 'sliding-door' && (
              <group position={[0, op.height / 2, 0]}>
                <mesh position={[0, op.height / 2 - 0.032, 0]} castShadow>
                  <boxGeometry args={[op.width, 0.064, wall.thickness + 0.025]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[-op.width / 2 + 0.032, 0, 0]} castShadow>
                  <boxGeometry args={[0.064, op.height, wall.thickness + 0.025]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[op.width / 2 - 0.032, 0, 0]} castShadow>
                  <boxGeometry args={[0.064, op.height, wall.thickness + 0.025]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>

                {/* 3-Panel Teak Stiles & Physical Glass */}
                {[-op.width / 6, op.width / 6].map((mx, idx) => (
                  <mesh key={idx} position={[mx, 0, 0]} castShadow>
                    <boxGeometry args={[0.048, op.height - 0.06, 0.085]} />
                    <meshStandardMaterial {...teakProps} />
                  </mesh>
                ))}
                <mesh receiveShadow>
                  <boxGeometry args={[op.width - 0.08, op.height - 0.08, 0.02]} />
                  <meshPhysicalMaterial
                    color="#d8ecf5"
                    transparent
                    opacity={0.36}
                    roughness={0.03}
                    metalness={0.06}
                    ior={1.52}
                    reflectivity={0.96}
                    envMapIntensity={1.75}
                    clearcoat={1}
                    clearcoatRoughness={0.03}
                    depthWrite={false}
                  />
                </mesh>
                <SheerCurtains
                  width={op.width}
                  height={op.height}
                  zOffset={curtainZOffset}
                  isEvening={isEvening}
                />
              </group>
            )}

            {/* Doors & Architectural Main Entry Pivot Door */}
            {op.type === 'door' && (
              <group position={[0, op.height / 2, 0]}>
                <mesh position={[0, op.height / 2 - 0.032, 0]} castShadow>
                  <boxGeometry args={[op.width, 0.064, wall.thickness + 0.025]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[-op.width / 2 + 0.03, 0, 0]} castShadow>
                  <boxGeometry args={[0.06, op.height, wall.thickness + 0.025]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>
                <mesh position={[op.width / 2 - 0.03, 0, 0]} castShadow>
                  <boxGeometry args={[0.06, op.height, wall.thickness + 0.025]} />
                  <meshStandardMaterial {...teakProps} />
                </mesh>

                {op.isMainEntry ? (
                  <>
                    {/* Vertical teak divider stile separating pivot leaf from sidelight */}
                    <mesh position={[op.width * 0.175, 0, 0]} castShadow receiveShadow>
                      <boxGeometry args={[0.05, op.height - 0.06, wall.thickness + 0.01]} />
                      <meshStandardMaterial {...teakProps} />
                    </mesh>
                    {/* Glazed Sidelight (flush between divider stile and right jamb, zero leaf overlap) */}
                    <mesh position={[op.width * 0.325, 0, 0]}>
                      <boxGeometry args={[op.width * 0.27, op.height - 0.08, 0.022]} />
                      <meshPhysicalMaterial
                        color="#d8ecf5"
                        transparent
                        opacity={0.36}
                        roughness={0.05}
                        clearcoat={1}
                        depthWrite={false}
                      />
                    </mesh>
                    {/* Tall Solid Teak Pivot Door Leaf (swings to match swingSide convention) */}
                    <group
                      position={[-op.width * 0.42, 0, 0]}
                      rotation={[0, -(op.swingSide ?? 1) * (isCutaway ? 0.35 : 0.04), 0]}
                    >
                      <mesh position={[op.width * 0.27, 0, 0]} castShadow receiveShadow>
                        <boxGeometry args={[op.width * 0.61, op.height - 0.05, 0.065]} />
                        <meshStandardMaterial {...teakProps} />
                      </mesh>
                      {/* Matte Black Long Architectural Pull Handle */}
                      <mesh position={[op.width * 0.51, 0, 0.052]}>
                        <cylinderGeometry args={[0.013, 0.013, 1.05, 10]} />
                        <meshStandardMaterial color="#18181b" metalness={0.75} roughness={0.28} />
                      </mesh>
                      <mesh position={[op.width * 0.51, 0, -0.052]}>
                        <cylinderGeometry args={[0.013, 0.013, 1.05, 10]} />
                        <meshStandardMaterial color="#18181b" metalness={0.75} roughness={0.28} />
                      </mesh>
                    </group>
                  </>
                ) : op.isHalfGlazed ? (
                  <group
                    position={[(op.swingDir ?? 1) * (-op.width / 2 + 0.04), 0, 0]}
                    rotation={[
                      0,
                      -(op.swingSide ?? 1) * (op.swingDir ?? 1) * (isCutaway ? 0.55 : 0.02),
                      0,
                    ]}
                  >
                    {(() => {
                      const dir = op.swingDir ?? 1;
                      const leafW = op.width - 0.06;
                      const leafH = op.height - 0.06;
                      const cxLeaf = dir * (op.width / 2 - 0.04);
                      return (
                        <group position={[cxLeaf, 0, 0]}>
                          {/* Bottom raised wood panel */}
                          <mesh position={[0, -leafH * 0.25, 0]} castShadow receiveShadow>
                            <boxGeometry args={[leafW, leafH * 0.48, 0.05]} />
                            <meshStandardMaterial {...teakProps} />
                          </mesh>
                          {/* Top perimeter stiles & center cross muntin */}
                          <mesh position={[0, leafH * 0.46, 0]} castShadow>
                            <boxGeometry args={[leafW, 0.075, 0.05]} />
                            <meshStandardMaterial {...teakProps} />
                          </mesh>
                          <mesh position={[-leafW / 2 + 0.04, leafH * 0.22, 0]} castShadow>
                            <boxGeometry args={[0.08, leafH * 0.48, 0.05]} />
                            <meshStandardMaterial {...teakProps} />
                          </mesh>
                          <mesh position={[leafW / 2 - 0.04, leafH * 0.22, 0]} castShadow>
                            <boxGeometry args={[0.08, leafH * 0.48, 0.05]} />
                            <meshStandardMaterial {...teakProps} />
                          </mesh>
                          <mesh position={[0, leafH * 0.22, 0]} castShadow>
                            <boxGeometry args={[0.04, leafH * 0.46, 0.045]} />
                            <meshStandardMaterial {...teakProps} />
                          </mesh>
                          <mesh position={[0, leafH * 0.22, 0]} castShadow>
                            <boxGeometry args={[leafW - 0.1, 0.04, 0.045]} />
                            <meshStandardMaterial {...teakProps} />
                          </mesh>
                          {/* Glazed top panes */}
                          <mesh position={[0, leafH * 0.22, 0]}>
                            <boxGeometry args={[leafW - 0.14, leafH * 0.44, 0.016]} />
                            <meshPhysicalMaterial
                              color="#d8ecf5"
                              transparent
                              opacity={0.36}
                              roughness={0.04}
                              clearcoat={1}
                              depthWrite={false}
                            />
                          </mesh>
                          {/* Lever handle */}
                          <mesh position={[dir * (leafW * 0.36), -0.04, 0.04]}>
                            <boxGeometry args={[0.11, 0.022, 0.032]} />
                            <meshStandardMaterial color="#18181b" metalness={0.7} roughness={0.3} />
                          </mesh>
                        </group>
                      );
                    })()}
                  </group>
                ) : (
                  <group
                    position={[(op.swingDir ?? 1) * (-op.width / 2 + 0.04), 0, 0]}
                    rotation={[
                      0,
                      -(op.swingSide ?? 1) *
                        (op.swingDir ?? 1) *
                        (op.isSolidWood ? (isCutaway ? 0.45 : 0.02) : 0.72),
                      0,
                    ]}
                  >
                    <mesh position={[(op.swingDir ?? 1) * (op.width / 2 - 0.04), 0, 0]} castShadow>
                      <boxGeometry args={[op.width - 0.06, op.height - 0.06, 0.05]} />
                      <meshStandardMaterial {...teakProps} />
                    </mesh>
                    {/* Matte-black Lever / Vertical Handle */}
                    <mesh position={[(op.swingDir ?? 1) * (op.width - 0.14), -0.05, 0.04]}>
                      <boxGeometry args={op.isSolidWood ? [0.025, 0.36, 0.03] : [0.12, 0.022, 0.03]} />
                      <meshStandardMaterial color="#18181b" metalness={0.7} roughness={0.3} />
                    </mesh>
                    {op.isSolidWood && (
                      <mesh position={[(op.swingDir ?? 1) * (op.width - 0.14), -0.05, -0.04]}>
                        <boxGeometry args={[0.025, 0.36, 0.03]} />
                        <meshStandardMaterial color="#18181b" metalness={0.7} roughness={0.3} />
                      </mesh>
                    )}
                  </group>
                )}
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
};

export const BuildingStructure: React.FC<BuildingStructureProps> = ({
  visibleFloors,
  showRoofAndShell,
  isCutaway,
  isEvening,
}) => {
  const brickPBR = useMemo(() => getBrickTextures(), []);
  const stuccoPBR = useMemo(() => getStuccoTextures(), []);
  const teakPBR = useMemo(() => getTeakTextures(), []);
  const woodPBR = useMemo(() => getWoodFloorTextures(), []);
  const terrazzoPBR = useMemo(() => getTerrazzoTextures(), []);
  const terracottaPBR = useMemo(() => getTerracottaTileTextures(), []);

  const wallMaterials = useMemo(() => {
    const brick = new THREE.MeshStandardMaterial({
      map: brickPBR.map,
      normalMap: brickPBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: brickPBR.roughnessMap,
      roughness: 0.85,
    });
    patchBrickMaterial(brick);

    const stucco = new THREE.MeshStandardMaterial({
      map: stuccoPBR.map,
      normalMap: stuccoPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: stuccoPBR.roughnessMap,
      roughness: 0.88,
    });
    patchStuccoMaterial(stucco);

    const teakClad = new THREE.MeshStandardMaterial({
      map: teakPBR.map,
      normalMap: teakPBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: teakPBR.roughnessMap,
      roughness: 0.56,
    });

    const interior = new THREE.MeshStandardMaterial({
      color: '#f2eee6',
      normalMap: stuccoPBR.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.84,
    });

    return { brick, stucco, 'teak-clad': teakClad, interior };
  }, [brickPBR, stuccoPBR, teakPBR]);

  useEffect(() => {
    return () => {
      wallMaterials.brick.dispose();
      wallMaterials.stucco.dispose();
      wallMaterials['teak-clad'].dispose();
      wallMaterials.interior.dispose();
    };
  }, [wallMaterials]);

  // Curved upper-right structural slab & Bedroom 3 wood floor matching r=1.15 brick corners
  const { curvedRightSlabGeo, curvedBed3FloorGeo } = useMemo(() => {
    const r = 1.15;

    const slabShape = new THREE.Shape();
    slabShape.moveTo(5.2, -6.6);
    slabShape.lineTo(9.85, -6.6);
    slabShape.absarc(9.85, -5.45, r, -Math.PI / 2, 0, false);
    slabShape.lineTo(11.0, 3.85);
    slabShape.absarc(9.85, 3.85, r, 0, Math.PI / 2, false);
    slabShape.lineTo(5.2, 5.0);
    slabShape.closePath();

    const rightSlab = new THREE.ExtrudeGeometry(slabShape, {
      depth: HOUSE_META.slabThickness,
      bevelEnabled: false,
      curveSegments: 18,
    });

    const bed3Shape = new THREE.Shape();
    bed3Shape.moveTo(5.2, -3.6);
    bed3Shape.lineTo(7.6, -3.6);
    bed3Shape.lineTo(7.6, -6.6);
    bed3Shape.lineTo(9.85, -6.6);
    bed3Shape.absarc(9.85, -5.45, r, -Math.PI / 2, 0, false);
    bed3Shape.lineTo(11.0, 3.85);
    bed3Shape.absarc(9.85, 3.85, r, 0, Math.PI / 2, false);
    bed3Shape.lineTo(5.2, 5.0);
    bed3Shape.closePath();

    const bed3Floor = new THREE.ExtrudeGeometry(bed3Shape, {
      depth: 0.04,
      bevelEnabled: false,
      curveSegments: 18,
    });
    const pos = bed3Floor.attributes.position;
    const uv = bed3Floor.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) - 5.2) / 5.8, (pos.getY(i) + 6.6) / 11.6);
    }
    uv.needsUpdate = true;

    return { curvedRightSlabGeo: rightSlab, curvedBed3FloorGeo: bed3Floor };
  }, []);

  useEffect(() => {
    return () => {
      curvedRightSlabGeo.dispose();
      curvedBed3FloorGeo.dispose();
    };
  }, [curvedRightSlabGeo, curvedBed3FloorGeo]);

  const showGround = visibleFloors.includes('ground');
  const showUpper = visibleFloors.includes('upper');

  const getFloorMaterialProps = (mat: string) => {
    switch (mat) {
      case 'wood':
        return {
          map: woodPBR.map,
          normalMap: woodPBR.normalMap,
          normalScale: new THREE.Vector2(0.7, 0.7),
          roughnessMap: woodPBR.roughnessMap,
          roughness: 0.62,
        };
      case 'terrazzo':
        return {
          map: terrazzoPBR.map,
          normalMap: terrazzoPBR.normalMap,
          normalScale: new THREE.Vector2(0.4, 0.4),
          roughnessMap: terrazzoPBR.roughnessMap,
          roughness: 0.38,
        };
      case 'terracotta':
        return {
          map: terracottaPBR.map,
          normalMap: terracottaPBR.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: terracottaPBR.roughnessMap,
          roughness: 0.52,
        };
      case 'tile':
        return { color: '#e5e2db', roughness: 0.34 };
      case 'deck':
        return {
          map: teakPBR.map,
          normalMap: teakPBR.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: teakPBR.roughnessMap,
          roughness: 0.68,
        };
      case 'paver':
      default:
        return { color: '#c8c3b8', roughness: 0.88 };
    }
  };

  return (
    <group>
      {/* ================= GROUND FLOOR ================= */}
      {showGround && (
        <group>
          {/* Ground Floor Base Slabs covering stairwell/hallway gaps strictly inside exterior walls */}
          <mesh position={[2.9, 0.025, 1.8]} receiveShadow>
            <boxGeometry args={[4.6, 0.05, 13.2]} />
            <meshStandardMaterial color="#e5dfd5" roughness={0.78} />
          </mesh>
          <mesh position={[6.5, 0.025, 0.8]} receiveShadow>
            <boxGeometry args={[2.6, 0.05, 11.6]} />
            <meshStandardMaterial color="#e5dfd5" roughness={0.78} />
          </mesh>
          <mesh position={[9.6, 0.025, 0.8]} receiveShadow>
            <boxGeometry args={[3.6, 0.05, 11.6]} />
            <meshStandardMaterial color="#e5dfd5" roughness={0.78} />
          </mesh>

          {/* Ground Floor Rooms */}
          {ROOMS.filter((r) => r.floor === 'ground' && r.floorMaterial !== 'paver').map((r) => {
            const isPorch = r.id === 'g-deck';
            const h = 0.06;
            const yCenter = isPorch ? 0.01 : h / 2;
            return (
              <mesh
                key={r.id}
                position={[r.x + r.width / 2, yCenter, r.z + r.depth / 2]}
                receiveShadow
                castShadow={isPorch}
              >
                <boxGeometry args={[r.width, h, r.depth]} />
                <meshStandardMaterial {...getFloorMaterialProps(r.floorMaterial)} />
              </mesh>
            );
          })}

          {/* Honed Concrete Entry Porch Plinth & Step */}
          <mesh position={[6.15, 0.045, 6.96]} receiveShadow castShadow>
            <boxGeometry args={[2.1, 0.09, 0.78]} />
            <meshStandardMaterial color="#d8d2c6" roughness={0.78} />
          </mesh>

          {/* Ground Walls */}
          {WALLS.filter((w) => w.floor === 'ground').map((w) => (
            <WallSegment3D
              key={w.id}
              wall={w}
              baseY={0}
              wallMaterials={wallMaterials}
              teakPBR={teakPBR}
              isCutaway={isCutaway}
              isEvening={isEvening}
            />
          ))}

          {/* Floating Teak Staircase with Double Steel Stringers & Glass Balustrade */}
          {STAIRS.filter((s) => s.floor === 'ground').map((s) => {
            const stepH = HOUSE_META.upperElevation / s.steps;
            const stepD = s.depth / s.steps;
            const maxSteps = isCutaway && !showUpper ? s.steps - 2 : s.steps;
            const topY = maxSteps * stepH;
            const runDepth = (maxSteps / s.steps) * s.depth;
            const stringerLen = Math.hypot(topY, runDepth);
            const pitch = Math.atan2(topY, runDepth);
            const zCenter = s.z + s.depth - runDepth / 2;
            // Wall-mounted handrail only along solid gw-int-stair wall (z=-0.8..1.96), keeping gw-stair-open (z=2.0..3.2) & steps 1-3 clear
            const railZStart = 1.96;
            const railZEnd = s.z;
            const railRun = railZStart - railZEnd;
            const railYStart = ((s.z + s.depth - railZStart) / s.depth) * HOUSE_META.upperElevation;
            const railRise = HOUSE_META.upperElevation - railYStart;
            const railLen = Math.hypot(railRun, railRise);
            const railZCenter = (railZStart + railZEnd) / 2;
            const railYCenter = (railYStart + HOUSE_META.upperElevation) / 2 + 0.9;
            return (
              <group key={s.id}>
                {Array.from({ length: maxSteps }).map((_, idx) => (
                  <mesh
                    key={idx}
                    position={[
                      s.x + s.width / 2,
                      (idx + 0.5) * stepH,
                      s.z + s.depth - (idx + 0.5) * stepD,
                    ]}
                    castShadow
                    receiveShadow
                  >
                    <boxGeometry args={[s.width - 0.24, 0.065, stepD + 0.05]} />
                    <meshStandardMaterial
                      map={teakPBR.map}
                      bumpMap={teakPBR.bumpMap}
                      bumpScale={0.014}
                      roughness={0.6}
                    />
                  </mesh>
                ))}
                {/* Double Matte-Black Steel Stringers */}
                {[s.x + 0.25, s.x + s.width - 0.25].map((sx, idx) => (
                  <mesh
                    key={idx}
                    position={[sx, topY / 2 - 0.06, zCenter]}
                    rotation={[pitch, 0, 0]}
                    castShadow
                  >
                    <boxGeometry args={[0.06, 0.14, stringerLen]} />
                    <meshStandardMaterial color="#1f2126" metalness={0.6} roughness={0.35} />
                  </mesh>
                ))}
                {/* Teak Wall-Side Handrail along solid gw-int-stair (clear of gw-stair-open) */}
                {!(isCutaway && !showUpper) && (
                  <group>
                    <mesh
                      position={[s.x + s.width - 0.14, railYCenter, railZCenter]}
                      rotation={[pitch, 0, 0]}
                      castShadow
                    >
                      <boxGeometry args={[0.05, 0.04, railLen]} />
                      <meshStandardMaterial map={teakPBR.map} roughness={0.55} />
                    </mesh>
                    {[1.65, 0.55, -0.55].map((bz, bIdx) => {
                      const by = ((s.z + s.depth - bz) / s.depth) * HOUSE_META.upperElevation + 0.87;
                      return (
                        <mesh key={bIdx} position={[s.x + s.width - 0.1, by, bz]}>
                          <boxGeometry args={[0.07, 0.025, 0.025]} />
                          <meshStandardMaterial color="#1f2126" metalness={0.65} roughness={0.35} />
                        </mesh>
                      );
                    })}
                  </group>
                )}
              </group>
            );
          })}

          {/* Warm Interior Lighting (Ground) */}
          <pointLight
            position={[3.0, 2.75, 6.6]}
            intensity={isEvening ? 6.5 : 1.6}
            distance={8.5}
            color="#ffd59e"
          />
          <pointLight
            position={[5.8, 2.75, 5.2]}
            intensity={isEvening ? 6.0 : 1.8}
            distance={8.5}
            color="#ffd8a6"
          />
          <pointLight
            position={[9.4, 2.75, 5.4]}
            intensity={isEvening ? 5.0 : 1.5}
            distance={7.0}
            color="#ffd59e"
          />
          <pointLight
            position={[5.4, 2.75, -1.8]}
            intensity={isEvening ? 5.5 : 1.6}
            distance={9.0}
            color="#ffd8a6"
          />
        </group>
      )}

      {/* ================= UPPER FLOOR ================= */}
      {showUpper && (
        <group>
          {/* Upper Floor Structural Slab (matches deep rectangular 15.5m footprint, keeping stairwell void open) */}
          <mesh position={[2.9, HOUSE_META.upperElevation - 0.11, 5.5]} castShadow receiveShadow>
            <boxGeometry args={[4.6, 0.22, 5.8]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          {/* Arch Balcony structural soffit/slab (y=3.10..3.32 under u-balcony z=8.4..9.2) */}
          {showRoofAndShell ? (
            <>
              <mesh position={[2.9, HOUSE_META.upperElevation - 0.11, 8.71]} castShadow receiveShadow>
                <boxGeometry args={[4.16, 0.22, 0.62]} />
                <meshStandardMaterial color="#eae4da" roughness={0.85} />
              </mesh>
              <mesh position={[2.9, HOUSE_META.upperElevation - 0.11, 9.11]} castShadow receiveShadow>
                <boxGeometry args={[2.8, 0.22, 0.18]} />
                <meshStandardMaterial color="#eae4da" roughness={0.85} />
              </mesh>
            </>
          ) : (
            <mesh position={[2.9, HOUSE_META.upperElevation - 0.11, 8.8]} castShadow receiveShadow>
              <boxGeometry args={[4.16, 0.22, 0.8]} />
              <meshStandardMaterial color="#eae4da" roughness={0.85} />
            </mesh>
          )}
          <mesh position={[3.8, HOUSE_META.upperElevation - 0.11, -1.1]} castShadow receiveShadow>
            <boxGeometry args={[2.8, 0.22, 7.4]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          {/* Back Balcony, Gallery West & Cantilevered Left Bay Slab (cut cleanly around stairwell void x=0.6..2.4, z=-0.8..2.6) */}
          <mesh position={[2.9, HOUSE_META.upperElevation - 0.11, -5.65]} castShadow receiveShadow>
            <boxGeometry args={[4.6, 0.22, 1.7]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          <mesh position={[1.5, HOUSE_META.upperElevation - 0.11, -3.9]} castShadow receiveShadow>
            <boxGeometry args={[1.8, 0.22, 1.8]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          <mesh position={[1.425, HOUSE_META.upperElevation - 0.11, -1.9]} castShadow receiveShadow>
            <boxGeometry args={[1.95, 0.22, 2.2]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          <mesh position={[0.525, HOUSE_META.upperElevation - 0.11, 0.9]} castShadow receiveShadow>
            <boxGeometry args={[0.15, 0.22, 3.4]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          {/* Upper Terrace structural soffit/slab (y=3.10..3.32, nested inside parapets & above carport canopy) */}
          <mesh
            position={[showRoofAndShell ? 8.09 : 8.1, HOUSE_META.upperElevation - 0.11, 7.4]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[showRoofAndShell ? 5.78 : 5.8, 0.22, 1.6]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>
          {/* Upper Right Wing Slab (clipped at r=1.15 curved brick corners when shell is active) */}
          {showRoofAndShell ? (
            <mesh
              geometry={curvedRightSlabGeo}
              position={[0, HOUSE_META.upperElevation - HOUSE_META.slabThickness, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial color="#eae4da" roughness={0.85} />
            </mesh>
          ) : (
            <mesh position={[8.1, HOUSE_META.upperElevation - 0.11, 0.8]} castShadow receiveShadow>
              <boxGeometry args={[5.8, 0.22, 11.6]} />
              <meshStandardMaterial color="#eae4da" roughness={0.85} />
            </mesh>
          )}
          {/* Ground-east setback ceiling cap (x=11.11..11.41, clear of uw-right-east x<=11.11) */}
          <mesh position={[11.26, HOUSE_META.upperElevation - 0.11, 0.8]} castShadow receiveShadow>
            <boxGeometry args={[0.3, 0.22, 11.6]} />
            <meshStandardMaterial color="#eae4da" roughness={0.85} />
          </mesh>

          {/* Upper Floor Room Surfaces (split u-bed3 cleanly around u-bath-shared so tile & wood never z-fight) */}
          {ROOMS.filter((r) => r.floor === 'upper').map((r) => {
            if (r.id === 'u-balcony') {
              return (
                <mesh
                  key={r.id}
                  position={[2.9, HOUSE_META.upperElevation + 0.02, 8.7]}
                  receiveShadow
                >
                  <boxGeometry args={[4.16, 0.04, 1.0]} />
                  <meshStandardMaterial {...getFloorMaterialProps(r.floorMaterial)} />
                </mesh>
              );
            }
            if (r.id === 'u-bed3') {
              if (showRoofAndShell) {
                return (
                  <mesh
                    key={r.id}
                    geometry={curvedBed3FloorGeo}
                    position={[0, HOUSE_META.upperElevation, 0]}
                    rotation={[-Math.PI / 2, 0, 0]}
                    receiveShadow
                  >
                    <meshStandardMaterial {...getFloorMaterialProps(r.floorMaterial)} />
                  </mesh>
                );
              }
              return (
                <React.Fragment key={r.id}>
                  <mesh
                    position={[8.1, HOUSE_META.upperElevation + 0.02, -0.7]}
                    receiveShadow
                  >
                    <boxGeometry args={[5.8, 0.04, 8.6]} />
                    <meshStandardMaterial {...getFloorMaterialProps(r.floorMaterial)} />
                  </mesh>
                  <mesh
                    position={[9.3, HOUSE_META.upperElevation + 0.02, 5.1]}
                    receiveShadow
                  >
                    <boxGeometry args={[3.4, 0.04, 3.0]} />
                    <meshStandardMaterial {...getFloorMaterialProps(r.floorMaterial)} />
                  </mesh>
                </React.Fragment>
              );
            }
            return (
              <mesh
                key={r.id}
                position={[r.x + r.width / 2, HOUSE_META.upperElevation + 0.02, r.z + r.depth / 2]}
                receiveShadow
              >
                <boxGeometry args={[r.width, 0.04, r.depth]} />
                <meshStandardMaterial {...getFloorMaterialProps(r.floorMaterial)} />
              </mesh>
            );
          })}

          {/* Upper Stairwell Void Trim, Glass/Metal Guardrail & Upper Descending Flight (stair-upper-void) */}
          {STAIRS.filter((s) => s.floor === 'upper').map((s) => {
            const totalSteps = 14;
            const stepH = HOUSE_META.upperElevation / totalSteps;
            const stepD = s.depth / totalSteps;
            const startStepIdx = totalSteps - s.steps;
            const botY = startStepIdx * stepH;
            const runDepth = (s.steps / totalSteps) * s.depth;
            const riseHeight = HOUSE_META.upperElevation - botY;
            const stringerLen = Math.hypot(riseHeight, runDepth);
            const pitch = Math.atan2(riseHeight, runDepth);
            const zCenter = s.z + runDepth / 2;
            const guardrailX = s.x + s.width - 0.05;
            return (
              <group key={s.id}>
                {/* Teak Floor-Opening Fascia / Nosing Trim around the 4 void edges */}
                <mesh
                  position={[s.x + s.width / 2, HOUSE_META.upperElevation - 0.09, s.z - 0.015]}
                  receiveShadow
                >
                  <boxGeometry args={[s.width, 0.24, 0.03]} />
                  <meshStandardMaterial map={teakPBR.map} roughness={0.55} />
                </mesh>
                <mesh
                  position={[s.x + s.width - 0.01, HOUSE_META.upperElevation - 0.1, s.z + s.depth / 2]}
                  receiveShadow
                >
                  <boxGeometry args={[0.03, 0.24, s.depth + 0.04]} />
                  <meshStandardMaterial map={teakPBR.map} roughness={0.55} />
                </mesh>
                <mesh
                  position={[s.x + s.width / 2, HOUSE_META.upperElevation - 0.1, s.z + s.depth - 0.01]}
                  receiveShadow
                >
                  <boxGeometry args={[s.width, 0.24, 0.03]} />
                  <meshStandardMaterial map={teakPBR.map} roughness={0.55} />
                </mesh>
                <mesh
                  position={[s.x + 0.01, HOUSE_META.upperElevation - 0.1, s.z + s.depth / 2]}
                  receiveShadow
                >
                  <boxGeometry args={[0.03, 0.24, s.depth + 0.04]} />
                  <meshStandardMaterial map={teakPBR.map} roughness={0.55} />
                </mesh>

                {/* Glass & Metal Guardrail along east void edge (x=2.35, z=-0.8..2.6), leaving north landing entry clear */}
                <group>
                  <mesh position={[guardrailX, HOUSE_META.upperElevation + 0.46, s.z + s.depth / 2]}>
                    <boxGeometry args={[0.018, 0.88, s.depth - 0.08]} />
                    <meshPhysicalMaterial
                      color="#d8ecf5"
                      transparent
                      opacity={0.3}
                      roughness={0.05}
                      clearcoat={1}
                      depthWrite={false}
                    />
                  </mesh>
                  <mesh
                    position={[guardrailX, HOUSE_META.upperElevation + 0.94, s.z + s.depth / 2]}
                    castShadow
                  >
                    <boxGeometry args={[0.05, 0.04, s.depth - 0.04]} />
                    <meshStandardMaterial map={teakPBR.map} roughness={0.55} />
                  </mesh>
                  {[s.z + 0.04, s.z + s.depth / 2, s.z + s.depth - 0.06].map((pz, pIdx) => (
                    <mesh
                      key={pIdx}
                      position={[guardrailX, HOUSE_META.upperElevation + 0.47, pz]}
                      castShadow
                    >
                      <boxGeometry args={[0.035, 0.94, 0.035]} />
                      <meshStandardMaterial color="#1f2126" metalness={0.65} roughness={0.35} />
                    </mesh>
                  ))}
                </group>

                {/* Render top descending steps in Upper Cutaway when Ground floor is hidden */}
                {!showGround && (
                  <group>
                    {Array.from({ length: s.steps }).map((_, offsetIdx) => {
                      const idx = startStepIdx + offsetIdx;
                      return (
                        <mesh
                          key={idx}
                          position={[
                            s.x + s.width / 2,
                            (idx + 0.5) * stepH,
                            s.z + s.depth - (idx + 0.5) * stepD,
                          ]}
                          castShadow
                          receiveShadow
                        >
                          <boxGeometry args={[s.width - 0.24, 0.065, stepD + 0.05]} />
                          <meshStandardMaterial
                            map={teakPBR.map}
                            bumpMap={teakPBR.bumpMap}
                            bumpScale={0.014}
                            roughness={0.6}
                          />
                        </mesh>
                      );
                    })}
                    {[s.x + 0.25, s.x + s.width - 0.25].map((sx, idx) => (
                      <mesh
                        key={idx}
                        position={[sx, (botY + HOUSE_META.upperElevation) / 2 - 0.06, zCenter]}
                        rotation={[pitch, 0, 0]}
                        castShadow
                      >
                        <boxGeometry args={[0.06, 0.14, stringerLen]} />
                        <meshStandardMaterial color="#1f2126" metalness={0.6} roughness={0.35} />
                      </mesh>
                    ))}
                  </group>
                )}
              </group>
            );
          })}

          {/* Upper Walls (Trimming front-right & back-right corners seamlessly when curved brick shell is active) */}
          {WALLS.filter((w) => w.floor === 'upper').map((w) => (
            <WallSegment3D
              key={w.id}
              wall={w}
              baseY={HOUSE_META.upperElevation}
              wallMaterials={wallMaterials}
              teakPBR={teakPBR}
              isCutaway={isCutaway}
              isEvening={isEvening}
              trimStart={showRoofAndShell ? (w.trimStart3D ?? 0) : 0}
              trimEnd={showRoofAndShell ? (w.trimEnd3D ?? 0) : 0}
            />
          ))}

          {/* Upper-Left Ceiling Slab (closes Master Suite & Gallery cleanly in Interior/Exterior views, leaving Back Balcony open) */}
          {showRoofAndShell && (
            <mesh position={[2.9, HOUSE_META.upperElevation + HOUSE_META.upperHeight + 0.02, 1.7]} receiveShadow>
              <boxGeometry args={[4.6, 0.08, 13.0]} />
              <meshStandardMaterial color="#f3efe8" roughness={0.88} />
            </mesh>
          )}

          {/* Framed Minimalist Architectural Artwork mounted flat on Master Suite east wall */}
          <group position={[5.1, HOUSE_META.upperElevation + 1.65, 6.75]} rotation={[0, -Math.PI / 2, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.92, 0.72, 0.035]} />
              <meshStandardMaterial color="#3b281c" roughness={0.55} />
            </mesh>
            <mesh position={[0, 0, 0.02]}>
              <planeGeometry args={[0.8, 0.6]} />
              <meshStandardMaterial color="#f5efe6" roughness={0.9} />
            </mesh>
            <mesh position={[-0.12, 0.05, 0.024]}>
              <circleGeometry args={[0.14, 28]} />
              <meshStandardMaterial color="#c46d45" roughness={0.82} />
            </mesh>
            <mesh position={[0.15, -0.06, 0.024]}>
              <planeGeometry args={[0.22, 0.24]} />
              <meshStandardMaterial color="#4c6b53" roughness={0.82} />
            </mesh>
          </group>

          {/* Warm Interior Lighting (Upper) */}
          <pointLight
            position={[2.9, HOUSE_META.upperElevation + 2.45, 6.4]}
            intensity={isEvening ? 6.0 : 1.8}
            distance={8}
            color="#ffd59e"
          />
          <pointLight
            position={[3.4, HOUSE_META.upperElevation + 2.45, -1.6]}
            intensity={isEvening ? 5.5 : 1.8}
            distance={8.0}
            color="#ffd8a6"
          />
          <pointLight
            position={[4.0, HOUSE_META.upperElevation + 2.45, 0.9]}
            intensity={isEvening ? 4.5 : 1.6}
            distance={5.5}
            color="#ffd8a6"
          />
          <pointLight
            position={[6.4, HOUSE_META.upperElevation + 2.45, 5.1]}
            intensity={isEvening ? 5.5 : 2.0}
            distance={6.0}
            color="#ffe0b5"
          />
          <pointLight
            position={[8.4, HOUSE_META.upperElevation + 2.45, 4.4]}
            intensity={isEvening ? 5.5 : 1.6}
            distance={8.5}
            color="#ffd59e"
          />
          <pointLight
            position={[8.3, HOUSE_META.upperElevation + 2.45, -1.2]}
            intensity={isEvening ? 6.0 : 1.8}
            distance={9.0}
            color="#ffd59e"
          />
        </group>
      )}
    </group>
  );
};
