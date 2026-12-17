import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
} from 'lucide-react';
import { HouseScene3D } from './components/HouseScene3D';
import { PlanView2D } from './components/PlanView2D';
import type { ExteriorAngle, Layer3D, WalkInput } from './components/three/CameraRig';
import {
  HOUSE_META,
  ROOM_VIEW_PRESETS,
  type FloorId,
  type ViewMode,
} from './data/houseModel';

function formatTimeOfDay(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = m === 60 ? '00' : String(m).padStart(2, '0');
  return `${h12}:${mm} ${period}`;
}

export function App() {
  const [mode, setMode] = useState<ViewMode>('plan');
  const [floor, setFloor] = useState<FloorId>('ground');
  const [view3dLayer, setView3dLayer] = useState<Layer3D>('full');
  const [exteriorAngle, setExteriorAngle] = useState<ExteriorAngle>('front');
  const [showFurniture, setShowFurniture] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showFog, setShowFog] = useState(true);
  const [timeOfDay, setTimeOfDay] = useState(15.75); // 3:45 PM golden afternoon sun
  const [zoom, setZoom] = useState(100);
  const [activePresetId, setActivePresetId] = useState(ROOM_VIEW_PRESETS[0].id);
  const [goToOpen, setGoToOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Virtual thumbstick state for Walk mode
  const walkInputRef = useRef<WalkInput>({ moveX: 0, moveY: 0 });
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const stickDragging = useRef(false);
  const stickCenter = useRef({ x: 0, y: 0 });

  // Esc exits Walk mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mode === 'walk') {
        setMode('3d');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    stickCenter.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    stickDragging.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickDragging.current) return;
    const maxR = 26;
    const dx = e.clientX - stickCenter.current.x;
    const dy = e.clientY - stickCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;

    setStickOffset({ x: ox, y: oy });
    walkInputRef.current = {
      moveX: ox / maxR,
      moveY: -oy / maxR,
    };
  };

  const handleStickUp = () => {
    stickDragging.current = false;
    setStickOffset({ x: 0, y: 0 });
    walkInputRef.current = { moveX: 0, moveY: 0 };
  };

  const modes: Array<{ id: ViewMode; label: string }> = [
    { id: 'plan', label: 'Plan' },
    { id: '3d', label: '3D' },
    { id: 'interior', label: 'Interior' },
    { id: 'exterior', label: 'Exterior' },
    { id: 'walk', label: 'Walk' },
  ];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#f8f7f4]">
      {/* ================= MAIN VIEWPORT ================= */}
      {mode === 'plan' ? (
        <PlanView2D
          floor={floor}
          showFurniture={showFurniture}
          showDimensions={showDimensions}
          zoom={zoom}
          onZoomChange={setZoom}
          onJumpToRoom={(presetId) => {
            setActivePresetId(presetId);
            setZoom(100);
            setMode('interior');
          }}
        />
      ) : (
        <HouseScene3D
          mode={mode}
          view3dLayer={view3dLayer}
          exteriorAngle={exteriorAngle}
          showFurniture={showFurniture}
          showFog={showFog}
          timeOfDay={timeOfDay}
          activePresetId={activePresetId}
          zoom={zoom}
          onZoomChange={setZoom}
          walkInputRef={walkInputRef}
        />
      )}

      {/* ================= TOP HEADER BAR ================= */}
      <header className="pointer-events-none absolute top-0 left-0 right-0 z-20 flex items-start justify-between px-6 py-5">
        {/* Top-Left: House Title & Specs */}
        <div className="pointer-events-auto rounded-2xl bg-white/85 backdrop-blur-md px-4 py-2.5 shadow-sm border border-black/5">
          <h1 className="text-[17px] font-semibold tracking-tight text-neutral-900 leading-tight">
            {HOUSE_META.title}
          </h1>
          <p className="text-[11.5px] text-neutral-500 mt-0.5">
            {HOUSE_META.subtitle}
          </p>
        </div>

        {/* Top-Center: Floor Switcher (Plan) OR Full / Cutaway Switcher (3D) */}
        {mode === 'plan' && (
          <div className="pointer-events-auto inline-flex items-center rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
            {(['ground', 'upper'] as FloorId[]).map((f) => {
              const active = floor === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFloor(f)}
                  className={`px-4 py-1.5 rounded-full text-[12.5px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-neutral-900 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {f === 'ground' ? 'Ground' : 'Upper'}
                </button>
              );
            })}
          </div>
        )}

        {mode === '3d' && (
          <div className="pointer-events-auto inline-flex items-center rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
            {(
              [
                { id: 'full', label: 'Full Residence' },
                { id: 'ground', label: 'Ground Cutaway' },
                { id: 'upper', label: 'Upper Cutaway' },
              ] as Array<{ id: Layer3D; label: string }>
            ).map((opt) => {
              const active = view3dLayer === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setView3dLayer(opt.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-neutral-900 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {mode === 'exterior' && (
          <div className="pointer-events-auto inline-flex items-center rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
            {(
              [
                { id: 'front', label: 'Front' },
                { id: 'left', label: 'Left Side' },
                { id: 'right', label: 'Right Side' },
                { id: 'back', label: 'Back Side' },
              ] as Array<{ id: ExteriorAngle; label: string }>
            ).map((opt) => {
              const active = exteriorAngle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExteriorAngle(opt.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-neutral-900 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Top-Right: 5-Mode Navigation Pill */}
        <nav className="pointer-events-auto inline-flex items-center rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
          {modes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  if (m.id === 'interior') {
                    setZoom(100);
                  }
                  setGoToOpen(false);
                }}
                className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-neutral-900 text-white shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* ================= INTERIOR ROOM PRESET PILLS ================= */}
      {mode === 'interior' && (
        <div className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-20 flex flex-wrap justify-center gap-1.5 max-w-[90vw]">
          {ROOM_VIEW_PRESETS.map((p) => {
            const active = activePresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setActivePresetId(p.id);
                  setZoom(100);
                }}
                className={`pointer-events-auto px-3 py-1 rounded-full text-[12px] font-medium backdrop-blur-md border transition-all cursor-pointer ${
                  active
                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                    : 'bg-white/85 text-neutral-700 border-black/8 hover:bg-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ================= WALK MODE VIRTUAL THUMBSTICK ================= */}
      {mode === 'walk' && (
        <div
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          className="absolute bottom-16 left-7 z-20 w-24 h-24 rounded-full bg-black/25 backdrop-blur-md border border-white/30 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shadow-lg"
          title="Drag to move"
        >
          <span className="absolute top-2 text-[10px] text-white/70 font-semibold select-none">
            ▲
          </span>
          <div
            className="w-9 h-9 rounded-full bg-white shadow-md transition-transform duration-75"
            style={{
              transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)`,
            }}
          />
        </div>
      )}

      {/* ================= BOTTOM CONTROL BAR ================= */}
      <footer className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 flex items-center justify-between px-6 py-4">
        {/* Bottom-Left Toggles */}
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/90 backdrop-blur-md px-3.5 py-1.5 shadow-sm border border-black/8">
          {(mode === 'plan' || mode === '3d') && (
            <button
              type="button"
              onClick={() => setShowFurniture((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-800 cursor-pointer"
            >
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                  showFurniture
                    ? 'bg-neutral-900 border-neutral-900 text-white'
                    : 'border-neutral-400 bg-white'
                }`}
              >
                {showFurniture && <Check className="w-2.5 h-2.5" />}
              </span>
              Furniture
            </button>
          )}

          {mode === 'plan' && (
            <button
              type="button"
              onClick={() => setShowDimensions((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-800 ml-2 cursor-pointer"
            >
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                  showDimensions
                    ? 'bg-neutral-900 border-neutral-900 text-white'
                    : 'border-neutral-400 bg-white'
                }`}
              >
                {showDimensions && <Check className="w-2.5 h-2.5" />}
              </span>
              Dimensions
            </button>
          )}

          {mode === '3d' && (
            <span className="text-[11.5px] font-medium text-neutral-500 ml-1 border-l border-black/10 pl-2.5">
              {view3dLayer === 'full' ? 'Full Exterior' : `${view3dLayer === 'ground' ? 'Ground' : 'Upper'} Section`}
            </span>
          )}

          {mode === 'walk' && (
            <button
              type="button"
              onClick={() => setShowFog((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-800 cursor-pointer"
            >
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                  showFog
                    ? 'bg-neutral-900 border-neutral-900 text-white'
                    : 'border-neutral-400 bg-white'
                }`}
              >
                {showFog && <Check className="w-2.5 h-2.5" />}
              </span>
              Fog
            </button>
          )}

          {(mode === 'interior' || mode === 'exterior') && (
            <span className="text-[12px] font-medium text-neutral-600">
              {mode === 'interior' ? 'Interior View' : 'Exterior Orbit'}
            </span>
          )}
        </div>

        {/* Bottom-Center: Caption or Time-of-Day Slider + Hint */}
        <div className="pointer-events-auto flex items-center gap-4 rounded-full bg-white/90 backdrop-blur-md px-4 py-1.5 shadow-sm border border-black/8">
          {mode === 'plan' ? (
            <span className="text-[11.5px] text-neutral-500 font-medium">
              Draft · 10.8 × 15.5 m building · 12.0 × 19.0 m plot
            </span>
          ) : (
            <>
              <div className="flex items-center gap-2.5">
                <input
                  type="range"
                  min={6}
                  max={21.5}
                  step={0.25}
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(parseFloat(e.target.value))}
                  className="time-slider w-24 sm:w-32"
                  aria-label="Time of day"
                />
                <span className="text-[11.5px] font-medium text-neutral-700 w-16 tabular-nums">
                  {formatTimeOfDay(timeOfDay)}
                </span>
              </div>
              <span className="hidden md:inline text-[11px] text-neutral-400 border-l border-black/10 pl-3">
                {mode === 'walk'
                  ? 'WASD to move · Drag to look · Esc to exit'
                  : 'Drag to orbit · Scroll to zoom'}
              </span>
            </>
          )}
        </div>

        {/* Bottom-Right: Zoom + Fullscreen OR Go To Room Jump */}
        <div className="pointer-events-auto relative flex items-center gap-1.5 rounded-full bg-white/90 backdrop-blur-md px-3 py-1.5 shadow-sm border border-black/8">
          {mode === 'walk' ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setGoToOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-800 px-1.5 py-0.5 cursor-pointer"
              >
                Go to
                <ChevronDown className="w-3.5 h-3.5 text-neutral-500" />
              </button>
              {goToOpen && (
                <div className="absolute bottom-9 right-0 w-44 rounded-xl bg-white shadow-lg border border-black/10 py-1.5 z-30">
                  {ROOM_VIEW_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActivePresetId(p.id);
                        setGoToOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-1.5 text-[12px] hover:bg-neutral-100 cursor-pointer ${
                        activePresetId === p.id
                          ? 'font-semibold text-neutral-900 bg-neutral-50'
                          : 'text-neutral-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(50, z - 15))}
                className="p-1 text-neutral-600 hover:text-neutral-900 cursor-pointer"
                aria-label="Zoom out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11.5px] font-medium text-neutral-700 w-10 text-center tabular-nums">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(220, z + 15))}
                className="p-1 text-neutral-600 hover:text-neutral-900 cursor-pointer"
                aria-label="Zoom in"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1 ml-1 text-neutral-600 hover:text-neutral-900 border-l border-black/10 pl-2 cursor-pointer"
            aria-label="Toggle fullscreen"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
