import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, type RootState } from "@react-three/fiber";
import { SoftShadows } from "@react-three/drei";
import * as THREE from "three";
import { HOUSE_META, type FloorId, type ViewMode } from "../data/houseModel";
import { BuildingStructure } from "./three/BuildingStructure";
import {
  CameraRig,
  type ExteriorAngle,
  type Layer3D,
  type WalkInput,
} from "./three/CameraRig";
import { ExteriorArchitecture } from "./three/ExteriorArchitecture";
import { BuildingStructureFurniture } from "./three/Furniture3D";
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface TimeOfDayLightingWeights {
  isNight: boolean;
  isDawn: boolean;
  isDusk: boolean;
  isGoldenHour: boolean;
  /** True during dawn, dusk, and night when architectural/interior lights should be lit */
  isEveningLights: boolean;
  dayWeight: number;
  dawnWeight: number;
  duskWeight: number;
  goldenWeight: number;
  nightWeight: number;
  exposure: number;
}

const _scratchDay = new THREE.Color();
const _scratchDawn = new THREE.Color();
const _scratchDusk = new THREE.Color();
const _scratchNight = new THREE.Color();
const _scratchOut = new THREE.Color();

function blendTimeColor(
  dayHex: string,
  dawnHex: string,
  duskHex: string,
  nightHex: string,
  dayWeight: number,
  dawnWeight: number,
  duskWeight: number,
  nightWeight: number,
): string {
  _scratchDay.set(dayHex);
  _scratchDawn.set(dawnHex);
  _scratchDusk.set(duskHex);
  _scratchNight.set(nightHex);
  _scratchOut.setRGB(
    _scratchDay.r * dayWeight +
      _scratchDawn.r * dawnWeight +
      _scratchDusk.r * duskWeight +
      _scratchNight.r * nightWeight,
    _scratchDay.g * dayWeight +
      _scratchDawn.g * dawnWeight +
      _scratchDusk.g * duskWeight +
      _scratchNight.g * nightWeight,
    _scratchDay.b * dayWeight +
      _scratchDawn.b * dawnWeight +
      _scratchDusk.b * duskWeight +
      _scratchNight.b * nightWeight,
  );
  return `#${_scratchOut.getHexString()}`;
}

function getTimeOfDayLightingState(timeOfDay: number): TimeOfDayLightingWeights {
  const isNight = timeOfDay >= 19.3 || timeOfDay <= 6.2;
  const isDawn = !isNight && timeOfDay <= 7.2;
  const isDusk = !isNight && timeOfDay >= 17.2;
  const isGoldenHour = isDawn || isDusk;
  const isEveningLights = isNight || isGoldenHour;

  const morningNight = 1 - smoothstep(6.2, 6.6, timeOfDay);
  const dawnEnvelope = 1 - smoothstep(6.95, 7.45, timeOfDay);
  const dawnWeight = dawnEnvelope * (1 - morningNight);

  const eveningNight = smoothstep(18.85, 19.3, timeOfDay);
  const duskEnvelope = smoothstep(16.95, 17.65, timeOfDay);
  const duskWeight = duskEnvelope * (1 - eveningNight);

  const nightWeight = Math.max(morningNight, eveningNight);
  const goldenWeight = dawnWeight + duskWeight;
  const dayWeight = Math.max(0, 1 - nightWeight - goldenWeight);
  const exposure = 1.04 + nightWeight * 0.14;

  return {
    isNight,
    isDawn,
    isDusk,
    isGoldenHour,
    isEveningLights,
    dayWeight,
    dawnWeight,
    duskWeight,
    goldenWeight,
    nightWeight,
    exposure,
  };
}

import { SceneEnvironment } from "./three/SceneEnvironment";

interface HouseScene3DProps {
  mode: ViewMode;
  view3dLayer: Layer3D;
  exteriorAngle: ExteriorAngle;
  showFurniture: boolean;
  showFog: boolean;
  autoRotate?: boolean;
  timeOfDay: number; // 6..22 hours
  activePresetId: string;
  presetTrigger?: number;
  zoom: number;
  onZoomChange?: (zoom: number) => void;
  walkInputRef: React.MutableRefObject<WalkInput>;
}

interface WebGLErrorBoundaryProps {
  children: React.ReactNode;
  onRetry?: () => void;
}

interface WebGLErrorBoundaryState {
  error: Error | null;
}

class WebGLErrorBoundary extends Component<
  WebGLErrorBoundaryProps,
  WebGLErrorBoundaryState
