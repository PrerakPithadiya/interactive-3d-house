export type FloorId = 'ground' | 'upper';
export type ViewMode = 'plan' | '3d' | 'interior' | 'exterior' | 'walk';

export type WallMaterial = 'stucco' | 'brick' | 'interior' | 'teak-clad';
export type FloorMaterial = 'wood' | 'terrazzo' | 'tile' | 'deck' | 'paver' | 'terracotta';

export interface OpeningDef {
  id: string;
  type: 'door' | 'sliding-door' | 'window' | 'cased-opening';
  /** Distance from (x1, z1) along the wall vector in meters */
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  /** Door swing direction for 2D CAD arc */
  swingDir?: 1 | -1;
  swingSide?: 1 | -1;
  isDouble?: boolean;
  isMainEntry?: boolean;
  /** Render solid teak door leaf without sidelight */
  isSolidWood?: boolean;
  /** Render half-glazed teak door (top glass grid + bottom wood panel) */
  isHalfGlazed?: boolean;
  /** Explicit bay/mullion count for windows */
  bays?: number;
  /** Include horizontal grille/transom muntin bars */
  hasHorizontalBars?: boolean;
}

export interface WallDef {
  id: string;
  floor: FloorId;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  height: number;
  material: WallMaterial;
  openings?: OpeningDef[];
  /** Trim start/end in 3D when curved corner geometry replaces straight corner */
  trimStart3D?: number;
  trimEnd3D?: number;
}

export interface RoomDef {
  id: string;
  floor: FloorId;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  floorMaterial: FloorMaterial;
  labelX?: number;
  labelZ?: number;
  /** Optional L-shaped/custom polygon vertices [x, z] when room is non-rectangular */
  polygon?: Array<[number, number]>;
  /** Optional net area in m² when polygon excludes a nested room */
  areaOverride?: number;
}

export type FurnitureType =
  | 'sofa-l'
  | 'armchair'
  | 'coffee-table'
  | 'tv-console'
  | 'dining-table'
  | 'kitchen-island'
  | 'kitchen-counter'
  | 'bed-king'
  | 'bed-queen'
  | 'nightstand'
  | 'wardrobe'
  | 'toilet'
  | 'vanity'
  | 'shower'
  | 'desk'
  | 'patio-table'
  | 'plant'
  | 'rug'
  | 'suv';

export interface FurnitureDef {
  id: string;
  floor: FloorId;
  type: FurnitureType;
  /** Center X in meters (plan coordinates) */
  x: number;
  /** Center Z in meters (plan coordinates) */
  z: number;
  width: number;
  depth: number;
  height: number;
  /** Rotation around Y in radians */
  rotationY: number;
  color?: string;
}

export interface StairDef {
  id: string;
  floor: FloorId;
  x: number;
  z: number;
  width: number;
  depth: number;
  steps: number;
  /** Direction going UP */
  direction: 'north' | 'south';
}

export interface DimensionChain {
  id: string;
  floor: FloorId;
  orientation: 'horizontal' | 'vertical';
  /** Fixed coordinate (Z for horizontal, X for vertical) */
  linePos: number;
  /** Anchor coordinate on building where extension lines start */
  anchorPos: number;
  /** Ordered tick positions along the axis */
  ticks: number[];
  /** Optional overall total span [start, end] drawn slightly further out */
  totalSpan?: [number, number];
}

export interface RoomViewPreset {
  id: string;
  label: string;
  floor: FloorId;
  /** Interior camera position (plan coords, Y = height above floor 0) */
  cameraPos: [number, number, number];
  /** Interior camera look-at target (plan coords) */
  cameraTarget: [number, number, number];
  /** Walk mode spawn (plan coords, Y = eye height) */
  walkPos: [number, number, number];
  /** Initial yaw in radians for Walk mode (0 = looking -Z / North) */
  walkYaw: number;
}

export const HOUSE_META = {
  title: 'Casa Terracotta',
  subtitle: '2 floors · 3 bedrooms · 3 baths · 10.8 × 15.5 m',
  plotWidth: 12.0,
  plotDepth: 19.0,
  groundHeight: 3.1,
  slabThickness: 0.22,
  upperElevation: 3.32,
  upperHeight: 2.95,
  centerOffset: [-6.0, 0, -2.0] as [number, number, number],
};

