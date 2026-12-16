import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DIMENSION_CHAINS,
  FURNITURE,
  ROOM_VIEW_PRESETS,
  ROOMS,
  STAIRS,
  WALLS,
  type FloorId,
  type FloorMaterial,
  type FurnitureDef,
  type OpeningDef,
  type RoomDef,
  type WallDef,
} from '../data/houseModel';

interface PlanView2DProps {
  floor: FloorId;
  showFurniture: boolean;
  showDimensions: boolean;
  zoom: number;
  onZoomChange: (next: number) => void;
  onJumpToRoom?: (presetId: string) => void;
}

const FLOOR_MATERIAL_LABELS: Record<FloorMaterial, string> = {
  wood: 'Engineered Oak',
  terrazzo: 'Terrazzo',
  tile: 'Ceramic Tile',
  deck: 'Timber Deck',
  paver: 'Stone Paver',
  terracotta: 'Terracotta Tile',
};

const ROOM_TO_PRESET: Record<string, string> = {
  'g-living': 'living',
  'g-foyer': 'entry',
  'g-kitchen': 'kitchen',
  'g-dining': 'kitchen',
  'g-bed1': 'bedroom1',
  'u-master': 'master',
  'u-balcony': 'balcony',
  'u-bed3': 'bedroom3',
};

const COMPACT_LABEL_ROOMS = new Set([
  'g-foyer',
  'g-bath1',
  'u-bath-master',
  'u-bath-shared',
  'u-gallery',
]);

const SCALE = 52; // SVG pixels per meter

function renderWallAndOpenings(wall: WallDef) {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.001) return null;

  const ux = dx / len;
  const uz = dz / len;
  // Normal vector (pointing right of wall direction)
  const nx = -uz;
  const nz = ux;
  const halfT = wall.thickness / 2;

  const openings = [...(wall.openings ?? [])].sort((a, b) => a.offset - b.offset);

  // Build solid wall segments between openings
  const segments: Array<[number, number]> = [];
  let cursor = 0;
  for (const op of openings) {
    if (op.offset > cursor + 0.005) {
      segments.push([cursor, op.offset]);
    }
    cursor = Math.max(cursor, op.offset + op.width);
  }
  if (cursor < len - 0.005) {
    segments.push([cursor, len]);
  }

  const wallFill =
    wall.material === 'brick'
      ? '#6b3322'
      : wall.material === 'teak-clad'
        ? '#734729'
        : '#18181b';

  return (
    <g key={wall.id}>
      {segments.map(([s, e], idx) => {
        const ax = wall.x1 + ux * s;
        const az = wall.z1 + uz * s;
        const bx = wall.x1 + ux * e;
        const bz = wall.z1 + uz * e;
        const pts = [
          `${(ax + nx * halfT) * SCALE},${(az + nz * halfT) * SCALE}`,
          `${(bx + nx * halfT) * SCALE},${(bz + nz * halfT) * SCALE}`,
          `${(bx - nx * halfT) * SCALE},${(bz - nz * halfT) * SCALE}`,
          `${(ax - nx * halfT) * SCALE},${(az - nz * halfT) * SCALE}`,
        ].join(' ');
        return (
          <polygon
            key={`${wall.id}-seg-${idx}`}
            points={pts}
            fill={wallFill}
            stroke="#18181b"
            strokeWidth={0.8}
          />
        );
      })}

      {openings.map((op) =>
        renderOpening(wall, op, ux, uz, nx, nz, halfT)
      )}
    </g>
  );
}