> {
  state: WebGLErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): WebGLErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("WebGL 3D scene error:", error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ error: null });
    this.props.onRetry?.();
  };

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="flex h-full w-full items-center justify-center bg-[#f8f7f4] p-6"
        >
          <div className="max-w-md rounded-2xl border border-black/10 bg-white/95 p-6 text-center shadow-lg">
            <h2 className="text-base font-semibold text-neutral-900">
              3D WebGL View Unavailable
            </h2>
            <p className="mt-2 text-sm text-neutral-600">
              The 3D viewport could not initialize WebGL or encountered a
              graphics error. You can retry loading the 3D scene or switch back
              to 2D Plan view.
            </p>
            {this.state.error.message && (
              <p className="mt-3 rounded-lg bg-neutral-100 px-3 py-2 font-mono text-xs text-neutral-700 break-words">
                {this.state.error.message}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleRetry}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-neutral-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-neutral-800"
            >
              Retry 3D View
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const FOG_INITIAL_ARGS: [string, number, number] = ["#b4d0eb", 42, 115];

export const HouseScene3D: React.FC<HouseScene3DProps> = ({
  mode,
  view3dLayer,
  exteriorAngle,
  showFurniture,
  showFog,
  autoRotate = false,
  timeOfDay,
  activePresetId,
  presetTrigger,
  zoom,
  onZoomChange,
  walkInputRef,
}) => {
  const timeState = useMemo(
    () => getTimeOfDayLightingState(timeOfDay),
    [timeOfDay],
  );
  const { isNight, isGoldenHour, isEveningLights, exposure } = timeState;
  const isCutaway = mode === "3d" && view3dLayer !== "full";

  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);

  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const fogRef = useRef<THREE.Fog | null>(null);
  const cleanupContextListenersRef = useRef<(() => void) | null>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (glRef.current) {
      glRef.current.toneMappingExposure = exposure;
    }
  }, [exposure]);

  useEffect(() => {
    return () => {
      cleanupContextListenersRef.current?.();
      cleanupContextListenersRef.current = null;
    };
  }, []);

  const handleCreated = useCallback(({ gl }: RootState) => {
    glRef.current = gl;

    cleanupContextListenersRef.current?.();
    const canvas = gl.domElement;

    const onContextLost = (event: Event) => {
      event.preventDefault();
      setContextLost(true);
    };

    const onContextRestored = () => {
      setContextLost(false);
    };

    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    cleanupContextListenersRef.current = () => {
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
    };
  }, []);

  const handleRetryCanvas = useCallback(() => {
    setContextLost(false);
    setCanvasKey((prev) => prev + 1);
  }, []);

  const lighting = useMemo(() => {
    const clampedTime = Math.min(22, Math.max(6, timeOfDay));
    const normalized = Math.min(1, Math.max(0, (clampedTime - 6) / 14));
    const angle = Math.max(0.08, Math.sin(normalized * Math.PI));
    const sunX = (normalized - 0.5) * 28;
    const sunY = 3.5 + angle * 19;
    const sunZ = 11 + (1 - angle) * 6;
    const sunPos: [number, number, number] = [sunX, sunY, sunZ];
    // Keep parallel shadow ray direction identical to sunPos while centering shadow camera at site [0, 0, -5]
    const lightPos: [number, number, number] = [
      sunX * 1.6,
      sunY * 1.6,
      sunZ * 1.6 - 5,
    ];

    const { dayWeight, dawnWeight, duskWeight, nightWeight } = timeState;

    const sunColor = blendTimeColor(
      "#fff6e4",
      "#ffd2a1",
      "#ffba73",
      "#91abe6",
      dayWeight,
      dawnWeight,
      duskWeight,
      nightWeight,
    );
    const hemiSkyColor = blendTimeColor(
      "#eef6ff",
      "#dfe8f5",
      "#f5cfb0",
      "#2a3b5c",
      dayWeight,
      dawnWeight,
      duskWeight,
      nightWeight,
    );
    const hemiGroundColor = blendTimeColor(
      "#7d735b",
      "#6e6652",
      "#695a48",
      "#1c2029",
      dayWeight,
      dawnWeight,
      duskWeight,
      nightWeight,
    );
    const fogColor = blendTimeColor(
      "#b4d0eb",
      "#cfd2d9",
      "#d9baa3",
      "#141b2b",
      dayWeight,
      dawnWeight,
      duskWeight,
      nightWeight,
    );

    const skyColor = isCutaway
      ? blendTimeColor(
          "#efede8",
          "#e8e4dc",
          "#52494a",
          "#1f2532",
          dayWeight,
          dawnWeight,
          duskWeight,
          nightWeight,
        )
      : blendTimeColor(
          "#cde0f2",
          "#d5cfc9",
          "#deb08e",
          "#141b2b",
          dayWeight,
          dawnWeight,
          duskWeight,
          nightWeight,
        );

    const sunIntensity = isCutaway
      ? dayWeight * 1.9 +
        dawnWeight * 1.75 +
        duskWeight * 1.65 +
        nightWeight * 0.7
      : dayWeight * 2.35 +
        dawnWeight * 1.95 +
        duskWeight * 1.85 +
        nightWeight * 0.55;

    const ambientIntensity = isCutaway
      ? dayWeight * 0.48 +
        dawnWeight * 0.45 +
        duskWeight * 0.42 +
        nightWeight * 0.3
      : dayWeight * 0.42 +
        dawnWeight * 0.38 +
        duskWeight * 0.36 +
        nightWeight * 0.25;

    const hemiIntensity = isCutaway
      ? dayWeight * 0.55 +
        dawnWeight * 0.48 +
        duskWeight * 0.45 +
        nightWeight * 0.35
      : dayWeight * 0.55 +
        dawnWeight * 0.48 +
        duskWeight * 0.45 +
        nightWeight * 0.3;

    return {
      sunPos,
      lightPos,
      skyColor,
      fogColor,
      sunColor,
      hemiSkyColor,
      hemiGroundColor,
      sunIntensity,
      ambientIntensity,
      hemiIntensity,
    };
  }, [timeOfDay, timeState, isCutaway]);

  const fogEnabled = showFog && !isCutaway;
  const fogColor = lighting.fogColor;

  useEffect(() => {
    const fog = fogRef.current;
    if (!fog) return;
    fog.color.set(fogColor);
    // Keep scene.fog attached and push bounds beyond camera.far when disabled to avoid shader recompiles
    fog.near = fogEnabled ? 42 : 100000;
    fog.far = fogEnabled ? 115 : 100001;
  }, [fogColor, fogEnabled]);

  const visibleFloors: FloorId[] = useMemo(() => {
    if (mode === "3d" && view3dLayer !== "full") {
      return [view3dLayer];
    }
    return ["ground", "upper"];
  }, [mode, view3dLayer]);

  const showRoofAndShell = !isCutaway;
  const showFullSite = !isCutaway;

  return (
    <div className="relative h-full w-full">
      <WebGLErrorBoundary onRetry={handleRetryCanvas}>
        <Canvas
          key={canvasKey}
          shadows
          dpr={[1, 2]}
          camera={{
            fov: mode === "exterior" ? 40 : 44,
            near: 0.1,
            far: 160,
            position: [6.4, 5.6, 17.6],
          }}
          gl={{
            antialias: true,
            toneMapping: THREE.AgXToneMapping,
            toneMappingExposure: exposure,
          }}
          onCreated={handleCreated}
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-[#f8f7f4] p-6 text-center text-sm text-neutral-600">
              WebGL 3D rendering is not supported in this browser.
            </div>
          }
        >
          <color attach="background" args={[lighting.skyColor]} />
          <SoftShadows size={20} samples={16} focus={0.48} />
          <fog ref={fogRef} attach="fog" args={FOG_INITIAL_ARGS} />

          <ambientLight intensity={lighting.ambientIntensity} />
          <hemisphereLight
            color={lighting.hemiSkyColor}
            groundColor={lighting.hemiGroundColor}
            intensity={lighting.hemiIntensity}
          />
          <primitive object={sunTarget} position={[0, 0, -5]} />
          <directionalLight
            position={lighting.lightPos}
            target={sunTarget}
            intensity={lighting.sunIntensity}
            color={lighting.sunColor}
            castShadow
            shadow-mapSize-width={4096}
            shadow-mapSize-height={4096}
            shadow-camera-near={2}
            shadow-camera-far={75}
            shadow-camera-left={-28}
            shadow-camera-right={28}
            shadow-camera-top={28}
            shadow-camera-bottom={-24}
            shadow-bias={-0.0002}
            shadow-normalBias={0.018}
          />

          <group position={HOUSE_META.centerOffset}>
            <ExteriorArchitecture
              showRoofAndShell={showRoofAndShell}
              showFullSite={showFullSite}
              showUpper={visibleFloors.includes("upper")}
              isEvening={isEveningLights}
            />
            <BuildingStructure
              visibleFloors={visibleFloors}
              showRoofAndShell={showRoofAndShell}
              isCutaway={isCutaway}
              isEvening={isEveningLights}
            />
            {showFurniture && (
              <BuildingStructureFurniture
                visibleFloors={visibleFloors}
                isEvening={isEveningLights}
              />
            )}
          </group>

          <SceneEnvironment
            sunPos={lighting.sunPos}
            isEvening={isGoldenHour}
            isNight={isNight}
            isCutaway={isCutaway}
            dawnWeight={timeState.dawnWeight}
            duskWeight={timeState.duskWeight}
            nightWeight={timeState.nightWeight}
          />

          <CameraRig
            mode={mode}
            view3dLayer={view3dLayer}
            exteriorAngle={exteriorAngle}
            autoRotate={autoRotate}
            activePresetId={activePresetId}
            presetTrigger={presetTrigger}
            zoom={zoom}
            onZoomChange={onZoomChange}
            walkInputRef={walkInputRef}
          />
        </Canvas>
      </WebGLErrorBoundary>

      {contextLost && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-950/60 p-6 backdrop-blur-sm"
        >
          <div className="max-w-sm rounded-2xl border border-white/15 bg-white/95 p-5 text-center shadow-xl">
            <h2 className="text-sm font-semibold text-neutral-900">
              3D Graphics Context Paused
            </h2>
            <p className="mt-1.5 text-xs text-neutral-600">
              The browser temporarily paused the WebGL context. It will resume
              automatically when GPU resources are restored.
            </p>
            <button
              type="button"
              onClick={handleRetryCanvas}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-neutral-800"
            >
              Reload 3D View
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