export const ROOMS: RoomDef[] = [
  // Ground Floor
  {
    id: 'g-living',
    floor: 'ground',
    name: 'Living room',
    x: 0.6,
    z: 3.8,
    width: 4.6,
    depth: 4.6,
    floorMaterial: 'wood',
    labelX: 1.55,
    labelZ: 5.1,
  },
  {
    id: 'g-foyer',
    floor: 'ground',
    name: 'Entry',
    x: 5.2,
    z: 3.4,
    width: 2.6,
    depth: 3.2,
    floorMaterial: 'terrazzo',
    labelX: 6.4,
    labelZ: 4.9,
  },
  {
    id: 'g-kitchen',
    floor: 'ground',
    name: 'Kitchen',
    x: 2.4,
    z: -4.8,
    width: 2.8,
    depth: 6.0,
    floorMaterial: 'terrazzo',
    labelX: 3.8,
    labelZ: 0.2,
  },
  {
    id: 'g-dining',
    floor: 'ground',
    name: 'Dining',
    x: 5.2,
    z: -5.0,
    width: 3.6,
    depth: 6.0,
    floorMaterial: 'wood',
    labelX: 7.0,
    labelZ: -0.3,
  },
  {
    id: 'g-bed1',
    floor: 'ground',
    name: 'Bedroom 1',
    x: 7.8,
    z: 1.0,
    width: 3.6,
    depth: 5.6,
    floorMaterial: 'wood',
    labelX: 9.2,
    labelZ: 4.0,
  },
  {
    id: 'g-bath1',
    floor: 'ground',
    name: 'Bath 1',
    x: 8.8,
    z: -5.0,
    width: 2.6,
    depth: 2.8,
    floorMaterial: 'tile',
    labelX: 10.1,
    labelZ: -3.6,
  },
  {
    id: 'g-deck',
    floor: 'ground',
    name: 'Back Porch',
    x: 0.6,
    z: -6.5,
    width: 4.6,
    depth: 1.7,
    floorMaterial: 'terracotta',
    labelX: 2.9,
    labelZ: -5.65,
  },
  {
    id: 'g-carport',
    floor: 'ground',
    name: 'Carport',
    x: 5.2,
    z: 6.6,
    width: 6.2,
    depth: 3.9,
    floorMaterial: 'paver',
    labelX: 6.7,
    labelZ: 8.6,
  },

  // Upper Floor
  {
    id: 'u-master',
    floor: 'upper',
    name: 'Master Suite',
    x: 1.25,
    z: 2.6,
    width: 3.95,
    depth: 5.6,
    floorMaterial: 'wood',
    labelX: 3.55,
    labelZ: 6.2,
  },
  {
    id: 'u-balcony',
    floor: 'upper',
    name: 'Arch Balcony',
    x: 0.82,
    z: 8.2,
    width: 4.16,
    depth: 1.0,
    floorMaterial: 'deck',
    labelX: 2.9,
    labelZ: 8.7,
  },
  {
    id: 'u-back-balcony',
    floor: 'upper',
    name: 'Back Balcony',
    x: 0.6,
    z: -6.5,
    width: 4.6,
    depth: 1.7,
    floorMaterial: 'terracotta',
    labelX: 2.9,
    labelZ: -5.65,
  },
  {
    id: 'u-gallery',
    floor: 'upper',
    name: 'Gallery',
    x: 0.6,
    z: -4.8,
    width: 4.6,
    depth: 4.0,
    floorMaterial: 'wood',
    labelX: 3.1,
    labelZ: -2.8,
  },
  {
    id: 'u-bath-master',
    floor: 'upper',
    name: 'Master Bath',
    x: 2.48,
    z: -0.8,
    width: 1.57,
    depth: 3.4,
    floorMaterial: 'tile',
    labelX: 3.28,
    labelZ: 0.9,
  },
  {
    id: 'u-hall',
    floor: 'upper',
    name: 'Landing',
    x: 4.05,
    z: -0.8,
    width: 1.15,
    depth: 3.4,
    floorMaterial: 'wood',
    labelX: 4.62,
    labelZ: 0.9,
  },
  {
    id: 'u-bed3',
    floor: 'upper',
    name: 'Bedroom 3',
    x: 5.2,
    z: -5.0,
    width: 5.8,
    depth: 11.6,
    floorMaterial: 'wood',
    labelX: 8.6,
    labelZ: 0.2,
    polygon: [
      [5.2, -5.0],
      [11.0, -5.0],
      [11.0, 6.6],
      [7.6, 6.6],
      [7.6, 3.6],
      [5.2, 3.6],
    ],
    areaOverride: 60.08,
  },
  {
    id: 'u-bath-shared',
    floor: 'upper',
    name: 'Bath 2',
    x: 5.2,
    z: 3.6,
    width: 2.4,
    depth: 3.0,
    floorMaterial: 'tile',
    labelX: 6.4,
    labelZ: 5.2,
  },
  {
    id: 'u-terrace',
    floor: 'upper',
    name: 'Terrace',
    x: 5.2,
    z: 6.6,
    width: 5.8,
    depth: 1.6,
    floorMaterial: 'deck',
    labelX: 8.1,
    labelZ: 7.4,
  },
];