function renderOpening(
  wall: WallDef,
  op: OpeningDef,
  ux: number,
  uz: number,
  nx: number,
  nz: number,
  halfT: number
) {
  const sx = wall.x1 + ux * op.offset;
  const sz = wall.z1 + uz * op.offset;
  const ex = wall.x1 + ux * (op.offset + op.width);
  const ez = wall.z1 + uz * (op.offset + op.width);

  if (op.type === 'window') {
    const frameT = halfT * 0.6;
    return (
      <g key={op.id}>
        {/* Outer sill lines */}
        <line
          x1={(sx + nx * halfT) * SCALE}
          y1={(sz + nz * halfT) * SCALE}
          x2={(ex + nx * halfT) * SCALE}
          y2={(ez + nz * halfT) * SCALE}
          stroke="#18181b"
          strokeWidth={1.1}
        />
        <line
          x1={(sx - nx * halfT) * SCALE}
          y1={(sz - nz * halfT) * SCALE}
          x2={(ex - nx * halfT) * SCALE}
          y2={(ez - nz * halfT) * SCALE}
          stroke="#18181b"
          strokeWidth={1.1}
        />
        {/* Glass double lines */}
        <line
          x1={(sx + nx * frameT * 0.25) * SCALE}
          y1={(sz + nz * frameT * 0.25) * SCALE}
          x2={(ex + nx * frameT * 0.25) * SCALE}
          y2={(ez + nz * frameT * 0.25) * SCALE}
          stroke="#404040"
          strokeWidth={0.9}
        />
        <line
          x1={(sx - nx * frameT * 0.25) * SCALE}
          y1={(sz - nz * frameT * 0.25) * SCALE}
          x2={(ex - nx * frameT * 0.25) * SCALE}
          y2={(ez - nz * frameT * 0.25) * SCALE}
          stroke="#404040"
          strokeWidth={0.9}
        />
      </g>
    );
  }

  if (op.type === 'sliding-door') {
    const midX = (sx + ex) / 2;
    const midZ = (sz + ez) / 2;
    return (
      <g key={op.id}>
        <line
          x1={(sx + nx * halfT * 0.8) * SCALE}
          y1={(sz + nz * halfT * 0.8) * SCALE}
          x2={(ex + nx * halfT * 0.8) * SCALE}
          y2={(ez + nz * halfT * 0.8) * SCALE}
          stroke="#737373"
          strokeWidth={0.8}
          strokeDasharray="3 2"
        />
        <line
          x1={(sx - nx * halfT * 0.8) * SCALE}
          y1={(sz - nz * halfT * 0.8) * SCALE}
          x2={(ex - nx * halfT * 0.8) * SCALE}
          y2={(ez - nz * halfT * 0.8) * SCALE}
          stroke="#737373"
          strokeWidth={0.8}
          strokeDasharray="3 2"
        />
        {/* Two overlapping panels */}
        <line
          x1={(sx + nx * 0.03) * SCALE}
          y1={(sz + nz * 0.03) * SCALE}
          x2={(midX + ux * 0.08 + nx * 0.03) * SCALE}
          y2={(midZ + uz * 0.08 + nz * 0.03) * SCALE}
          stroke="#18181b"
          strokeWidth={2}
        />
        <line
          x1={(midX - ux * 0.08 - nx * 0.03) * SCALE}
          y1={(midZ - uz * 0.08 - nz * 0.03) * SCALE}
          x2={(ex - nx * 0.03) * SCALE}
          y2={(ez - nz * 0.03) * SCALE}
          stroke="#18181b"
          strokeWidth={2}
        />
      </g>
    );
  }

  if (op.type === 'cased-opening') {
    return (
      <line
        key={op.id}
        x1={sx * SCALE}
        y1={sz * SCALE}
        x2={ex * SCALE}
        y2={ez * SCALE}
        stroke="#a3a3a3"
        strokeWidth={0.9}
        strokeDasharray="4 3"
      />
    );
  }

  // Standard hinged door with CAD swing arc
  const swingSide = op.swingSide ?? 1;
  const swingDir = op.swingDir ?? 1;
  const hingeX = swingDir === 1 ? sx : ex;
  const hingeZ = swingDir === 1 ? sz : ez;
  const tipClosedX = swingDir === 1 ? ex : sx;
  const tipClosedZ = swingDir === 1 ? ez : sz;
  const tipOpenX = hingeX + nx * swingSide * op.width;
  const tipOpenZ = hingeZ + nz * swingSide * op.width;

  const r = op.width * SCALE;
  const sweepFlag =
    (ux * (nz * swingSide) - uz * (nx * swingSide)) * swingDir > 0 ? 1 : 0;

  return (
    <g key={op.id}>
      {/* Door leaf */}
      <line
        x1={hingeX * SCALE}
        y1={hingeZ * SCALE}
        x2={tipOpenX * SCALE}
        y2={tipOpenZ * SCALE}
        stroke="#18181b"
        strokeWidth={1.8}
      />
      {/* Swing arc */}
      <path
        d={`M ${tipOpenX * SCALE} ${tipOpenZ * SCALE} A ${r} ${r} 0 0 ${sweepFlag} ${tipClosedX * SCALE} ${tipClosedZ * SCALE}`}
        fill="none"
        stroke="#737373"
        strokeWidth={0.9}
        strokeDasharray="3 2"
      />
    </g>
  );
}

