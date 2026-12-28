import {
  FURNITURE,
  HOUSE_META,
  WALLS,
  type FloorId,
  type RoomViewPreset,
} from '../../data/houseModel.ts';

export interface Box3Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CornerRadiusClamp {
  cx: number;
  cz: number;
  maxRadius: number;
  signX: 1 | -1;
  signZ: 1 | -1;
}

export interface InteriorRoomZone {
  presetId: string;
  floor: FloorId;
  boxes: Box3Bounds[];
  cornerClamps?: CornerRadiusClamp[];
}

/** Short eye-level pivot inside the room so orbiting rotates 360° without swinging through walls */
export const INTERIOR_PIVOT_DISTANCE = 0.08;
/** Negative rotateSpeed makes inside-out 360° orbit move the view in the same direction as cursor drag */
export const INTERIOR_ROTATE_SPEED = -0.65;
export const INTERIOR_MIN_POLAR_ANGLE = Math.PI * 0.24;
export const INTERIOR_MAX_POLAR_ANGLE = Math.PI * 0.74;
export const INTERIOR_DEFAULT_FOV = 62;
export const INTERIOR_MIN_FOV = 20;
export const INTERIOR_MAX_FOV = 86;
export const INTERIOR_ZOOM_MIN = 50;
export const INTERIOR_ZOOM_MAX = 220;
export const INTERIOR_REFERENCE_ASPECT = 16 / 9;
export const INTERIOR_MIN_HFOV = 24;
export const INTERIOR_MAX_HFOV = 118;
export const INTERIOR_ABSOLUTE_MIN_VFOV = 14;
export const INTERIOR_ABSOLUTE_MAX_VFOV = 106;

const GROUND_MIN_Y = 0.55;
const GROUND_MAX_Y = HOUSE_META.upperElevation - HOUSE_META.slabThickness - 0.35; // 2.75 m
const UPPER_MIN_Y = HOUSE_META.upperElevation + 0.48; // 3.80 m
const UPPER_MAX_Y = HOUSE_META.upperElevation + HOUSE_META.upperHeight - 0.35; // 5.92 m

const INTERIOR_ROOM_ZONES: Record<string, InteriorRoomZone> = {
  living: {
    presetId: 'living',
    floor: 'ground',
    boxes: [
      {
        minX: 1.08,
        maxX: 4.75,
        minY: GROUND_MIN_Y,
        maxY: GROUND_MAX_Y,
        minZ: 4.15,
        maxZ: 7.6,
      },
    ],
  },
  entry: {
    presetId: 'entry',
    floor: 'ground',
    boxes: [
      {
        minX: 5.55,
        maxX: 7.35,
        minY: GROUND_MIN_Y,
        maxY: GROUND_MAX_Y,
        minZ: 3.15,
        maxZ: 6.1,
      },
    ],
  },
  kitchen: {
    presetId: 'kitchen',
    floor: 'ground',
    boxes: [
      {
        minX: 3.25,
        maxX: 8.35,
        minY: GROUND_MIN_Y,
        maxY: GROUND_MAX_Y,
        minZ: -4.4,
        maxZ: 0.6,
      },
    ],
  },
  bedroom1: {
    presetId: 'bedroom1',
    floor: 'ground',
    boxes: [
      {
        minX: 8.85,
        maxX: 10.9,
        minY: GROUND_MIN_Y,
        maxY: GROUND_MAX_Y,
        minZ: 1.45,
        maxZ: 6.1,
      },
    ],
  },
  master: {
    presetId: 'master',
    floor: 'upper',
    boxes: [
      {
        minX: 1.72,
        maxX: 4.15,
        minY: UPPER_MIN_Y,
        maxY: UPPER_MAX_Y,
        minZ: 3.05,
        maxZ: 7.7,
      },
      {
        minX: 1.72,
        maxX: 4.75,
        minY: UPPER_MIN_Y,
        maxY: UPPER_MAX_Y,
        minZ: 5.9,
        maxZ: 7.7,
      },
    ],
  },
  balcony: {
    presetId: 'balcony',
    floor: 'upper',
    boxes: [
      {
        minX: 2.28,
        maxX: 3.52,
        minY: UPPER_MIN_Y,
        maxY: UPPER_MAX_Y,
        minZ: 8.44,
        maxZ: 8.88,
      },
    ],
  },
  bedroom3: {
    presetId: 'bedroom3',
    floor: 'upper',
    boxes: [
      {
        minX: 6.1,
        maxX: 10.55,
        minY: UPPER_MIN_Y,
        maxY: UPPER_MAX_Y,
        minZ: -4.55,
        maxZ: 3.2,
      },
      {
        minX: 8.0,
        maxX: 10.55,
        minY: UPPER_MIN_Y,
        maxY: UPPER_MAX_Y,
        minZ: 3.0,
        maxZ: 6.15,
      },
    ],
    cornerClamps: [
      // Curved brick front-right corner (center 9.85, 5.45, outer radius 1.15m)
      { cx: 9.85, cz: 5.45, maxRadius: 0.72, signX: 1, signZ: 1 },
      // Curved brick rear-right corner (center 9.85, -3.85, outer radius 1.15m)
      { cx: 9.85, cz: -3.85, maxRadius: 0.72, signX: 1, signZ: -1 },
    ],
  },
};

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function insideCornerClamps(
  x: number,
  z: number,
  clamps?: CornerRadiusClamp[]
): boolean {
  if (!clamps) return true;
  for (const c of clamps) {
    const dx = x - c.cx;
    const dz = z - c.cz;
    if (dx * c.signX > 0 && dz * c.signZ > 0) {
      if (Math.hypot(dx, dz) > c.maxRadius + 1e-6) return false;
    }
  }
  return true;
}