export const STAIRS: StairDef[] = [
  {
    id: 'stair-main',
    floor: 'ground',
    x: 0.6,
    z: -0.8,
    width: 1.8,
    depth: 3.4,
    steps: 14,
    direction: 'north',
  },
  {
    id: 'stair-upper-void',
    floor: 'upper',
    x: 0.6,
    z: -0.8,
    width: 1.8,
    depth: 3.4,
    steps: 8,
    direction: 'north',
  },
];

export const WALLS: WallDef[] = [
  // ================= GROUND FLOOR EXTERIOR =================
  {
    id: 'gw-left',
    floor: 'ground',
    x1: 0.6,
    z1: -4.8,
    x2: 0.6,
    z2: 8.4,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
    openings: [
      { id: 'gw-left-util', type: 'window', offset: 0.9, width: 0.45, height: 0.45, sillHeight: 1.85, bays: 1 },
      { id: 'gw-left-win3', type: 'window', offset: 3.15, width: 1.85, height: 1.55, sillHeight: 0.75, bays: 3, hasHorizontalBars: true },
      { id: 'gw-left-win2', type: 'window', offset: 6.75, width: 0.95, height: 1.35, sillHeight: 0.95, bays: 2 },
      { id: 'gw-left-door', type: 'door', offset: 8.85, width: 0.9, height: 2.35, sillHeight: 0, swingDir: 1, swingSide: -1, isSolidWood: true },
      { id: 'gw-left-tall2', type: 'window', offset: 10.55, width: 0.62, height: 2.05, sillHeight: 0.45, bays: 1, hasHorizontalBars: true },
      { id: 'gw-left-tall1', type: 'window', offset: 12.05, width: 0.62, height: 2.05, sillHeight: 0.45, bays: 1, hasHorizontalBars: true },
    ],
  },
  {
    id: 'gw-porch-left',
    floor: 'ground',
    x1: 0.6,
    z1: -6.5,
    x2: 0.6,
    z2: -4.8,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
  },
  {
    id: 'gw-porch-spine',
    floor: 'ground',
    x1: 5.2,
    z1: -6.5,
    x2: 5.2,
    z2: -4.8,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
  },
  {
    id: 'gw-front-left',
    floor: 'ground',
    x1: 0.6,
    z1: 8.4,
    x2: 5.2,
    z2: 8.4,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
    openings: [
      { id: 'gw-front-win', type: 'window', offset: 1.1, width: 2.6, height: 2.1, sillHeight: 0.35, bays: 3, hasHorizontalBars: true },
    ],
  },
  {
    id: 'gw-step-in',
    floor: 'ground',
    x1: 5.2,
    z1: 8.4,
    x2: 5.2,
    z2: 6.6,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
  },
  {
    id: 'gw-front-entry',
    floor: 'ground',
    x1: 5.2,
    z1: 6.6,
    x2: 11.4,
    z2: 6.6,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
    openings: [
      {
        id: 'gw-main-door',
        type: 'door',
        offset: 0.45,
        width: 1.5,
        height: 2.55,
        sillHeight: 0,
        swingDir: -1,
        swingSide: -1,
        isMainEntry: true,
      },
      { id: 'gw-bed1-win', type: 'window', offset: 2.8, width: 2.9, height: 2.35, sillHeight: 0.25, bays: 3 },
    ],
  },
  {
    id: 'gw-right',
    floor: 'ground',
    x1: 11.4,
    z1: 6.6,
    x2: 11.4,
    z2: -5.0,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
    openings: [
      { id: 'gw-right-tall', type: 'window', offset: 0.45, width: 1.45, height: 2.25, sillHeight: 0.25, bays: 2, hasHorizontalBars: true },
      { id: 'gw-right-door', type: 'door', offset: 2.75, width: 0.9, height: 2.35, sillHeight: 0, swingDir: -1, swingSide: -1, isSolidWood: true },
      { id: 'gw-right-win1', type: 'window', offset: 4.3, width: 1.0, height: 1.45, sillHeight: 0.85, bays: 2, hasHorizontalBars: true },
      { id: 'gw-right-win2', type: 'window', offset: 7.45, width: 1.15, height: 1.4, sillHeight: 0.9, bays: 2 },
      { id: 'gw-right-bath', type: 'window', offset: 9.85, width: 0.7, height: 0.75, sillHeight: 1.65, bays: 1 },
    ],
  },
  {
    id: 'gw-rear-brick',
    floor: 'ground',
    x1: 11.4,
    z1: -5.0,
    x2: 5.2,
    z2: -5.0,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
    openings: [
      { id: 'gw-bath-win', type: 'window', offset: 0.8, width: 0.8, height: 0.75, sillHeight: 1.65, bays: 2 },
      { id: 'gw-rear-win3', type: 'window', offset: 2.7, width: 2.2, height: 1.65, sillHeight: 0.65, bays: 3, hasHorizontalBars: true },
    ],
  },
  {
    id: 'gw-rear-porch',
    floor: 'ground',
    x1: 5.2,
    z1: -4.8,
    x2: 0.6,
    z2: -4.8,
    thickness: 0.22,
    height: 3.1,
    material: 'stucco',
    openings: [
      { id: 'gw-porch-door', type: 'door', offset: 0.45, width: 0.85, height: 2.25, sillHeight: 0, swingDir: 1, swingSide: 1, isHalfGlazed: true },
      { id: 'gw-porch-win', type: 'window', offset: 1.45, width: 1.2, height: 1.55, sillHeight: 0.7, bays: 2, hasHorizontalBars: true },
    ],
  },

  // ================= GROUND FLOOR INTERIOR =================
  {
    id: 'gw-int-stair',
    floor: 'ground',
    x1: 2.4,
    z1: -4.8,
    x2: 2.4,
    z2: 3.8,
    thickness: 0.14,
    height: 3.1,
    material: 'interior',
    openings: [
      { id: 'gw-stair-open', type: 'cased-opening', offset: 6.8, width: 1.2, height: 2.4, sillHeight: 0 },
    ],
  },
  {
    id: 'gw-int-bed1-west',
    floor: 'ground',
    x1: 7.8,
    z1: 1.0,
    x2: 7.8,
    z2: 6.6,
    thickness: 0.14,
    height: 3.1,
    material: 'interior',
    openings: [
      {
        id: 'gw-bed1-door',
        type: 'door',
        offset: 0.55,
        width: 0.9,
        height: 2.2,
        sillHeight: 0,
        swingDir: 1,
        swingSide: -1,
      },
    ],
  },
  {
    id: 'gw-int-bed1-north',
    floor: 'ground',
    x1: 7.8,
    z1: 1.0,
    x2: 11.4,
    z2: 1.0,
    thickness: 0.14,
    height: 3.1,
    material: 'interior',
    openings: [
      {
        id: 'gw-dining-door',
        type: 'door',
        offset: 1.2,
        width: 0.85,
        height: 2.2,
        sillHeight: 0,
        swingDir: -1,
        swingSide: -1,
      },
    ],
  },
  {
    id: 'gw-int-bath1-south',
    floor: 'ground',
    x1: 8.8,
    z1: -2.2,
    x2: 11.4,
    z2: -2.2,
    thickness: 0.14,
    height: 3.1,
    material: 'interior',
    openings: [
      {
        id: 'gw-bath1-door',
        type: 'door',
        offset: 0.6,
        width: 0.8,
        height: 2.2,
        sillHeight: 0,
        swingDir: -1,
        swingSide: -1,
      },
    ],
  },
  {
    id: 'gw-int-bath1-west',
    floor: 'ground',
    x1: 8.8,
    z1: -5.0,
    x2: 8.8,
    z2: -2.2,
    thickness: 0.14,
    height: 3.1,
    material: 'interior',
  },

  // ================= UPPER FLOOR EXTERIOR =================
  {
    id: 'uw-left-master',
    floor: 'upper',
    x1: 1.25,
    z1: 2.6,
    x2: 1.25,
    z2: 8.2,
    thickness: 0.2,
    height: 2.95,
    material: 'stucco',
    openings: [
      { id: 'uw-master-side-win', type: 'window', offset: 1.45, width: 1.85, height: 1.5, sillHeight: 0.75, bays: 3 },
      { id: 'uw-master-arch-slot', type: 'window', offset: 4.95, width: 0.42, height: 1.65, sillHeight: 0.45, bays: 1 },
    ],
  },
  {
    id: 'uw-left-bay',
    floor: 'upper',
    x1: 0.45,
    z1: -3.0,
    x2: 0.45,
    z2: 2.6,
    thickness: 0.22,
    height: 2.72,
    material: 'teak-clad',
    openings: [
      { id: 'uw-bay-win2', type: 'window', offset: 0.65, width: 1.35, height: 1.32, sillHeight: 0.72, bays: 2 },
      { id: 'uw-bay-win3', type: 'window', offset: 2.95, width: 1.95, height: 1.32, sillHeight: 0.72, bays: 3 },
    ],
  },
  {
    id: 'uw-left-rear-cheek',
    floor: 'upper',
    x1: 0.6,
    z1: -6.5,
    x2: 0.6,
    z2: -3.0,
    thickness: 0.22,
    height: 2.86,
    material: 'stucco',
    openings: [
      { id: 'uw-left-louver', type: 'window', offset: 2.15, width: 0.5, height: 0.36, sillHeight: 1.85, bays: 1 },
    ],
  },
  {
    id: 'uw-rear-gable',
    floor: 'upper',
    x1: 0.6,
    z1: -4.8,
    x2: 5.2,
    z2: -4.8,
    thickness: 0.22,
    height: 2.95,
    material: 'stucco',
    openings: [
      { id: 'uw-rear-french', type: 'sliding-door', offset: 1.1, width: 2.4, height: 2.25, sillHeight: 0 },
    ],
  },
  {
    id: 'uw-master-balcony-wall',
    floor: 'upper',
    x1: 0.6,
    z1: 8.2,
    x2: 5.2,
    z2: 8.2,
    thickness: 0.22,
    height: 2.95,
    material: 'stucco',
    openings: [
      {
        id: 'uw-arch-french',
        type: 'sliding-door',
        offset: 1.1,
        width: 2.4,
        height: 2.35,
        sillHeight: 0,
      },
    ],
  },
  {
    id: 'uw-right-rear',
    floor: 'upper',
    x1: 11.0,
    z1: -5.0,
    x2: 5.2,
    z2: -5.0,
    thickness: 0.22,
    height: 2.95,
    material: 'brick',
    trimStart3D: 1.15,
    openings: [
      { id: 'uw-bed3-rear-win3', type: 'window', offset: 2.25, width: 1.9, height: 1.5, sillHeight: 0.8, bays: 3 },
      { id: 'uw-bed3-rear-win', type: 'window', offset: 4.75, width: 0.8, height: 1.5, sillHeight: 0.8, bays: 1 },
    ],
  },
  {
    id: 'uw-right-east',
    floor: 'upper',
    x1: 11.0,
    z1: 6.6,
    x2: 11.0,
    z2: -5.0,
    thickness: 0.22,
    height: 2.95,
    material: 'brick',
    trimStart3D: 1.15,
    trimEnd3D: 1.15,
    openings: [
      { id: 'uw-bed3-east-win4', type: 'window', offset: 1.45, width: 1.85, height: 1.5, sillHeight: 0.78, bays: 4 },
      { id: 'uw-bed3-east-win1', type: 'window', offset: 4.0, width: 0.45, height: 1.45, sillHeight: 0.83, bays: 1 },
      { id: 'uw-bed3-east-win3', type: 'window', offset: 5.15, width: 1.75, height: 1.45, sillHeight: 0.83, bays: 3 },
      { id: 'uw-bed3-east-win2', type: 'window', offset: 8.35, width: 1.25, height: 1.45, sillHeight: 0.83, bays: 2 },
    ],
  },
  {
    id: 'uw-right-front',
    floor: 'upper',
    x1: 5.2,
    z1: 6.6,
    x2: 11.0,
    z2: 6.6,
    thickness: 0.22,
    height: 2.95,
    material: 'brick',
    trimEnd3D: 1.15,
    openings: [
      { id: 'uw-terrace-slide', type: 'sliding-door', offset: 2.6, width: 1.95, height: 2.3, sillHeight: 0 },
    ],
  },

  // ================= UPPER FLOOR INTERIOR =================
  {
    id: 'uw-spine-rear',
    floor: 'upper',
    x1: 5.2,
    z1: -6.5,
    x2: 5.2,
    z2: -4.8,
    thickness: 0.16,
    height: 2.95,
    material: 'stucco',
  },
  {
    id: 'uw-spine',
    floor: 'upper',
    x1: 5.2,
    z1: -4.8,
    x2: 5.2,
    z2: 6.6,
    thickness: 0.16,
    height: 2.95,
    material: 'interior',
    openings: [
      {
        id: 'uw-bed3-door',
        type: 'door',
        offset: 5.7,
        width: 0.9,
        height: 2.2,
        sillHeight: 0,
        swingDir: 1,
        swingSide: -1,
      },
    ],
  },
  {
    id: 'uw-spine-front',
    floor: 'upper',
    x1: 5.2,
    z1: 6.6,
    x2: 5.2,
    z2: 8.2,
    thickness: 0.16,
    height: 2.95,
    material: 'stucco',
    // Avoid overlapping balcony side cheek wall at z >= 8.125 when full shell is shown
    trimEnd3D: 0.08,
  },
  {
    id: 'uw-master-north',
    floor: 'upper',
    x1: 0.6,
    z1: 2.67,
    x2: 5.2,
    z2: 2.67,
    thickness: 0.14,
    height: 2.95,
    material: 'interior',
    openings: [
      {
        id: 'uw-master-door',
        type: 'door',
        offset: 3.57,
        width: 0.9,
        height: 2.2,
        sillHeight: 0,
        swingDir: -1,
        swingSide: 1,
      },
    ],
  },
  {
    id: 'uw-mbath-south',
    floor: 'upper',
    x1: 2.48,
    z1: -0.8,
    x2: 4.05,
    z2: -0.8,
    thickness: 0.14,
    height: 2.95,
    material: 'interior',
    openings: [
      {
        id: 'uw-mbath-door',
        type: 'door',
        offset: 0.67,
        width: 0.75,
        height: 2.2,
        sillHeight: 0,
        swingDir: -1,
        swingSide: 1,
      },
    ],
  },
  {
    id: 'uw-mbath-west',
    floor: 'upper',
    x1: 2.48,
    z1: -0.8,
    x2: 2.48,
    z2: 2.67,
    thickness: 0.14,
    height: 2.95,
    material: 'interior',
  },
  {
    id: 'uw-mbath-east',
    floor: 'upper',
    x1: 4.05,
    z1: -0.8,
    x2: 4.05,
    z2: 2.67,
    thickness: 0.14,
    height: 2.95,
    material: 'interior',
  },
  {
    id: 'uw-bath2-east',
    floor: 'upper',
    x1: 7.6,
    z1: 3.6,
    x2: 7.6,
    z2: 6.6,
    thickness: 0.14,
    height: 2.95,
    material: 'interior',
  },
  {
    id: 'uw-bath2-north',
    floor: 'upper',
    x1: 5.2,
    z1: 3.6,
    x2: 7.6,
    z2: 3.6,
    thickness: 0.14,
    height: 2.95,
    material: 'interior',
    openings: [
      {
        id: 'uw-sbath-door',
        type: 'door',
        offset: 0.25,
        width: 0.75,
        height: 2.2,
        sillHeight: 0,
        swingDir: 1,
        swingSide: 1,
      },
    ],
  },
];