function renderFurnitureCAD(f: FurnitureDef) {
  const cx = f.x * SCALE;
  const cz = f.z * SCALE;
  const w = f.width * SCALE;
  const d = f.depth * SCALE;
  const deg = (-f.rotationY * 180) / Math.PI;

  const stroke = '#404040';
  const fill = '#ffffff';

  let shape: React.ReactNode = null;

  switch (f.type) {
    case 'rug':
      shape = (
        <rect
          x={-w / 2}
          y={-d / 2}
          width={w}
          height={d}
          fill="none"
          stroke="#d4d4d8"
          strokeWidth={0.8}
          strokeDasharray="4 3"
        />
      );
      break;
    case 'sofa-l':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d * 0.56} rx={3} fill={fill} stroke={stroke} strokeWidth={1.1} />
          <rect x={w / 2 - w * 0.36} y={-d / 2} width={w * 0.36} height={d} rx={3} fill={fill} stroke={stroke} strokeWidth={1.1} />
          <line x1={-w / 2 + 4} y1={-d / 2 + 5} x2={w / 2 - 4} y2={-d / 2 + 5} stroke={stroke} strokeWidth={0.7} />
        </g>
      );
      break;
    case 'armchair':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={4} fill={fill} stroke={stroke} strokeWidth={1.1} />
          <rect x={-w / 2 + 5} y={-d / 2 + 5} width={w - 10} height={d - 12} rx={2} fill="none" stroke={stroke} strokeWidth={0.7} />
        </g>
      );
      break;
    case 'coffee-table':
    case 'tv-console':
    case 'nightstand':
    case 'kitchen-counter':
      shape = (
        <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={1.1} />
      );
      if (f.type === 'kitchen-counter') {
        shape = (
          <g>
            <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={fill} stroke={stroke} strokeWidth={1.1} />
            {/* 4-burner stove */}
            <rect x={-w / 2 + 12} y={-d / 2 + 5} width={28} height={d - 10} fill="none" stroke={stroke} strokeWidth={0.8} />
            <circle cx={-w / 2 + 20} cy={-5} r={3.5} fill="none" stroke={stroke} strokeWidth={0.8} />
            <circle cx={-w / 2 + 32} cy={-5} r={3.5} fill="none" stroke={stroke} strokeWidth={0.8} />
            <circle cx={-w / 2 + 20} cy={5} r={3.5} fill="none" stroke={stroke} strokeWidth={0.8} />
            <circle cx={-w / 2 + 32} cy={5} r={3.5} fill="none" stroke={stroke} strokeWidth={0.8} />
            {/* Sink */}
            <rect x={0} y={-d / 2 + 6} width={28} height={d - 12} rx={2} fill="none" stroke={stroke} strokeWidth={0.8} />
            <circle cx={14} cy={0} r={2} fill={stroke} />
          </g>
        );
      }
      break;
    case 'desk':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={1.5} fill={fill} stroke={stroke} strokeWidth={1.1} />
          {/* Desk chair */}
          <rect x={-10} y={-d / 2 - 14} width={20} height={11} rx={3} fill={fill} stroke={stroke} strokeWidth={0.9} />
        </g>
      );
      break;
    case 'kitchen-island':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={2} fill={fill} stroke={stroke} strokeWidth={1.1} />
          {[-w * 0.3, 0, w * 0.3].map((sx, i) => (
            <circle key={i} cx={sx} cy={d / 2 + 9} r={6.5} fill={fill} stroke={stroke} strokeWidth={1} />
          ))}
        </g>
      );
      break;
    case 'dining-table':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={3} fill={fill} stroke={stroke} strokeWidth={1.1} />
          {[-w * 0.28, 0, w * 0.28].map((sx, i) => (
            <React.Fragment key={i}>
              <rect x={sx - 7} y={-d / 2 - 9} width={14} height={7} rx={2} fill={fill} stroke={stroke} strokeWidth={0.9} />
              <rect x={sx - 7} y={d / 2 + 2} width={14} height={7} rx={2} fill={fill} stroke={stroke} strokeWidth={0.9} />
            </React.Fragment>
          ))}
        </g>
      );
      break;
    case 'bed-king':
    case 'bed-queen':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={3} fill={fill} stroke={stroke} strokeWidth={1.1} />
          {/* Headboard */}
          <rect x={-w / 2} y={-d / 2} width={w} height={6} fill="#e5e5e5" stroke={stroke} strokeWidth={0.9} />
          {/* Pillows */}
          <rect x={-w / 2 + 6} y={-d / 2 + 10} width={w / 2 - 9} height={15} rx={3} fill="none" stroke={stroke} strokeWidth={0.8} />
          <rect x={3} y={-d / 2 + 10} width={w / 2 - 9} height={15} rx={3} fill="none" stroke={stroke} strokeWidth={0.8} />
          {/* Blanket fold */}
          <line x1={-w / 2} y1={-d / 2 + 34} x2={w / 2} y2={-d / 2 + 34} stroke={stroke} strokeWidth={0.8} />
        </g>
      );
      break;
    case 'wardrobe':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={fill} stroke={stroke} strokeWidth={1.1} />
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} stroke="#a3a3a3" strokeWidth={0.7} />
          <line x1={w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} stroke="#a3a3a3" strokeWidth={0.7} />
        </g>
      );
      break;
    case 'toilet':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d * 0.32} rx={2} fill={fill} stroke={stroke} strokeWidth={1} />
          <ellipse cx={0} cy={d * 0.14} rx={w * 0.42} ry={d * 0.34} fill={fill} stroke={stroke} strokeWidth={1} />
        </g>
      );
      break;
    case 'vanity':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill={fill} stroke={stroke} strokeWidth={1} />
          <ellipse cx={0} cy={0} rx={w * 0.26} ry={d * 0.34} fill="none" stroke={stroke} strokeWidth={0.8} />
        </g>
      );
      break;
    case 'shower':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="none" stroke={stroke} strokeWidth={1} />
          <line x1={-w / 2} y1={-d / 2} x2={w / 2} y2={d / 2} stroke="#a3a3a3" strokeWidth={0.7} />
          <line x1={w / 2} y1={-d / 2} x2={-w / 2} y2={d / 2} stroke="#a3a3a3" strokeWidth={0.7} />
          <circle cx={0} cy={0} r={3} fill="none" stroke={stroke} strokeWidth={0.8} />
        </g>
      );
      break;
    case 'patio-table':
      shape = (
        <g>
          <circle cx={0} cy={0} r={w * 0.4} fill={fill} stroke={stroke} strokeWidth={1.1} />
          {[0, 90, 180, 270].map((a) => (
            <circle
              key={a}
              cx={Math.cos((a * Math.PI) / 180) * (w * 0.56)}
              cy={Math.sin((a * Math.PI) / 180) * (w * 0.56)}
              r={7}
              fill={fill}
              stroke={stroke}
              strokeWidth={0.9}
            />
          ))}
        </g>
      );
      break;
    case 'plant':
      shape = (
        <g>
          <circle cx={0} cy={0} r={w * 0.45} fill="#ffffff" stroke={stroke} strokeWidth={0.9} />
          {[0, 45, 90, 135].map((a) => (
            <line
              key={a}
              x1={-Math.cos((a * Math.PI) / 180) * (w * 0.45)}
              y1={-Math.sin((a * Math.PI) / 180) * (w * 0.45)}
              x2={Math.cos((a * Math.PI) / 180) * (w * 0.45)}
              y2={Math.sin((a * Math.PI) / 180) * (w * 0.45)}
              stroke={stroke}
              strokeWidth={0.7}
            />
          ))}
        </g>
      );
      break;
    case 'suv':
      shape = (
        <g>
          <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={8} fill="#fafafa" stroke="#737373" strokeWidth={1.1} strokeDasharray="5 3" />
          <rect x={-w / 2 + 8} y={-d / 2 + 26} width={w - 16} height={d - 58} rx={4} fill="none" stroke="#a3a3a3" strokeWidth={0.8} />
        </g>
      );
      break;
  }

  return (
    <g key={f.id} transform={`translate(${cx}, ${cz}) rotate(${deg})`}>
      {shape}
    </g>
  );
}