function applyCornerClamps(
  x: number,
  z: number,
  clamps?: CornerRadiusClamp[]
): [number, number] {
  if (!clamps) return [x, z];
  let nx = x;
  let nz = z;
  for (const c of clamps) {
    const dx = nx - c.cx;
    const dz = nz - c.cz;
    if (dx * c.signX > 0 && dz * c.signZ > 0) {
      const dist = Math.hypot(dx, dz);
      if (dist > c.maxRadius && dist > 1e-6) {
        const scale = c.maxRadius / dist;
        nx = c.cx + dx * scale;
        nz = c.cz + dz * scale;
      }
    }
  }
  return [nx, nz];
}

export function getInteriorRoomZone(presetId: string): InteriorRoomZone {
  return INTERIOR_ROOM_ZONES[presetId] ?? INTERIOR_ROOM_ZONES.living;
}

export function isPlanPointInsideInteriorZone(
  x: number,
  y: number,
  z: number,
  zone: InteriorRoomZone
): boolean {
  const inAnyBox = zone.boxes.some(
    (b) =>
      x >= b.minX - 1e-6 &&
      x <= b.maxX + 1e-6 &&
      y >= b.minY - 1e-6 &&
      y <= b.maxY + 1e-6 &&
      z >= b.minZ - 1e-6 &&
      z <= b.maxZ + 1e-6
  );
  if (!inAnyBox) return false;
  return insideCornerClamps(x, z, zone.cornerClamps);
}

export function clampPlanPointToInteriorZone(
  pos: [number, number, number],
  presetId: string
): [number, number, number] {
  const zone = getInteriorRoomZone(presetId);
  if (isPlanPointInsideInteriorZone(pos[0], pos[1], pos[2], zone)) {
    return pos;
  }

  let best: [number, number, number] = [pos[0], pos[1], pos[2]];
  let bestDistSq = Infinity;

  for (const box of zone.boxes) {
    const cx = clampVal(pos[0], box.minX, box.maxX);
    const cy = clampVal(pos[1], box.minY, box.maxY);
    const cz = clampVal(pos[2], box.minZ, box.maxZ);
    const [rx, rz] = applyCornerClamps(cx, cz, zone.cornerClamps);
    const distSq =
      (rx - pos[0]) * (rx - pos[0]) +
      (cy - pos[1]) * (cy - pos[1]) +
      (rz - pos[2]) * (rz - pos[2]);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = [rx, cy, rz];
    }
  }

  return best;
}

export function clampWorldPointToInteriorZone(
  worldPos: [number, number, number],
  presetId: string,
  centerOffset: [number, number, number] = HOUSE_META.centerOffset
): [number, number, number] {
  const [ox, oy, oz] = centerOffset;
  const clampedPlan = clampPlanPointToInteriorZone(
    [worldPos[0] - ox, worldPos[1] - oy, worldPos[2] - oz],
    presetId
  );
  return [clampedPlan[0] + ox, clampedPlan[1] + oy, clampedPlan[2] + oz];
}