export const FURNITURE: FurnitureDef[] = [
  // Ground Living Room (TV against solid east return wall gw-step-in, clear of gw-front-win)
  { id: 'f-rug-living', floor: 'ground', type: 'rug', x: 3.25, z: 6.8, width: 2.0, depth: 2.4, height: 0.02, rotationY: 0 },
  { id: 'f-sofa-l', floor: 'ground', type: 'sofa-l', x: 2.35, z: 6.75, width: 2.3, depth: 1.45, height: 0.78, rotationY: Math.PI / 2 },
  { id: 'f-armchair', floor: 'ground', type: 'armchair', x: 3.85, z: 5.35, width: 0.85, depth: 0.85, height: 0.78, rotationY: 0.45 },
  { id: 'f-coffee', floor: 'ground', type: 'coffee-table', x: 3.7, z: 6.95, width: 0.95, depth: 0.54, height: 0.38, rotationY: Math.PI / 2 },
  { id: 'f-tv', floor: 'ground', type: 'tv-console', x: 4.86, z: 7.45, width: 1.6, depth: 0.42, height: 0.52, rotationY: Math.PI / 2 },
  { id: 'f-plant-living', floor: 'ground', type: 'plant', x: 1.25, z: 7.75, width: 0.5, depth: 0.5, height: 1.35, rotationY: 0 },

  // Ground Kitchen & Dining
  { id: 'f-kitchen-counter', floor: 'ground', type: 'kitchen-counter', x: 2.84, z: -1.8, width: 3.4, depth: 0.65, height: 0.9, rotationY: Math.PI / 2 },
  { id: 'f-kitchen-island', floor: 'ground', type: 'kitchen-island', x: 4.45, z: -1.8, width: 2.4, depth: 0.9, height: 0.92, rotationY: Math.PI / 2 },
  { id: 'f-dining-table', floor: 'ground', type: 'dining-table', x: 7.3, z: -1.5, width: 2.0, depth: 1.05, height: 0.76, rotationY: 0 },
  { id: 'f-plant-dining', floor: 'ground', type: 'plant', x: 8.15, z: -4.25, width: 0.48, depth: 0.48, height: 1.45, rotationY: 0 },

  // Ground Bedroom 1 & Bath 1 (kept clear of right side door at z: 2.95..3.85 and west door at z: 1.55..2.45)
  { id: 'f-bed1', floor: 'ground', type: 'bed-queen', x: 9.75, z: 5.25, width: 1.7, depth: 2.1, height: 0.95, rotationY: Math.PI },
  { id: 'f-ns1-a', floor: 'ground', type: 'nightstand', x: 8.55, z: 6.0, width: 0.45, depth: 0.4, height: 0.52, rotationY: 0 },
  { id: 'f-ns1-b', floor: 'ground', type: 'nightstand', x: 10.95, z: 6.0, width: 0.45, depth: 0.4, height: 0.52, rotationY: 0 },
  { id: 'f-wardrobe1', floor: 'ground', type: 'wardrobe', x: 8.2, z: 3.7, width: 0.6, depth: 1.8, height: 2.2, rotationY: 0 },
  { id: 'f-toilet1', floor: 'ground', type: 'toilet', x: 9.3, z: -4.45, width: 0.45, depth: 0.68, height: 0.75, rotationY: 0 },
  { id: 'f-vanity1', floor: 'ground', type: 'vanity', x: 10.2, z: -4.55, width: 1.0, depth: 0.5, height: 0.85, rotationY: 0 },
  { id: 'f-shower1', floor: 'ground', type: 'shower', x: 10.75, z: -2.9, width: 1.05, depth: 1.1, height: 2.1, rotationY: 0 },

  // Ground Rear Porch & Carport SUV
  { id: 'f-patio', floor: 'ground', type: 'patio-table', x: 2.75, z: -5.65, width: 0.85, depth: 0.85, height: 0.74, rotationY: 0 },
  { id: 'f-suv', floor: 'ground', type: 'suv', x: 9.3, z: 8.65, width: 1.8, depth: 3.5, height: 1.82, rotationY: 0 },

  // Upper Master Suite
  { id: 'f-rug-master', floor: 'upper', type: 'rug', x: 2.95, z: 5.6, width: 2.2, depth: 2.2, height: 0.02, rotationY: 0 },
  { id: 'f-bed-master', floor: 'upper', type: 'bed-king', x: 2.65, z: 5.6, width: 1.9, depth: 2.1, height: 1.05, rotationY: Math.PI / 2 },
  { id: 'f-ns-m1', floor: 'upper', type: 'nightstand', x: 1.65, z: 4.35, width: 0.45, depth: 0.4, height: 0.52, rotationY: 0 },
  { id: 'f-ns-m2', floor: 'upper', type: 'nightstand', x: 1.65, z: 6.85, width: 0.45, depth: 0.4, height: 0.52, rotationY: 0 },
  { id: 'f-wardrobe-m', floor: 'upper', type: 'wardrobe', x: 4.8, z: 4.9, width: 0.6, depth: 2.2, height: 2.2, rotationY: 0 },

  // Upper Baths
  { id: 'f-vanity-m', floor: 'upper', type: 'vanity', x: 2.81, z: 0.28, width: 1.05, depth: 0.48, height: 0.85, rotationY: Math.PI / 2 },
  { id: 'f-toilet-m', floor: 'upper', type: 'toilet', x: 2.91, z: 1.18, width: 0.45, depth: 0.68, height: 0.75, rotationY: Math.PI / 2 },
  { id: 'f-shower-m', floor: 'upper', type: 'shower', x: 3.08, z: 2.07, width: 1.0, depth: 1.0, height: 2.1, rotationY: 0 },

  { id: 'f-vanity-s', floor: 'upper', type: 'vanity', x: 5.9, z: 6.22, width: 1.0, depth: 0.5, height: 0.85, rotationY: Math.PI },
  { id: 'f-toilet-s', floor: 'upper', type: 'toilet', x: 7.05, z: 6.13, width: 0.45, depth: 0.68, height: 0.75, rotationY: Math.PI },
  { id: 'f-shower-s', floor: 'upper', type: 'shower', x: 7.0, z: 4.2, width: 1.0, depth: 1.0, height: 2.1, rotationY: 0 },

  // Upper Bedroom 3 / Studio
  { id: 'f-bed3', floor: 'upper', type: 'bed-queen', x: 8.6, z: -2.8, width: 1.65, depth: 2.05, height: 0.95, rotationY: 0 },
  { id: 'f-ns3', floor: 'upper', type: 'nightstand', x: 7.4, z: -3.6, width: 0.48, depth: 0.44, height: 0.52, rotationY: 0 },
  { id: 'f-desk3', floor: 'upper', type: 'desk', x: 10.5, z: 2.2, width: 1.8, depth: 0.65, height: 0.75, rotationY: Math.PI / 2 },
  { id: 'f-wardrobe3', floor: 'upper', type: 'wardrobe', x: 5.62, z: -2.2, width: 0.6, depth: 2.2, height: 2.2, rotationY: 0 },

  // Upper Balconies Plants (kept strictly inside clear balcony deck bounds)
  { id: 'f-plant-bal1', floor: 'upper', type: 'plant', x: 1.92, z: 8.67, width: 0.42, depth: 0.42, height: 0.75, rotationY: 0 },
  { id: 'f-plant-bal2', floor: 'upper', type: 'plant', x: 3.88, z: 8.67, width: 0.42, depth: 0.42, height: 0.75, rotationY: 0 },
  { id: 'f-plant-ter', floor: 'upper', type: 'plant', x: 10.35, z: 7.45, width: 0.48, depth: 0.48, height: 1.15, rotationY: 0 },
];

