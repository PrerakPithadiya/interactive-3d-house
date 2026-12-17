import React, { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { SoftShadows } from '@react-three/drei';
import * as THREE from 'three';
import { HOUSE_META, type FloorId, type ViewMode } from '../data/houseModel';
import { BuildingStructure } from './three/BuildingStructure';
import { CameraRig, type ExteriorAngle, type Layer3D, type WalkInput } from './three/CameraRig';
import { ExteriorArchitecture } from './three/ExteriorArchitecture';
import { BuildingStructureFurniture } from './three/Furniture3D';
import { SceneEnvironment } from './three/SceneEnvironment';

interface HouseScene3DProps {
  mode: ViewMode;
  view3dLayer: Layer3D;
  exteriorAngle: ExteriorAngle;
  showFurniture: boolean;
  showFog: boolean;
  timeOfDay: number; // 6..22 hours
  activePresetId: string;
  zoom: number;
  onZoomChange?: (zoom: number) => void;
  walkInputRef: React.MutableRefObject<WalkInput>;
}

export const HouseScene3D: React.FC<HouseScene3DProps> = ({
  mode,
  view3dLayer,
  exteriorAngle,
  showFurniture,
  showFog,
  timeOfDay,
  activePresetId,
  zoom,
  onZoomChange,
  walkInputRef,
}) => {
  const isEvening = timeOfDay >= 17.5 || timeOfDay <= 6.5;
  const isNight = timeOfDay >= 19.3 || timeOfDay <= 6.2;
  const isCutaway = mode === '3d' && view3dLayer !== 'full';

  const lighting = useMemo(() => {
    const normalized = (timeOfDay - 6) / 14;
    const angle = Math.max(0.08, Math.sin(Math.min(1, Math.max(0, normalized)) * Math.PI));
    const sunX = (normalized - 0.5) * 28;
    const sunY = 3.5 + angle * 19;
    const sunZ = 11 + (1 - angle) * 6;

    let skyColor = '#cde0f2';
    let sunColor = '#fff6e4';
    let sunIntensity = 2.35;
    let ambientIntensity = 0.42;
    let hemiIntensity = 0.55;

    if (isCutaway) {
      skyColor = timeOfDay >= 18.5 ? '#262b36' : '#efede8';
      sunIntensity = 1.9;
      ambientIntensity = 0.48;
    } else if (isNight) {
      skyColor = '#141b2b';
      sunColor = '#91abe6';
      sunIntensity = 0.55;
      ambientIntensity = 0.25;
      hemiIntensity = 0.3;
    } else if (timeOfDay >= 17.2) {
      skyColor = '#deb08e';
      sunColor = '#ffba73';
      sunIntensity = 1.85;
      ambientIntensity = 0.36;
      hemiIntensity = 0.45;
    }

    return {
      sunPos: [sunX, sunY, sunZ] as [number, number, number],
      skyColor,
      sunColor,
      sunIntensity,
      ambientIntensity,
      hemiIntensity,
    };
  }, [timeOfDay, isCutaway, isNight]);

  const visibleFloors: FloorId[] = useMemo(() => {
    if (mode === '3d' && view3dLayer !== 'full') {
      return [view3dLayer];
    }
    return ['ground', 'upper'];
  }, [mode, view3dLayer]);

  const showRoofAndShell = !isCutaway;
  const showFullSite = !isCutaway;

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: mode === 'exterior' ? 40 : 44, near: 0.1, far: 160, position: [6.4, 5.6, 17.6] }}
      gl={{
        antialias: true,
        toneMapping: THREE.AgXToneMapping,
        toneMappingExposure: isNight ? 1.18 : 1.04,
      }}
    >
      <color attach="background" args={[lighting.skyColor]} />
      <SoftShadows size={20} samples={16} focus={0.48} />
      {showFog && !isCutaway && (
        <fog attach="fog" args={[isNight ? '#141b2b' : isEvening ? '#d9baa3' : '#b4d0eb', 42, 115]} />
      )}

      <ambientLight intensity={lighting.ambientIntensity} />
      <hemisphereLight args={['#eef6ff', '#7d735b', lighting.hemiIntensity]} />
      <directionalLight
        position={lighting.sunPos}
        intensity={lighting.sunIntensity}
        color={lighting.sunColor}
        castShadow
        shadow-mapSize-width={4096}
        shadow-mapSize-height={4096}
        shadow-camera-near={1}
        shadow-camera-far={75}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-bias={-0.0002}
        shadow-normalBias={0.018}
      />

      <group position={HOUSE_META.centerOffset}>
        <ExteriorArchitecture
          showRoofAndShell={showRoofAndShell}
          showFullSite={showFullSite}
          isEvening={isEvening}
        />
        <BuildingStructure
          visibleFloors={visibleFloors}
          showRoofAndShell={showRoofAndShell}
          isCutaway={isCutaway}
          isEvening={isEvening}
        />
        {showFurniture && (
          <BuildingStructureFurniture
            visibleFloors={visibleFloors}
            isEvening={isEvening}
          />
        )}
      </group>

      <SceneEnvironment
        sunPos={lighting.sunPos}
        isEvening={isEvening}
        isNight={isNight}
        isCutaway={isCutaway}
      />

      <CameraRig
        mode={mode}
        view3dLayer={view3dLayer}
        exteriorAngle={exteriorAngle}
        activePresetId={activePresetId}
        zoom={zoom}
        onZoomChange={onZoomChange}
        walkInputRef={walkInputRef}
      />
    </Canvas>
  );
};
