import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  HOUSE_META,
  ROOM_VIEW_PRESETS,
  type ViewMode,
} from '../../data/houseModel';
import {
  INTERIOR_MAX_POLAR_ANGLE,
  INTERIOR_MIN_POLAR_ANGLE,
  INTERIOR_PIVOT_DISTANCE,
  INTERIOR_ROTATE_SPEED,
  INTERIOR_ZOOM_MAX,
  INTERIOR_ZOOM_MIN,
  clampInteriorFloatZoom,
  clampInteriorZoom,
  clampWorldPointToInteriorZone,
  collidesInWalkMode,
  getInteriorPresetCameraPose,
  interiorZoomToFov,
  normalizeWheelDeltaY,
  resolveSafeWalkSpawn,
} from './interiorCamera';

export interface WalkInput {
  moveX: number; // -1..1 (strafe)
  moveY: number; // -1..1 (forward/back, +1 = forward)
}

export type Layer3D = 'full' | 'ground' | 'upper';
export type ExteriorAngle = 'front' | 'left' | 'right' | 'back';

interface CameraRigProps {
  mode: ViewMode;
  view3dLayer: Layer3D;
  exteriorAngle: ExteriorAngle;
  autoRotate?: boolean;
  activePresetId: string;
  presetTrigger?: number;
  zoom: number;
  onZoomChange?: (zoom: number) => void;
  walkInputRef: React.MutableRefObject<WalkInput>;
}

const [OX, OY, OZ] = HOUSE_META.centerOffset;
const INTERIOR_WHEEL_STEP_SCALE = 0.12;
const EXTERIOR_MAX_POLAR_ANGLE = Math.PI * 0.522;
const ORBIT_MIN_DISTANCE = 4.5;
const ORBIT_MAX_DISTANCE = 42;
const ORBIT_ZOOM_MIN = INTERIOR_ZOOM_MIN;
const ORBIT_ZOOM_MAX = INTERIOR_ZOOM_MAX;

function getOrbitPresetVectors(
  mode: ViewMode,
  view3dLayer: Layer3D,
  exteriorAngle: ExteriorAngle
): { pos: [number, number, number]; look: [number, number, number] } {
  if (mode === '3d') {
    if (view3dLayer === 'full') {
      return { pos: [8.5, 6.2, 22.0], look: [0.0, 3.2, 0.2] };
    }
    if (view3dLayer === 'upper') {
      return { pos: [12.2, 12.6, 13.0], look: [0, 3.6, 0] };
    }
    return { pos: [12.5, 11.4, 13.5], look: [0, 1.1, 0] };
  }
  if (exteriorAngle === 'left') {
    return { pos: [-17.8, 2.85, 15.6], look: [-0.3, 3.35, -0.5] };
  }
  if (exteriorAngle === 'right') {
    return { pos: [17.8, 2.85, 15.6], look: [0.3, 3.35, -0.5] };
  }
  if (exteriorAngle === 'back') {
    return { pos: [-0.2, 2.45, -21.5], look: [0.0, 3.25, -4.5] };
  }
  return { pos: [-0.5, 2.65, 22.8], look: [-0.1, 3.55, 3.5] };
}

function getOrbitBaseDistance(
  mode: ViewMode,
  view3dLayer: Layer3D,
  exteriorAngle: ExteriorAngle
): number {
  const { pos, look } = getOrbitPresetVectors(mode, view3dLayer, exteriorAngle);
  return Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]);
}