export const DIMENSION_CHAINS: DimensionChain[] = [
  {
    id: 'dim-g-top',
    floor: 'ground',
    orientation: 'horizontal',
    linePos: -7.6,
    anchorPos: -6.5,
    ticks: [0.6, 5.2, 8.8, 11.4],
    totalSpan: [0.6, 11.4],
  },
  {
    id: 'dim-g-right',
    floor: 'ground',
    orientation: 'vertical',
    linePos: 12.4,
    anchorPos: 11.4,
    ticks: [-5.0, 1.0, 6.6, 10.5],
    totalSpan: [-5.0, 10.5],
  },
  {
    id: 'dim-g-left',
    floor: 'ground',
    orientation: 'vertical',
    linePos: -0.5,
    anchorPos: 0.6,
    ticks: [-6.5, -4.8, 3.8, 8.4],
    totalSpan: [-6.5, 8.4],
  },
  {
    id: 'dim-u-top',
    floor: 'upper',
    orientation: 'horizontal',
    linePos: -7.5,
    anchorPos: -6.5,
    ticks: [0.6, 2.48, 4.05, 5.2, 11.0],
    totalSpan: [0.6, 11.0],
  },
  {
    id: 'dim-u-right',
    floor: 'upper',
    orientation: 'vertical',
    linePos: 12.1,
    anchorPos: 11.0,
    ticks: [-5.0, 3.6, 6.6, 8.2],
    totalSpan: [-5.0, 8.2],
  },
  {
    id: 'dim-u-left',
    floor: 'upper',
    orientation: 'vertical',
    linePos: -0.5,
    anchorPos: 0.6,
    ticks: [-6.5, -4.8, 2.67, 8.2, 9.2],
    totalSpan: [-6.5, 9.2],
  },
];