export const PlanView2D: React.FC<PlanView2DProps> = ({
  floor,
  showFurniture,
  showDimensions,
  zoom,
  onZoomChange,
  onJumpToRoom,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredRoomId, setHoveredRoomId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const dragMovedRef = useRef(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const viewBoxW = 14.8 * SCALE;
  const viewBoxH = 20.6 * SCALE;
  const originX = -1.4 * SCALE;
  const originY = -8.6 * SCALE;

  useEffect(() => {
    const container = containerRef.current;
    const svg = svgRef.current;
    if (!container || !svg || typeof ResizeObserver === 'undefined') return;

    const updateSizes = () => {
      setContainerSize({ w: container.clientWidth, h: container.clientHeight });
      setSvgSize({ w: svg.clientWidth, h: svg.clientHeight });
    };
    updateSizes();

    const observer = new ResizeObserver(updateSizes);
    observer.observe(container);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const clampPan = useCallback(
    (nextX: number, nextY: number, targetZoom = zoom) => {
      const { w: viewW, h: viewH } = containerSize;
      const { w: svgW, h: svgH } = svgSize;
      if (viewW === 0 || viewH === 0 || svgW === 0 || svgH === 0) {
        return { x: nextX, y: nextY };
      }

      const aspect = viewBoxW / viewBoxH;
      const fittedW = svgW / svgH > aspect ? svgH * aspect : svgW;
      const fittedH = svgW / svgH > aspect ? svgH : svgW / aspect;
      const scale = targetZoom / 100;
      const planW = fittedW * scale;
      const planH = fittedH * scale;

      const maxPanX =
        planW <= viewW
          ? Math.max(0, (viewW - planW) / 2)
          : (planW - viewW) / 2 + 64;
      const maxPanY =
        planH <= viewH
          ? Math.max(0, (viewH - planH) / 2 - 16)
          : (planH - viewH) / 2 + 72;

      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, nextX)),
        y: Math.max(-maxPanY, Math.min(maxPanY, nextY)),
      };
    },
    [containerSize, svgSize, zoom, viewBoxW, viewBoxH]
  );

  const effectivePan = clampPan(pan.x, pan.y, zoom);

  const floorRooms = ROOMS.filter((r) => r.floor === floor);
  const floorWalls = WALLS.filter((w) => w.floor === floor);
  const floorFurniture = FURNITURE.filter((f) => f.floor === floor);
  const floorStairs = STAIRS.filter((s) => s.floor === floor);
  const floorDims = DIMENSION_CHAINS.filter((d) => d.floor === floor);

  const selectedRoom: RoomDef | undefined = floorRooms.find((r) => r.id === selectedRoomId);
  const selectedPresetId = selectedRoom ? ROOM_TO_PRESET[selectedRoom.id] : undefined;
  const selectedPreset = selectedPresetId
    ? ROOM_VIEW_PRESETS.find((p) => p.id === selectedPresetId)
    : undefined;

  const isTransformed = effectivePan.x !== 0 || effectivePan.y !== 0 || zoom !== 100;

  const resetView = () => {
    setPan({ x: 0, y: 0 });
    onZoomChange(100);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragMovedRef.current = false;
    setIsDragging(true);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: effectivePan.x,
      origY: effectivePan.y,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragMovedRef.current = true;
    }
    setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY > 0 ? -10 : 10;
    const nextZoom = Math.min(220, Math.max(50, zoom + delta));
    onZoomChange(nextZoom);
  };

  const gridStep = 26 * (zoom / 100);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-white select-none overflow-hidden cursor-grab active:cursor-grabbing"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={resetView}
      onWheel={handleWheel}
    >
      {/* Infinite architectural paper grid synced to pan & zoom */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #000 1px, transparent 1px), linear-gradient(to bottom, #000 1px, transparent 1px)',
          backgroundSize: `${gridStep}px ${gridStep}px`,
          backgroundPosition: `calc(50% + ${effectivePan.x}px) calc(50% + ${effectivePan.y}px)`,
        }}
      />

      <div
        className={`w-full h-full flex items-center justify-center ${
          isDragging ? '' : 'transition-transform duration-75'
        }`}
        style={{
          transform: `translate(${effectivePan.x}px, ${effectivePan.y}px) scale(${zoom / 100})`,
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`${originX} ${originY} ${viewBoxW} ${viewBoxH}`}
          className="w-[min(88vw,960px)] h-[min(78vh,740px)] overflow-visible"
        >
          <defs>
            <pattern id="paverPattern" width="12" height="12" patternUnits="userSpaceOnUse">
              <rect width="10" height="10" x="1" y="1" fill="none" stroke="#d4d4d8" strokeWidth="0.7" />
            </pattern>
            <pattern id="deckPattern" width="8" height="24" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="24" stroke="#e4e4e7" strokeWidth="0.8" />
            </pattern>
            <pattern id="terracottaPattern" width="14" height="14" patternUnits="userSpaceOnUse">
              <rect width="14" height="14" fill="#faf3ee" />
              <path d="M 14 0 L 0 0 0 14" fill="none" stroke="#e6cfc2" strokeWidth="0.7" />
            </pattern>
          </defs>

          {/* Room Floor Fills */}
          {floorRooms.map((r) => {
            let fill = '#ffffff';
            if (r.floorMaterial === 'paver') fill = 'url(#paverPattern)';
            if (r.floorMaterial === 'deck') fill = 'url(#deckPattern)';
            if (r.floorMaterial === 'terracotta') fill = 'url(#terracottaPattern)';
            if (r.floorMaterial === 'tile') fill = '#fafafa';
            const isHovered = hoveredRoomId === r.id;
            const isSelected = selectedRoomId === r.id;
            return (
              <g key={r.id}>
                <rect
                  x={r.x * SCALE}
                  y={r.z * SCALE}
                  width={r.width * SCALE}
                  height={r.depth * SCALE}
                  fill={fill}
                  stroke="#e5e5e5"
                  strokeWidth={0.6}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredRoomId(r.id)}
                  onMouseLeave={() => setHoveredRoomId((prev) => (prev === r.id ? null : prev))}
                  onClick={() => {
                    if (!dragMovedRef.current) {
                      setSelectedRoomId((prev) => (prev === r.id ? null : r.id));
                    }
                  }}
                />
                {(isHovered || isSelected) && (
                  <rect
                    x={r.x * SCALE}
                    y={r.z * SCALE}
                    width={r.width * SCALE}
                    height={r.depth * SCALE}
                    fill={isSelected ? 'rgba(185, 90, 60, 0.09)' : 'rgba(24, 24, 27, 0.04)'}
                    stroke={isSelected ? '#b95a3c' : '#a3a3a3'}
                    strokeWidth={isSelected ? 1.5 : 0.9}
                    className="pointer-events-none"
                  />
                )}
              </g>
            );
          })}

          {/* Carport Canopy Dashed Overhead Projection & Porch Steps (Ground Floor) */}
          {floor === 'ground' && (
            <g className="pointer-events-none">
              {/* Back Porch Steps (z: -7.22..-6.5) */}
              <rect
                x={1.6 * SCALE}
                y={-7.22 * SCALE}
                width={3.2 * SCALE}
                height={0.72 * SCALE}
                fill="url(#terracottaPattern)"
                stroke="#18181b"
                strokeWidth={0.9}
              />
              <line x1={1.6 * SCALE} y1={-6.86 * SCALE} x2={4.8 * SCALE} y2={-6.86 * SCALE} stroke="#525252" strokeWidth={0.8} />
              <line x1={1.6 * SCALE} y1={-6.5 * SCALE} x2={4.8 * SCALE} y2={-6.5 * SCALE} stroke="#525252" strokeWidth={0.8} />
              <path
                d={`M ${5.2 * SCALE} ${6.6 * SCALE} L ${5.2 * SCALE} ${10.0 * SCALE} Q ${5.2 * SCALE} ${10.5 * SCALE} ${5.7 * SCALE} ${10.5 * SCALE} L ${11.4 * SCALE} ${10.5 * SCALE} L ${11.4 * SCALE} ${6.6 * SCALE}`}
                fill="none"
                stroke="#737373"
                strokeWidth={1.1}
                strokeDasharray="6 4"
              />
              <text
                x={6.7 * SCALE}
                y={10.18 * SCALE}
                textAnchor="middle"
                fontSize={8.5}
                fill="#737373"
                fontStyle="italic"
                stroke="#ffffff"
                strokeWidth={3}
                paintOrder="stroke"
              >
                Canopy overhead
              </text>
            </g>
          )}

          {/* Upper Balconies & Side Terrace Projections */}
          {floor === 'upper' && (
            <g className="pointer-events-none">
              <rect
                x={1.2 * SCALE}
                y={8.2 * SCALE}
                width={3.4 * SCALE}
                height={1.2 * SCALE}
                fill="url(#deckPattern)"
                stroke="#18181b"
                strokeWidth={1.4}
              />
              {/* Left Recessed Balcony Strip behind parapet */}
              <rect
                x={0.6 * SCALE}
                y={2.6 * SCALE}
                width={0.65 * SCALE}
                height={5.6 * SCALE}
                fill="url(#deckPattern)"
                stroke="#18181b"
                strokeWidth={1.4}
              />
              {/* Back Balcony Railing Line */}
              <line
                x1={0.6 * SCALE}
                y1={-6.5 * SCALE}
                x2={5.2 * SCALE}
                y2={-6.5 * SCALE}
                stroke="#18181b"
                strokeWidth={2.2}
              />
            </g>
          )}

          {/* Stairs */}
          {floorStairs.map((s) => {
            const stepD = (s.depth * SCALE) / s.steps;
            const isUpper = s.floor === 'upper';
            const cx = (s.x + s.width / 2) * SCALE;
            const topY = (s.z + 0.32) * SCALE;
            const botY = (s.z + s.depth - 0.32) * SCALE;
            const badgeY = isUpper ? (s.z + 0.25) * SCALE : (s.z + s.depth - 0.25) * SCALE;
            return (
              <g key={s.id} className="pointer-events-none">
                <rect
                  x={s.x * SCALE}
                  y={s.z * SCALE}
                  width={s.width * SCALE}
                  height={s.depth * SCALE}
                  fill="#fafafa"
                  stroke="#18181b"
                  strokeWidth={1.2}
                />
                {Array.from({ length: s.steps - 1 }).map((_, idx) => (
                  <line
                    key={idx}
                    x1={s.x * SCALE}
                    y1={s.z * SCALE + (idx + 1) * stepD}
                    x2={(s.x + s.width) * SCALE}
                    y2={s.z * SCALE + (idx + 1) * stepD}
                    stroke="#525252"
                    strokeWidth={0.8}
                  />
                ))}
                {/* Diagonal architectural break line */}
                <line
                  x1={s.x * SCALE}
                  y1={(s.z + s.depth * 0.54) * SCALE}
                  x2={(s.x + s.width) * SCALE}
                  y2={(s.z + s.depth * 0.44) * SCALE}
                  stroke="#18181b"
                  strokeWidth={1.1}
                />
                {/* Direction Arrow (UP on ground, DN on upper) */}
                <line
                  x1={cx}
                  y1={botY}
                  x2={cx}
                  y2={topY}
                  stroke="#18181b"
                  strokeWidth={1.2}
                />
                {isUpper ? (
                  <polyline
                    points={`${cx - 0.16 * SCALE},${botY - 0.18 * SCALE} ${cx},${botY} ${cx + 0.16 * SCALE},${botY - 0.18 * SCALE}`}
                    fill="none"
                    stroke="#18181b"
                    strokeWidth={1.2}
                  />
                ) : (
                  <polyline
                    points={`${cx - 0.16 * SCALE},${topY + 0.18 * SCALE} ${cx},${topY} ${cx + 0.16 * SCALE},${topY + 0.18 * SCALE}`}
                    fill="none"
                    stroke="#18181b"
                    strokeWidth={1.2}
                  />
                )}
                {/* White pill badge so text never overlaps tread lines */}
                <rect
                  x={cx - 13}
                  y={badgeY - 7}
                  width={26}
                  height={14}
                  rx={3}
                  fill="#ffffff"
                  stroke="#d4d4d8"
                  strokeWidth={0.7}
                />
                <text
                  x={cx}
                  y={badgeY + 0.5}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={9}
                  fill="#18181b"
                  fontWeight={600}
                >
                  {isUpper ? 'DN' : 'UP'}
                </text>
              </g>
            );
          })}

          {/* Furniture */}
          {showFurniture && floorFurniture.map((f) => renderFurnitureCAD(f))}

          {/* Walls & Openings */}
          {floorWalls.map((w) => renderWallAndOpenings(w))}

          {/* Room Labels + Area */}
          {floorRooms.map((r) => {
            const isCompact = COMPACT_LABEL_ROOMS.has(r.id);
            const area = (r.width * r.depth).toFixed(1);
            const lx = (r.labelX ?? r.x + r.width / 2) * SCALE;
            const lz = (r.labelZ ?? r.z + r.depth / 2) * SCALE;
            return (
              <g key={`lbl-${r.id}`} className="pointer-events-none">
                <text
                  x={lx}
                  y={isCompact ? lz : lz - 5}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={isCompact ? 9.5 : 10.5}
                  fontWeight={600}
                  fill={selectedRoomId === r.id ? '#b95a3c' : '#262626'}
                  stroke="#ffffff"
                  strokeWidth={3.5}
                  paintOrder="stroke"
                >
                  {r.name}
                </text>
                {!isCompact && (
                  <text
                    x={lx}
                    y={lz + 7}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={8.5}
                    fontWeight={500}
                    fill="#737373"
                    stroke="#ffffff"
                    strokeWidth={3}
                    paintOrder="stroke"
                  >
                    {area} m²
                  </text>
                )}
              </g>
            );
          })}

          {/* Dimension Chains */}
          {showDimensions &&
            floorDims.map((dim) => {
              const isH = dim.orientation === 'horizontal';
              const linePx = dim.linePos * SCALE;
              const anchorPx = dim.anchorPos * SCALE;
              const dir = dim.linePos < dim.anchorPos ? -1 : 1;

              return (
                <g key={dim.id} className="pointer-events-none">
                  {/* Main chain line */}
                  <line
                    x1={isH ? dim.ticks[0] * SCALE : linePx}
                    y1={isH ? linePx : dim.ticks[0] * SCALE}
                    x2={isH ? dim.ticks[dim.ticks.length - 1] * SCALE : linePx}
                    y2={isH ? linePx : dim.ticks[dim.ticks.length - 1] * SCALE}
                    stroke="#525252"
                    strokeWidth={0.85}
                  />

                  {/* Extension lines & 45-deg CAD ticks */}
                  {dim.ticks.map((t, i) => {
                    const tp = t * SCALE;
                    return (
                      <g key={i}>
                        <line
                          x1={isH ? tp : anchorPx}
                          y1={isH ? anchorPx : tp}
                          x2={isH ? tp : linePx + dir * 6}
                          y2={isH ? linePx + dir * 6 : tp}
                          stroke="#a3a3a3"
                          strokeWidth={0.65}
                        />
                        <line
                          x1={(isH ? tp : linePx) - 3.5}
                          y1={(isH ? linePx : tp) + 3.5}
                          x2={(isH ? tp : linePx) + 3.5}
                          y2={(isH ? linePx : tp) - 3.5}
                          stroke="#18181b"
                          strokeWidth={1.1}
                        />
                      </g>
                    );
                  })}

                  {/* Segment dimension labels */}
                  {dim.ticks.slice(0, -1).map((t, i) => {
                    const next = dim.ticks[i + 1];
                    const mid = ((t + next) / 2) * SCALE;
                    const val = `${(next - t).toFixed(2)} m`;
                    return (
                      <g key={`lbl-${i}`}>
                        <rect
                          x={isH ? mid - 18 : linePx + dir * 14 - 16}
                          y={isH ? linePx + dir * 11 - 6 : mid - 6}
                          width={36}
                          height={12}
                          fill="#ffffff"
                        />
                        <text
                          x={isH ? mid : linePx + dir * 14}
                          y={isH ? linePx + dir * 11 : mid}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={9.5}
                          fill="#404040"
                          transform={
                            isH
                              ? undefined
                              : `rotate(-90 ${linePx + dir * 14} ${mid})`
                          }
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {/* Overall Total Span */}
                  {dim.totalSpan && (
                    <g>
                      <line
                        x1={isH ? dim.totalSpan[0] * SCALE : linePx + dir * 26}
                        y1={isH ? linePx + dir * 24 : dim.totalSpan[0] * SCALE}
                        x2={isH ? dim.totalSpan[1] * SCALE : linePx + dir * 26}
                        y2={isH ? linePx + dir * 24 : dim.totalSpan[1] * SCALE}
                        stroke="#525252"
                        strokeWidth={0.85}
                      />
                      <rect
                        x={
                          isH
                            ? ((dim.totalSpan[0] + dim.totalSpan[1]) / 2) * SCALE - 20
                            : linePx + dir * 36 - 18
                        }
                        y={
                          isH
                            ? linePx + dir * 24 - 6
                            : ((dim.totalSpan[0] + dim.totalSpan[1]) / 2) * SCALE - 6
                        }
                        width={40}
                        height={12}
                        fill="#ffffff"
                      />
                      <text
                        x={
                          isH
                            ? ((dim.totalSpan[0] + dim.totalSpan[1]) / 2) * SCALE
                            : linePx + dir * 36
                        }
                        y={
                          isH
                            ? linePx + dir * 24
                            : ((dim.totalSpan[0] + dim.totalSpan[1]) / 2) * SCALE
                        }
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={10}
                        fontWeight={600}
                        fill="#18181b"
                        transform={
                          isH
                            ? undefined
                            : `rotate(-90 ${linePx + dir * 36} ${((dim.totalSpan[0] + dim.totalSpan[1]) / 2) * SCALE})`
                        }
                      >
                        {(dim.totalSpan[1] - dim.totalSpan[0]).toFixed(2)} m
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

          {/* Scale Bar (Bottom-Left) */}
          <g transform={`translate(${0.6 * SCALE}, ${11.1 * SCALE})`}>
            {[0, 1, 2].map((m) => (
              <rect
                key={m}
                x={m * SCALE}
                y={0}
                width={SCALE}
                height={5}
                fill={m % 2 === 0 ? '#18181b' : '#ffffff'}
                stroke="#18181b"
                strokeWidth={0.9}
              />
            ))}
            {[0, 1, 2, 3].map((m) => (
              <text
                key={m}
                x={m * SCALE}
                y={16}
                textAnchor="middle"
                fontSize={9}
                fill="#525252"
              >
                {m === 3 ? '3m' : m}
              </text>
            ))}
          </g>

          {/* Architectural Symbol Legend (Bottom-Center) */}
          <g transform={`translate(${4.45 * SCALE}, ${11.12 * SCALE})`} className="pointer-events-none">
            <rect x={0} y={-2} width={14} height={6} fill="#18181b" />
            <text x={18} y={3} fontSize={8.5} fill="#525252">Wall</text>

            <line x1={52} y1={-1} x2={68} y2={-1} stroke="#18181b" strokeWidth={1} />
            <line x1={52} y1={3} x2={68} y2={3} stroke="#18181b" strokeWidth={1} />
            <line x1={52} y1={1} x2={68} y2={1} stroke="#525252" strokeWidth={0.8} />
            <text x={72} y={3} fontSize={8.5} fill="#525252">Window</text>

            <line x1={116} y1={4} x2={116} y2={-4} stroke="#18181b" strokeWidth={1.5} />
            <path d="M 116 -4 A 8 8 0 0 1 124 4" fill="none" stroke="#737373" strokeWidth={0.9} strokeDasharray="2 1.5" />
            <text x={129} y={3} fontSize={8.5} fill="#525252">Door</text>

            <line x1={162} y1={1} x2={176} y2={1} stroke="#737373" strokeWidth={1.1} strokeDasharray="4 2.5" />
            <text x={181} y={3} fontSize={8.5} fill="#525252">Overhead</text>
          </g>

          {/* North Compass Rose (Bottom-Right) */}
          <g transform={`translate(${11.9 * SCALE}, ${11.0 * SCALE})`} className="pointer-events-none">
            <circle cx={0} cy={0} r={16} fill="#ffffff" stroke="#18181b" strokeWidth={1} />
            <polygon points="0,-12 4.5,4 0,0 -4.5,4" fill="#18181b" />
            <text x={0} y={26} textAnchor="middle" fontSize={10} fontWeight={700} fill="#18181b">
              N
            </text>
          </g>
        </svg>
      </div>

      {/* Selected Room Inspector Card */}
      {selectedRoom && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-16 left-6 z-20 w-60 rounded-2xl bg-white/95 backdrop-blur-md p-3.5 shadow-lg border border-black/8 cursor-default"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                {selectedRoom.floor === 'ground' ? 'Ground Floor' : 'Upper Floor'}
              </p>
              <h3 className="text-[14px] font-semibold text-neutral-900 leading-snug">
                {selectedRoom.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedRoomId(null)}
              className="text-neutral-400 hover:text-neutral-700 text-[15px] leading-none px-1 cursor-pointer"
              aria-label="Close room details"
            >
              ×
            </button>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11.5px] border-t border-black/5 pt-2">
            <div>
              <span className="text-neutral-400 block text-[10px]">Area</span>
              <span className="font-semibold text-neutral-800">
                {(selectedRoom.width * selectedRoom.depth).toFixed(1)} m²
              </span>
            </div>
            <div>
              <span className="text-neutral-400 block text-[10px]">Dimensions</span>
              <span className="font-semibold text-neutral-800">
                {selectedRoom.width.toFixed(1)} × {selectedRoom.depth.toFixed(1)} m
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-neutral-400 block text-[10px]">Flooring</span>
              <span className="font-medium text-neutral-700">
                {FLOOR_MATERIAL_LABELS[selectedRoom.floorMaterial]}
              </span>
            </div>
          </div>
          {selectedPreset && onJumpToRoom && (
            <button
              type="button"
              onClick={() => onJumpToRoom(selectedPreset.id)}
              className="mt-3 w-full rounded-xl bg-neutral-900 text-white text-[11.5px] font-medium py-1.5 hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              View in Interior →
            </button>
          )}
        </div>
      )}

      {/* Reset Pan/Zoom Pill */}
      {isTransformed && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={resetView}
          className="absolute bottom-16 right-6 z-20 rounded-full bg-white/95 backdrop-blur-md px-3 py-1 text-[11.5px] font-medium text-neutral-700 shadow-sm border border-black/8 hover:bg-neutral-50 cursor-pointer"
        >
          Reset view
        </button>
      )}
    </div>
  );
};