function toWorld(pt: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(pt[0] + OX, pt[1] + OY, pt[2] + OZ);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function clearOrbitMomentum(controls: any) {
  if (!controls) return;
  const prevDamping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = prevDamping;
}

function setPerspectiveFov(camera: THREE.Camera, nextFov: number) {
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
}

export const CameraRig: React.FC<CameraRigProps> = ({
  mode,
  view3dLayer,
  exteriorAngle,
  autoRotate = false,
  activePresetId,
  presetTrigger,
  zoom,
  onZoomChange,
  walkInputRef,
}) => {
  const three = useThree();
  const aspect = three.size.width / Math.max(1, three.size.height);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const orbitRef = useRef<any>(null);

  const keysRef = useRef<Set<string>>(new Set());
  const walkState = useRef({
    yaw: 0.7,
    pitch: -0.05,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const targetPosRef = useRef<THREE.Vector3 | null>(null);
  const targetLookRef = useRef<THREE.Vector3 | null>(null);
  const orbitDraggingRef = useRef(false);
  const targetFovRef = useRef<number>(44);
  const shouldAutoRotate =
    Boolean(autoRotate) && (mode === '3d' || mode === 'exterior');
  const zoomRef = useRef<number>(zoom);
  const interiorZoomFloatRef = useRef<number>(zoom);
  const lastSyncedDistRef = useRef<number>(
    getOrbitBaseDistance(mode, view3dLayer, exteriorAngle)
  );
  const suppressOrbitZoomSyncRef = useRef(false);
  const orbitSyncedZoomRef = useRef<number | null>(null);
  const prevZoomContextRef = useRef({
    mode,
    view3dLayer,
    exteriorAngle,
    zoom,
  });

  useEffect(() => {
    if (zoom !== zoomRef.current) {
      zoomRef.current = zoom;
      interiorZoomFloatRef.current = zoom;
    }
    if (mode === 'interior') {
      targetFovRef.current = interiorZoomToFov(interiorZoomFloatRef.current, aspect);
    }
  }, [zoom, mode, aspect]);

  // 3D and Exterior preset transitions
  useEffect(() => {
    if (mode !== '3d' && mode !== 'exterior') {
      orbitDraggingRef.current = false;
      return;
    }
    suppressOrbitZoomSyncRef.current = true;
    try {
      clearOrbitMomentum(orbitRef.current);
    } finally {
      suppressOrbitZoomSyncRef.current = false;
    }
    const { pos, look } = getOrbitPresetVectors(mode, view3dLayer, exteriorAngle);
    targetFovRef.current = mode === 'exterior' ? 40 : 44;
    targetPosRef.current = new THREE.Vector3(...pos);
    targetLookRef.current = new THREE.Vector3(...look);
    if (orbitRef.current) {
      orbitRef.current.autoRotate = false;
    }
    lastSyncedDistRef.current = getOrbitBaseDistance(
      mode,
      view3dLayer,
      exteriorAngle
    );
    orbitSyncedZoomRef.current = null;
  }, [mode, view3dLayer, exteriorAngle]);

  // Interior and Walk pose transitions (re-triggered when presetTrigger increments)
  useEffect(() => {
    if ((presetTrigger ?? 0) < 0) return;
    if (mode !== 'interior' && mode !== 'walk') return;

    const preset =
      ROOM_VIEW_PRESETS.find((p) => p.id === activePresetId) ??
      ROOM_VIEW_PRESETS[0];

    if (mode === 'interior') {
      clearOrbitMomentum(orbitRef.current);
      const pose = getInteriorPresetCameraPose(preset);
      const camPos = new THREE.Vector3(...pose.cameraPos);
      const lookPos = new THREE.Vector3(...pose.orbitTarget);
      const arrivalPos = new THREE.Vector3(...pose.arrivalStartPos);
      const lookDir = lookPos.clone().sub(camPos).normalize();
      const arrivalTarget = arrivalPos
        .clone()
        .addScaledVector(lookDir, INTERIOR_PIVOT_DISTANCE);

      // Start already inside the target room so transitions never fly through walls or slabs
      three.camera.position.copy(arrivalPos);
      if (orbitRef.current) {
        orbitRef.current.target.copy(arrivalTarget);
        clearOrbitMomentum(orbitRef.current);
      } else {
        three.camera.lookAt(arrivalTarget);
      }

      const currentAspect = three.size.width / Math.max(1, three.size.height);
      const baseFov = interiorZoomToFov(100, currentAspect);
      targetPosRef.current = camPos;
      targetLookRef.current = lookPos;
      targetFovRef.current = interiorZoomToFov(
        interiorZoomFloatRef.current,
        currentAspect
      );
      setPerspectiveFov(three.camera, baseFov);
    } else if (mode === 'walk') {
      targetFovRef.current = 44;
      const safeSpawn = resolveSafeWalkSpawn(preset);
      const wp = toWorld(safeSpawn);
      three.camera.position.copy(wp);
      walkState.current.yaw = preset.walkYaw;
      walkState.current.pitch = -0.04;
      targetPosRef.current = null;
      targetLookRef.current = null;
    }
  }, [mode, activePresetId, presetTrigger, three]);

  // Optical FOV zoom via mouse wheel in Interior mode (never backs camera through walls)
  useEffect(() => {
    if (mode !== 'interior') return;
    const dom = three.gl.domElement;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const normalizedDeltaY = normalizeWheelDeltaY(e.deltaY, e.deltaMode);
      const deltaZoom = -normalizedDeltaY * INTERIOR_WHEEL_STEP_SCALE;
      const nextFloatZoom = clampInteriorFloatZoom(
        interiorZoomFloatRef.current + deltaZoom
      );
      interiorZoomFloatRef.current = nextFloatZoom;
      const currentAspect = three.size.width / Math.max(1, three.size.height);
      targetFovRef.current = interiorZoomToFov(nextFloatZoom, currentAspect);

      const nextDisplayZoom = clampInteriorZoom(nextFloatZoom);
      if (nextDisplayZoom !== zoomRef.current) {
        zoomRef.current = nextDisplayZoom;
        onZoomChange?.(nextDisplayZoom);
      }
    };

    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      dom.removeEventListener('wheel', onWheel);
    };
  }, [mode, three, onZoomChange]);

  // Apply zoom button changes in 3D / Exterior modes (only when zoom changes within settled/active 3D/Exterior view)
  useEffect(() => {
    const prev = prevZoomContextRef.current;
    prevZoomContextRef.current = { mode, view3dLayer, exteriorAngle, zoom };

    if (mode !== '3d' && mode !== 'exterior') return;
    if (
      prev.mode !== mode ||
      prev.view3dLayer !== view3dLayer ||
      prev.exteriorAngle !== exteriorAngle
    ) {
      orbitSyncedZoomRef.current = null;
      return;
    }
    if (prev.zoom === zoom) return;

    // Ignore zoom prop echoes originated from user wheel/dolly inside OrbitControls
    if (orbitSyncedZoomRef.current === zoom) {
      orbitSyncedZoomRef.current = null;
      return;
    }
    orbitSyncedZoomRef.current = null;

    const baseDist = getOrbitBaseDistance(mode, view3dLayer, exteriorAngle);
    const desiredDist = Math.max(
      ORBIT_MIN_DISTANCE,
      Math.min(ORBIT_MAX_DISTANCE, baseDist * (100 / zoom))
    );

    if (targetPosRef.current && targetLookRef.current) {
      const dir = targetPosRef.current
        .clone()
        .sub(targetLookRef.current)
        .normalize();
      if (dir.lengthSq() > 0.01) {
        targetPosRef.current
          .copy(targetLookRef.current)
          .addScaledVector(dir, desiredDist);
        lastSyncedDistRef.current = desiredDist;
      }
      return;
    }

    if (!orbitRef.current) return;
    const dir = three.camera.position
      .clone()
      .sub(orbitRef.current.target)
      .normalize();
    if (dir.lengthSq() > 0.01) {
      lastSyncedDistRef.current = desiredDist;
      suppressOrbitZoomSyncRef.current = true;
      try {
        three.camera.position
          .copy(orbitRef.current.target)
          .addScaledVector(dir, desiredDist);
        clearOrbitMomentum(orbitRef.current);
      } finally {
        suppressOrbitZoomSyncRef.current = false;
      }
    }
  }, [zoom, mode, view3dLayer, exteriorAngle, three]);

  // Keyboard & pointer drag listeners for Walk mode
  useEffect(() => {
    if (mode !== 'walk') return;

    const clearWalkInputs = () => {
      keysRef.current.clear();
      walkState.current.dragging = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isFormControl =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement;
      if (
        isFormControl &&
        (e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown')
      ) {
        return;
      }
      keysRef.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const dom = three.gl.domElement;
    const onPointerDown = (e: PointerEvent) => {
      walkState.current.dragging = true;
      walkState.current.lastX = e.clientX;
      walkState.current.lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!walkState.current.dragging) return;
      const dx = e.clientX - walkState.current.lastX;
      const dy = e.clientY - walkState.current.lastY;
      walkState.current.lastX = e.clientX;
      walkState.current.lastY = e.clientY;

      walkState.current.yaw -= dx * 0.0045;
      walkState.current.pitch = Math.max(
        -0.85,
        Math.min(0.85, walkState.current.pitch - dy * 0.004)
      );
    };
    const onPointerUp = () => {
      walkState.current.dragging = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearWalkInputs);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      clearWalkInputs();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearWalkInputs);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [mode, three]);

  const handleOrbitChange = useCallback(() => {
    if (mode !== '3d' && mode !== 'exterior') return;
    if (suppressOrbitZoomSyncRef.current) return;
    if (targetPosRef.current || !orbitRef.current) return;

    const dist = three.camera.position.distanceTo(orbitRef.current.target);
    if (Math.abs(dist - lastSyncedDistRef.current) <= 0.02) return;

    lastSyncedDistRef.current = dist;
    const baseDist = getOrbitBaseDistance(mode, view3dLayer, exteriorAngle);
    const nextZoom = Math.max(
      ORBIT_ZOOM_MIN,
      Math.min(
        ORBIT_ZOOM_MAX,
        Math.round((100 * baseDist) / Math.max(0.1, dist))
      )
    );
    if (nextZoom !== zoomRef.current) {
      zoomRef.current = nextZoom;
      orbitSyncedZoomRef.current = nextZoom;
      onZoomChange?.(nextZoom);
    }
  }, [mode, view3dLayer, exteriorAngle, three, onZoomChange]);

  useFrame((state, delta) => {
    const cam = state.camera;
    const clampedDelta = Math.min(delta, 0.1);

    if (cam instanceof THREE.PerspectiveCamera) {
      const fovDiff = targetFovRef.current - cam.fov;
      if (Math.abs(fovDiff) > 0.01) {
        const fovAlpha = 1 - Math.exp(-12 * clampedDelta);
        setPerspectiveFov(cam, cam.fov + fovDiff * fovAlpha);
      }
    }

    if (mode === 'walk') {
      const dt = Math.min(delta, 0.05);
      const speed = 3.2 * dt;
      const keys = keysRef.current;

      let forward = walkInputRef.current.moveY;
      let strafe = walkInputRef.current.moveX;
      if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;

      const yaw = walkState.current.yaw;
      const pitch = walkState.current.pitch;

      const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
      cam.quaternion.setFromEuler(euler);

      if (Math.abs(forward) > 0.01 || Math.abs(strafe) > 0.01) {
        const fwdVec = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const rightVec = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const move = new THREE.Vector3()
          .addScaledVector(fwdVec, forward)
          .addScaledVector(rightVec, strafe);
        if (move.length() > 1) move.normalize();
        move.multiplyScalar(speed);

        const nextX = cam.position.x + move.x;
        const nextZ = cam.position.z + move.z;

        const planX = nextX - OX;
        const planZ = nextZ - OZ;
        const curPlanZ = cam.position.z - OZ;
        const planY = cam.position.y - OY;

        const targetX = !collidesInWalkMode(planX, curPlanZ, planY)
          ? nextX
          : cam.position.x;
        const resolvedPlanX = targetX - OX;
        const targetZ = !collidesInWalkMode(resolvedPlanX, planZ, planY)
          ? nextZ
          : cam.position.z;
        cam.position.set(targetX, cam.position.y, targetZ);
      }
      return;
    }

    if (targetPosRef.current && targetLookRef.current) {
      const posAlpha = 1 - Math.exp(-9 * clampedDelta);
      const targetAlpha = 1 - Math.exp(-10.5 * clampedDelta);
      cam.position.lerp(targetPosRef.current, posAlpha);
      if (orbitRef.current) {
        suppressOrbitZoomSyncRef.current = true;
        try {
          orbitRef.current.target.lerp(targetLookRef.current, targetAlpha);
          orbitRef.current.update();
        } finally {
          suppressOrbitZoomSyncRef.current = false;
        }
      } else {
        cam.lookAt(targetLookRef.current);
      }
      const posArrived = cam.position.distanceTo(targetPosRef.current) < 0.015;
      const targetArrived =
        !orbitRef.current ||
        orbitRef.current.target.distanceTo(targetLookRef.current) < 0.005;
      if (posArrived && targetArrived) {
        cam.position.copy(targetPosRef.current);
        if (orbitRef.current) {
          suppressOrbitZoomSyncRef.current = true;
          try {
            orbitRef.current.target.copy(targetLookRef.current);
            orbitRef.current.update();
            lastSyncedDistRef.current = cam.position.distanceTo(
              orbitRef.current.target
            );
          } finally {
            suppressOrbitZoomSyncRef.current = false;
          }
        }
        targetPosRef.current = null;
        targetLookRef.current = null;
        if (orbitRef.current) {
          orbitRef.current.autoRotate =
            shouldAutoRotate && !orbitDraggingRef.current;
        }
      }
    }

    // Hard interior containment invariant: camera can never exit room, cross walls, or dip below floor
    if (mode === 'interior') {
      const [cx, cy, cz] = clampWorldPointToInteriorZone(
        [cam.position.x, cam.position.y, cam.position.z],
        activePresetId
      );
      const camClamped =
        Math.abs(cx - cam.position.x) > 1e-4 ||
        Math.abs(cy - cam.position.y) > 1e-4 ||
        Math.abs(cz - cam.position.z) > 1e-4;

      let targetClamped = false;
      if (orbitRef.current) {
        const [tx, ty, tz] = clampWorldPointToInteriorZone(
          [
            orbitRef.current.target.x,
            orbitRef.current.target.y,
            orbitRef.current.target.z,
          ],
          activePresetId
        );
        targetClamped =
          Math.abs(tx - orbitRef.current.target.x) > 1e-4 ||
          Math.abs(ty - orbitRef.current.target.y) > 1e-4 ||
          Math.abs(tz - orbitRef.current.target.z) > 1e-4;
      }

      if (camClamped || targetClamped) {
        const dir = new THREE.Vector3(0, 0, -1);
        if (orbitRef.current) {
          dir.copy(orbitRef.current.target).sub(cam.position);
          if (dir.lengthSq() > 1e-8) {
            dir.normalize();
          } else {
            dir.set(0, 0, -1);
          }
        }
        cam.position.set(cx, cy, cz);
        if (orbitRef.current) {
          const [clampedTx, clampedTy, clampedTz] = clampWorldPointToInteriorZone(
            [
              cam.position.x + dir.x * INTERIOR_PIVOT_DISTANCE,
              cam.position.y + dir.y * INTERIOR_PIVOT_DISTANCE,
              cam.position.z + dir.z * INTERIOR_PIVOT_DISTANCE,
            ],
            activePresetId
          );
          orbitRef.current.target.set(clampedTx, clampedTy, clampedTz);

          const [pulledX, pulledY, pulledZ] = clampWorldPointToInteriorZone(
            [
              clampedTx - dir.x * INTERIOR_PIVOT_DISTANCE,
              clampedTy - dir.y * INTERIOR_PIVOT_DISTANCE,
              clampedTz - dir.z * INTERIOR_PIVOT_DISTANCE,
            ],
            activePresetId
          );
          cam.position.set(pulledX, pulledY, pulledZ);
          orbitRef.current.update();
        }
      }
    }
  });

  useLayoutEffect(() => {
    if (orbitRef.current) {
      orbitRef.current.autoRotate =
        shouldAutoRotate && !orbitDraggingRef.current && !targetPosRef.current;
    }
  });

  if (mode === 'walk') return null;

  const isInterior = mode === 'interior';
  const maxPolarAngle = isInterior
    ? INTERIOR_MAX_POLAR_ANGLE
    : mode === 'exterior'
      ? EXTERIOR_MAX_POLAR_ANGLE
      : Math.PI * 0.492;

  return (
    <OrbitControls
      ref={orbitRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      autoRotate={shouldAutoRotate}
      autoRotateSpeed={0.8}
      enablePan={!isInterior}
      enableZoom={!isInterior}
      rotateSpeed={isInterior ? INTERIOR_ROTATE_SPEED : 1}
      minPolarAngle={isInterior ? INTERIOR_MIN_POLAR_ANGLE : 0}
      maxPolarAngle={maxPolarAngle}
      minDistance={isInterior ? INTERIOR_PIVOT_DISTANCE : ORBIT_MIN_DISTANCE}
      maxDistance={isInterior ? INTERIOR_PIVOT_DISTANCE : ORBIT_MAX_DISTANCE}
      onStart={() => {
        targetPosRef.current = null;
        targetLookRef.current = null;
        orbitDraggingRef.current = true;
        if (orbitRef.current) {
          orbitRef.current.autoRotate = false;
        }
      }}
      onEnd={() => {
        orbitDraggingRef.current = false;
        if (orbitRef.current) {
          orbitRef.current.autoRotate =
            shouldAutoRotate && !targetPosRef.current;
        }
      }}
      onChange={handleOrbitChange}
    />
  );
};