export const ROOM_VIEW_PRESETS: RoomViewPreset[] = [
  {
    id: 'living',
    label: 'Living room',
    floor: 'ground',
    cameraPos: [2.1, 1.65, 5.2],
    cameraTarget: [3.6, 1.25, 7.0],
    walkPos: [4.5, 1.65, 4.3],
    walkYaw: 0.7,
  },
  {
    id: 'entry',
    label: 'Entry foyer',
    floor: 'ground',
    cameraPos: [6.4, 1.65, 4.85],
    cameraTarget: [5.4, 1.45, 1.6],
    walkPos: [6.2, 1.65, 5.4],
    walkYaw: 0.25,
  },
  {
    id: 'kitchen',
    label: 'Kitchen & Dining',
    floor: 'ground',
    cameraPos: [5.6, 1.65, -1.75],
    cameraTarget: [4.3, 1.46, -4.0],
    walkPos: [7.6, 1.65, -0.2],
    walkYaw: Math.PI / 2,
  },
  {
    id: 'bedroom1',
    label: 'Bedroom 1',
    floor: 'ground',
    cameraPos: [9.75, 1.65, 3.4],
    cameraTarget: [9.5, 1.15, 5.3],
    walkPos: [9.6, 1.65, 3.0],
    walkYaw: -Math.PI / 2,
  },
  {
    id: 'master',
    label: 'Master Suite',
    floor: 'upper',
    cameraPos: [3.95, 4.95, 6.6],
    cameraTarget: [2.4, 4.45, 5.4],
    walkPos: [3.85, 4.95, 3.65],
    walkYaw: 1.1,
  },
  {
    id: 'balcony',
    label: 'Arch Balcony',
    floor: 'upper',
    cameraPos: [2.9, 4.95, 8.65],
    cameraTarget: [2.3, 4.45, 9.4],
    walkPos: [2.9, 4.95, 8.72],
    walkYaw: Math.PI,
  },
  {
    id: 'bedroom3',
    label: 'Bedroom 3',
    floor: 'upper',
    cameraPos: [8.25, 4.95, 0.0],
    cameraTarget: [8.6, 4.45, -2.8],
    walkPos: [6.4, 4.95, 2.0],
    walkYaw: -2.4,
  },
];