export function getInteriorPresetCameraPose(
  preset: RoomViewPreset,
  centerOffset: [number, number, number] = HOUSE_META.centerOffset
): {
  cameraPos: [number, number, number];
  orbitTarget: [number, number, number];
  arrivalStartPos: [number, number, number];
} {
  const [ox, oy, oz] = centerOffset;
  const clampedPlanPos = clampPlanPointToInteriorZone(preset.cameraPos, preset.id);

  const dx = preset.cameraTarget[0] - clampedPlanPos[0];
  const dy = preset.cameraTarget[1] - clampedPlanPos[1];
  const dz = preset.cameraTarget[2] - clampedPlanPos[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

  const cameraPos: [number, number, number] = [
    clampedPlanPos[0] + ox,
    clampedPlanPos[1] + oy,
    clampedPlanPos[2] + oz,
  ];
  const orbitTarget: [number, number, number] = [
    cameraPos[0] + ux * INTERIOR_PIVOT_DISTANCE,
    cameraPos[1] + uy * INTERIOR_PIVOT_DISTANCE,
    cameraPos[2] + uz * INTERIOR_PIVOT_DISTANCE,
  ];

  // Start subtle arrival inside the destination room so room transitions never pass through walls
  const arrivalPlanPos = clampPlanPointToInteriorZone(
    [
      clampedPlanPos[0] - ux * 0.16,
      clampedPlanPos[1] - uy * 0.16,
      clampedPlanPos[2] - uz * 0.16,
    ],
    preset.id
  );
  const arrivalStartPos: [number, number, number] = [
    arrivalPlanPos[0] + ox,
    arrivalPlanPos[1] + oy,
    arrivalPlanPos[2] + oz,
  ];

  return { cameraPos, orbitTarget, arrivalStartPos };
}

export function clampInteriorFloatZoom(zoom: number): number {
  return clampVal(zoom, INTERIOR_ZOOM_MIN, INTERIOR_ZOOM_MAX);
}

export function clampInteriorZoom(zoom: number): number {
  return clampVal(Math.round(zoom), INTERIOR_ZOOM_MIN, INTERIOR_ZOOM_MAX);
}

export function normalizeWheelDeltaY(deltaY: number, deltaMode: number): number {
  if (deltaMode === 1) return deltaY * 16; // DOM_DELTA_LINE
  if (deltaMode === 2) return deltaY * 400; // DOM_DELTA_PAGE
  return deltaY;
}

export function computeHorizontalFovDeg(
  verticalFovDeg: number,
  aspect = INTERIOR_REFERENCE_ASPECT
): number {
  const safeAspect = clampVal(aspect, 0.25, 5.0);
  const vTan = Math.tan(((verticalFovDeg / 2) * Math.PI) / 180);
  return (2 * Math.atan(safeAspect * vTan) * 180) / Math.PI;
}

export function interiorZoomToFov(
  zoom: number,
  aspect = INTERIOR_REFERENCE_ASPECT
): number {
  const safeZoom = clampInteriorFloatZoom(zoom);
  const safeAspect = clampVal(aspect, 0.35, 4.0);
  const isReferenceAspect = Math.abs(safeAspect - INTERIOR_REFERENCE_ASPECT) < 1e-6;

  if (isReferenceAspect) {
    if (safeZoom === 100) return INTERIOR_DEFAULT_FOV;
    if (safeZoom === INTERIOR_ZOOM_MIN) return INTERIOR_MAX_FOV;
    if (safeZoom === INTERIOR_ZOOM_MAX) return INTERIOR_MIN_FOV;
  }

  const aspectScale = Math.sqrt(INTERIOR_REFERENCE_ASPECT / safeAspect);
  const defaultTanRaw =
    Math.tan(((INTERIOR_DEFAULT_FOV / 2) * Math.PI) / 180) * aspectScale;
  const maxTanRaw =
    Math.tan(((INTERIOR_MAX_FOV / 2) * Math.PI) / 180) * aspectScale;
  const minTanRaw =
    Math.tan(((INTERIOR_MIN_FOV / 2) * Math.PI) / 180) * aspectScale;

  const vTanFloor = Math.tan(((INTERIOR_ABSOLUTE_MIN_VFOV / 2) * Math.PI) / 180);
  const vTanCeil = Math.tan(((INTERIOR_ABSOLUTE_MAX_VFOV / 2) * Math.PI) / 180);
  const hTanFloor =
    Math.tan(((INTERIOR_MIN_HFOV / 2) * Math.PI) / 180) / safeAspect;
  const hTanCeil =
    Math.tan(((INTERIOR_MAX_HFOV / 2) * Math.PI) / 180) / safeAspect;

  const tanFloor = Math.max(vTanFloor, hTanFloor);
  const tanCeil = Math.min(vTanCeil, hTanCeil);

  const maxTan = clampVal(maxTanRaw, tanFloor, tanCeil);
  const minTan = clampVal(minTanRaw, tanFloor, tanCeil);
  const defaultTan = clampVal(
    defaultTanRaw,
    Math.min(maxTan, minTan + 0.05),
    Math.max(minTan, maxTan - 0.05)
  );

  if (safeZoom === 100) {
    return (2 * Math.atan(defaultTan) * 180) / Math.PI;
  }
  if (safeZoom < 100) {
    const t = (100 - safeZoom) / (100 - INTERIOR_ZOOM_MIN);
    const nextTan = defaultTan + t * (maxTan - defaultTan);
    return (2 * Math.atan(nextTan) * 180) / Math.PI;
  }

  const t = (safeZoom - 100) / (INTERIOR_ZOOM_MAX - 100);
  const nextTan = defaultTan - t * (defaultTan - minTan);
  return (2 * Math.atan(nextTan) * 180) / Math.PI;
}

export function doesPlanSegmentCrossWall(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  floor: FloorId,
  margin = 0.08
): boolean {
  for (const w of WALLS) {
    if (w.floor !== floor) continue;
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;

    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;

    const au = (ax - w.x1) * ux + (az - w.z1) * uz;
    const av = (ax - w.x1) * nx + (az - w.z1) * nz;
    const bu = (bx - w.x1) * ux + (bz - w.z1) * uz;
    const bv = (bx - w.x1) * nx + (bz - w.z1) * nz;

    const halfThick = w.thickness / 2 + margin;
    let t0 = 0;
    let t1 = 1;
    const du = bu - au;
    const dv = bv - av;

    if (Math.abs(dv) < 1e-8) {
      if (av < -halfThick || av > halfThick) continue;
    } else {
      const invDv = 1 / dv;
      let s0 = (-halfThick - av) * invDv;
      let s1 = (halfThick - av) * invDv;
      if (s0 > s1) [s0, s1] = [s1, s0];
      t0 = Math.max(t0, s0);
      t1 = Math.min(t1, s1);
      if (t0 > t1) continue;
    }

    if (Math.abs(du) < 1e-8) {
      if (au < -margin || au > len + margin) continue;
    } else {
      const invDu = 1 / du;
      let s0 = (-margin - au) * invDu;
      let s1 = (len + margin - au) * invDu;
      if (s0 > s1) [s0, s1] = [s1, s0];
      t0 = Math.max(t0, s0);
      t1 = Math.min(t1, s1);
      if (t0 > t1) continue;
    }

    const uMid = au + (t0 + t1) * 0.5 * du;
    const inCasedOpening = (w.openings ?? []).some(
      (op) =>
        op.type === 'cased-opening' &&
        uMid >= op.offset + 0.1 &&
        uMid <= op.offset + op.width - 0.1
    );
    if (!inCasedOpening) return true;
  }
  return false;
}

const UPPER_RIGHT_WALK_CORNERS: CornerRadiusClamp[] = [
  { cx: 9.85, cz: 5.45, maxRadius: 0.82, signX: 1, signZ: 1 },
  { cx: 9.85, cz: -3.85, maxRadius: 0.82, signX: 1, signZ: -1 },
];

const UPPER_WALK_BOXES: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [
  // Upper-left gallery & Master Bath
  { minX: 0.6, maxX: 5.25, minZ: -4.85, maxZ: 2.7 },
  // Master Suite
  { minX: 1.35, maxX: 5.25, minZ: 2.5, maxZ: 8.3 },
  // Arch Balcony (railing at z = 9.12; block z > 9.05)
  { minX: 1.05, maxX: 4.75, minZ: 8.1, maxZ: 9.05 },
  // Back Balcony (railing at z = -6.39)
  { minX: 0.85, maxX: 4.9, minZ: -6.12, maxZ: -4.7 },
  // Upper-right Terrace (sweeping parapet at z = 8.05, unrailed east edge at x = 11.0)
  { minX: 5.4, maxX: 10.75, minZ: 6.5, maxZ: 7.85 },
];

const UPPER_RIGHT_WING_BOX = { minX: 5.05, maxX: 10.78, minZ: -4.78, maxZ: 6.7 };
const UPPER_STAIRWELL_VOID = { minX: 0.4, maxX: 2.6, minZ: -1.0, maxZ: 2.8 };

/** Simple point-vs-wall-segment collision in plan coordinates */
export function collidesWithWalls(px: number, pz: number, floorY: number): boolean {
  const floor: FloorId = floorY > 2.5 ? 'upper' : 'ground';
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

export function pointInWalkFurniture(
  px: number,
  pz: number,
  floor: FloorId,
  margin = 0.18
): boolean {
  for (const item of FURNITURE) {
    if (item.floor !== floor) continue;
    if (item.type === 'rug') continue;

    const dx = px - item.x;
    const dz = pz - item.z;
    const c = Math.cos(-item.rotationY);
    const s = Math.sin(-item.rotationY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (
      Math.abs(lx) <= item.width / 2 + margin &&
      Math.abs(lz) <= item.depth / 2 + margin
    ) {
      return true;
    }
  }
  return false;
}

export function isUpperPlanWalkable(px: number, pz: number): boolean {
  // Exclude open stairwell void (x: 0.6..2.4, z: -0.8..2.6 + walk margin)
  if (
    px >= UPPER_STAIRWELL_VOID.minX &&
    px <= UPPER_STAIRWELL_VOID.maxX &&
    pz >= UPPER_STAIRWELL_VOID.minZ &&
    pz <= UPPER_STAIRWELL_VOID.maxZ
  ) {
    return false;
  }

  const inRightWing =
    px >= UPPER_RIGHT_WING_BOX.minX &&
    px <= UPPER_RIGHT_WING_BOX.maxX &&
    pz >= UPPER_RIGHT_WING_BOX.minZ &&
    pz <= UPPER_RIGHT_WING_BOX.maxZ &&
    insideCornerClamps(px, pz, UPPER_RIGHT_WALK_CORNERS);

  if (inRightWing) return true;

  return UPPER_WALK_BOXES.some(
    (b) => px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ
  );
}

export function collidesInWalkMode(px: number, pz: number, floorY: number): boolean {
  if (collidesWithWalls(px, pz, floorY)) return true;

  const floor: FloorId = floorY > 2.5 ? 'upper' : 'ground';
  if (pointInWalkFurniture(px, pz, floor, 0.18)) return true;

  if (floor === 'upper') {
    return !isUpperPlanWalkable(px, pz);
  }

  // Keep ground-floor walker within site plot boundaries
  return px < -1.5 || px > 13.5 || pz < -8.5 || pz > 13.0;
}

export function resolveSafeWalkSpawn(preset: RoomViewPreset): [number, number, number] {
  const [wx, wy, wz] = preset.walkPos;
  if (!collidesInWalkMode(wx, wz, wy)) {
    return [wx, wy, wz];
  }

  const radii = [0.15, 0.3, 0.45, 0.6, 0.85, 1.15];
  for (const r of radii) {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const cx = wx + Math.cos(ang) * r;
      const cz = wz + Math.sin(ang) * r;
      if (
        !collidesInWalkMode(cx, cz, wy) &&
        !doesPlanSegmentCrossWall(wx, wz, cx, cz, preset.floor, 0.04)
      ) {
        return [cx, wy, cz];
      }
    }
  }

  const [px, py, pz] = preset.cameraPos;
  if (!collidesInWalkMode(px, pz, py)) {
    return [px, py, pz];
  }
  return [wx, wy, wz];
}

export function pointInSolidFurniture(
  px: number,
  py: number,
  pz: number,
  floor: FloorId,
  margin = 0.2
): boolean {
  const floorBaseY = floor === 'ground' ? 0.05 : HOUSE_META.upperElevation + 0.04;
  for (const item of FURNITURE) {
    if (item.floor !== floor) continue;
    if (item.type === 'rug' || item.type === 'suv') continue;
    const topHeight =
      item.type === 'tv-console'
        ? item.height + 0.96
        : item.type === 'nightstand'
          ? item.height + 0.3
          : item.height;
    if (py < floorBaseY - margin || py > floorBaseY + topHeight + margin) continue;

    const dx = px - item.x;
    const dz = pz - item.z;
    const c = Math.cos(-item.rotationY);
    const s = Math.sin(-item.rotationY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (
      Math.abs(lx) <= item.width / 2 + margin &&
      Math.abs(lz) <= item.depth / 2 + margin
    ) {
      return true;
    }
  }
  return false;
}
