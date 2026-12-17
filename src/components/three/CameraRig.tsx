import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  HOUSE_META,
  ROOM_VIEW_PRESETS,
  WALLS,
  type ViewMode,
} from '../../data/houseModel';
import {
  INTERIOR_DEFAULT_FOV,
  INTERIOR_MAX_POLAR_ANGLE,
  INTERIOR_MIN_POLAR_ANGLE,
  INTERIOR_PIVOT_DISTANCE,
  clampInteriorZoom,
  clampWorldPointToInteriorZone,
  getInteriorPresetCameraPose,
  interiorZoomToFov,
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
  activePresetId: string;
  zoom: number;
  onZoomChange?: (zoom: number) => void;
  walkInputRef: React.MutableRefObject<WalkInput>;
}

const [OX, OY, OZ] = HOUSE_META.centerOffset;
const INTERIOR_ROTATE_SPEED = 0.7;
const INTERIOR_WHEEL_STEP_SCALE = 0.12;

function toWorld(pt: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(pt[0] + OX, pt[1] + OY, pt[2] + OZ);
}

/** Simple point-vs-wall-segment collision in plan coordinates */
function collidesWithWalls(px: number, pz: number, floorY: number): boolean {
  const floor = floorY > 2.5 ? 'upper' : 'ground';
  const radius = 0.3;

  for (const w of WALLS) {
    if (w.floor !== floor) continue;
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;

    const ux = dx / len;
    const uz = dz / len;
    const relX = px - w.x1;
    const relZ = pz - w.z1;

    const proj = relX * ux + relZ * uz;
    const perp = Math.abs(-relX * uz + relZ * ux);

    if (proj < -radius || proj > len + radius) continue;
    if (perp > w.thickness / 2 + radius) continue;

    const inOpening = (w.openings ?? []).some(
      (op) =>
        (op.type === 'door' || op.type === 'sliding-door' || op.type === 'cased-opening') &&
        proj >= op.offset + 0.15 &&
        proj <= op.offset + op.width - 0.15
    );
    if (!inOpening) return true;
  }
  return false;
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
  activePresetId,
  zoom,
  onZoomChange,
  walkInputRef,
}) => {
  const three = useThree();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const orbitRef = useRef<any>(null);

  const keysRef = useRef<Record<string, boolean>>({});
  const walkState = useRef({
    yaw: 0.7,
    pitch: -0.05,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const targetPosRef = useRef<THREE.Vector3 | null>(null);
  const targetLookRef = useRef<THREE.Vector3 | null>(null);
  const targetFovRef = useRef<number>(44);
  const zoomRef = useRef<number>(zoom);

  useEffect(() => {
    zoomRef.current = zoom;
    if (mode === 'interior') {
      targetFovRef.current = interiorZoomToFov(zoom);
    }
  }, [zoom, mode]);

  useEffect(() => {
    const preset =
      ROOM_VIEW_PRESETS.find((p) => p.id === activePresetId) ??
      ROOM_VIEW_PRESETS[0];

    if (mode === '3d') {
      targetFovRef.current = 44;
      if (view3dLayer === 'full') {
        targetPosRef.current = new THREE.Vector3(8.5, 6.2, 22.0);
        targetLookRef.current = new THREE.Vector3(0.0, 3.2, 0.2);
      } else if (view3dLayer === 'upper') {
        targetPosRef.current = new THREE.Vector3(12.2, 12.6, 13.0);
        targetLookRef.current = new THREE.Vector3(0, 3.6, 0);
      } else {
        targetPosRef.current = new THREE.Vector3(12.5, 11.4, 13.5);
        targetLookRef.current = new THREE.Vector3(0, 1.1, 0);
      }
    } else if (mode === 'exterior') {
      targetFovRef.current = 40;
      if (exteriorAngle === 'left') {
        targetPosRef.current = new THREE.Vector3(-17.8, 2.85, 15.6);
        targetLookRef.current = new THREE.Vector3(-0.3, 3.35, -0.5);
      } else if (exteriorAngle === 'right') {
        targetPosRef.current = new THREE.Vector3(17.8, 2.85, 15.6);
        targetLookRef.current = new THREE.Vector3(0.3, 3.35, -0.5);
      } else if (exteriorAngle === 'back') {
        targetPosRef.current = new THREE.Vector3(-0.2, 2.45, -21.5);
        targetLookRef.current = new THREE.Vector3(0.0, 3.25, -4.5);
      } else {
        targetPosRef.current = new THREE.Vector3(-0.5, 2.65, 22.8);
        targetLookRef.current = new THREE.Vector3(-0.1, 3.55, 3.5);
      }
    } else if (mode === 'interior') {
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
        orbitRef.current.update();
      } else {
        three.camera.lookAt(arrivalTarget);
      }

      targetPosRef.current = camPos;
      targetLookRef.current = lookPos;
      targetFovRef.current = interiorZoomToFov(zoomRef.current);
      setPerspectiveFov(three.camera, INTERIOR_DEFAULT_FOV);
    } else if (mode === 'walk') {
      targetFovRef.current = 44;
      const wp = toWorld(preset.walkPos);
      three.camera.position.copy(wp);
      walkState.current.yaw = preset.walkYaw;
      walkState.current.pitch = -0.04;
      targetPosRef.current = null;
      targetLookRef.current = null;
    }
  }, [mode, view3dLayer, exteriorAngle, activePresetId, three]);

  // Optical FOV zoom via mouse wheel in Interior mode (never backs camera through walls)
  useEffect(() => {
    if (mode !== 'interior') return;
    const dom = three.gl.domElement;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const deltaZoom = -e.deltaY * INTERIOR_WHEEL_STEP_SCALE;
      const nextZoom = clampInteriorZoom(zoomRef.current + deltaZoom);
      if (nextZoom !== zoomRef.current) {
        zoomRef.current = nextZoom;
        targetFovRef.current = interiorZoomToFov(nextZoom);
        onZoomChange?.(nextZoom);
      }
    };

    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      dom.removeEventListener('wheel', onWheel);
    };
  }, [mode, three, onZoomChange]);

  // Apply zoom button changes in 3D / Exterior modes
  useEffect(() => {
    if (mode !== '3d' && mode !== 'exterior') return;
    if (!orbitRef.current) return;
    const baseDist = mode === 'exterior' ? 23.0 : view3dLayer === 'full' ? 23.5 : 18.5;
    const desiredDist = baseDist * (100 / zoom);
    const dir = three.camera.position.clone().sub(orbitRef.current.target).normalize();
    if (dir.lengthSq() > 0.01) {
      three.camera.position.copy(orbitRef.current.target.clone().addScaledVector(dir, desiredDist));
    }
  }, [zoom, mode, view3dLayer, three]);

  // Keyboard & pointer drag listeners for Walk mode
  useEffect(() => {
    if (mode !== 'walk') return;

    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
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
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [mode, three]);

  useFrame((state, delta) => {
    const cam = state.camera;

    if (cam instanceof THREE.PerspectiveCamera) {
      const fovDiff = targetFovRef.current - cam.fov;
      if (Math.abs(fovDiff) > 0.01) {
        setPerspectiveFov(cam, cam.fov + fovDiff * Math.min(1, delta * 12));
      }
    }

    if (mode === 'walk') {
      const dt = Math.min(delta, 0.05);
      const speed = 3.2 * dt;
      const keys = keysRef.current;

      let forward = walkInputRef.current.moveY;
      let strafe = walkInputRef.current.moveX;
      if (keys['KeyW'] || keys['ArrowUp']) forward += 1;
      if (keys['KeyS'] || keys['ArrowDown']) forward -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) strafe += 1;
      if (keys['KeyA'] || keys['ArrowLeft']) strafe -= 1;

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
        const curPlanX = cam.position.x - OX;
        const curPlanZ = cam.position.z - OZ;

        const targetX = !collidesWithWalls(planX, curPlanZ, cam.position.y)
          ? nextX
          : cam.position.x;
        const targetZ = !collidesWithWalls(curPlanX, planZ, cam.position.y)
          ? nextZ
          : cam.position.z;
        cam.position.set(targetX, cam.position.y, targetZ);
      }
      return;
    }

    if (targetPosRef.current && targetLookRef.current) {
      cam.position.lerp(targetPosRef.current, 0.14);
      if (orbitRef.current) {
        orbitRef.current.target.lerp(targetLookRef.current, 0.16);
        orbitRef.current.update();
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
          orbitRef.current.target.copy(targetLookRef.current);
          orbitRef.current.update();
        }
        targetPosRef.current = null;
        targetLookRef.current = null;
      }
    }

    // Hard interior containment invariant: camera can never exit room, cross walls, or dip below floor
    if (mode === 'interior') {
      const [cx, cy, cz] = clampWorldPointToInteriorZone(
        [cam.position.x, cam.position.y, cam.position.z],
        activePresetId
      );
      if (
        Math.abs(cx - cam.position.x) > 1e-4 ||
        Math.abs(cy - cam.position.y) > 1e-4 ||
        Math.abs(cz - cam.position.z) > 1e-4
      ) {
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
          orbitRef.current.target
            .copy(cam.position)
            .addScaledVector(dir, INTERIOR_PIVOT_DISTANCE);
          orbitRef.current.update();
        }
      }
    }
  });

  if (mode === 'walk') return null;

  const isInterior = mode === 'interior';

  return (
    <OrbitControls
      ref={orbitRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={!isInterior}
      enableZoom={!isInterior}
      rotateSpeed={isInterior ? INTERIOR_ROTATE_SPEED : 1}
      minPolarAngle={isInterior ? INTERIOR_MIN_POLAR_ANGLE : 0}
      maxPolarAngle={isInterior ? INTERIOR_MAX_POLAR_ANGLE : Math.PI * 0.492}
      minDistance={isInterior ? INTERIOR_PIVOT_DISTANCE : 4.5}
      maxDistance={isInterior ? INTERIOR_PIVOT_DISTANCE : 42}
      onStart={() => {
        targetPosRef.current = null;
        targetLookRef.current = null;
      }}
    />
  );
};
