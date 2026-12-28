import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
} from 'lucide-react';
import { PlanView2D } from './components/PlanView2D';
import type { ExteriorAngle, Layer3D, WalkInput } from './components/three/CameraRig';
import {
  HOUSE_META,
  ROOM_VIEW_PRESETS,
  type FloorId,
  type ViewMode,
} from './data/houseModel';

const HouseScene3D = lazy(() =>
  import('./components/HouseScene3D').then((mod) => ({
    default: mod.HouseScene3D,
  }))
);

function formatTimeOfDay(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = m === 60 ? '00' : String(m).padStart(2, '0');
  return `${h12}:${mm} ${period}`;
}

function LayerToggleButton({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onToggle}
      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-800 cursor-pointer"
    >
      <span
        aria-hidden="true"
        className={`w-4 h-4 rounded-full flex items-center justify-center border ${
          checked
            ? 'bg-neutral-900 border-neutral-900 text-white'
            : 'border-neutral-400 bg-white'
        }`}
      >
        {checked && <Check className="w-2.5 h-2.5" />}
      </span>
      {label}
    </button>
  );
}

export function App() {
  const [mode, setMode] = useState<ViewMode>('plan');
  const [hasMounted3D, setHasMounted3D] = useState(false);
  const [floor, setFloor] = useState<FloorId>('ground');
  const [view3dLayer, setView3dLayer] = useState<Layer3D>('full');
  const [exteriorAngle, setExteriorAngle] = useState<ExteriorAngle>('front');
  const [showFurniture, setShowFurniture] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showFog, setShowFog] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState(15.75); // 3:45 PM golden afternoon sun
  const [planZoom, setPlanZoom] = useState(100);
  const [zoom, setZoom] = useState(100);
  const [activePresetId, setActivePresetId] = useState(ROOM_VIEW_PRESETS[0].id);
  const [presetNonce, setPresetNonce] = useState(0);
  const [goToOpen, setGoToOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  // Virtual thumbstick state for Walk mode
  const walkInputRef = useRef<WalkInput>({ moveX: 0, moveY: 0 });
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const stickDragging = useRef(false);
  const stickCenter = useRef({ x: 0, y: 0 });

  // Go-to dropdown refs for outside click and keyboard navigation
  const goToContainerRef = useRef<HTMLDivElement>(null);
  const goToButtonRef = useRef<HTMLButtonElement>(null);
  const goToItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingMenuFocusIndexRef = useRef<number | null>(null);

  const resetStick = useCallback(() => {
    stickDragging.current = false;
    setStickOffset((prev) =>
      prev.x === 0 && prev.y === 0 ? prev : { x: 0, y: 0 }
    );
    walkInputRef.current = { moveX: 0, moveY: 0 };
  }, []);

  const switchMode = useCallback(
    (nextMode: ViewMode) => {
      if (nextMode !== 'plan') {
        setHasMounted3D(true);
      }
      if (nextMode === '3d' || nextMode === 'exterior' || nextMode === 'interior') {
        setZoom(100);
      }
      if (nextMode !== 'walk') {
        resetStick();
      }
      setGoToOpen(false);
      setMode(nextMode);
    },
    [resetStick]
  );

  // Clear thumbstick whenever mode !== 'walk' and on window blur
  useEffect(() => {
    if (mode !== 'walk') {
      stickDragging.current = false;
      walkInputRef.current = { moveX: 0, moveY: 0 };
      queueMicrotask(() => {
        setStickOffset((prev) =>
          prev.x === 0 && prev.y === 0 ? prev : { x: 0, y: 0 }
        );
      });
    }
  }, [mode]);

  useEffect(() => {
    window.addEventListener('blur', resetStick);
    return () => window.removeEventListener('blur', resetStick);
  }, [resetStick]);

  // Esc closes Go-to dropdown first; only exits Walk mode if Go-to was already closed
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (goToOpen) {
        setGoToOpen(false);
        goToButtonRef.current?.focus();
        return;
      }
      if (mode === 'walk') {
        switchMode('3d');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, goToOpen, switchMode]);

  // Close Go-to dropdown on outside pointerdown
  useEffect(() => {
    if (!goToOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        goToContainerRef.current &&
        !goToContainerRef.current.contains(e.target as Node)
      ) {
        setGoToOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [goToOpen]);

  // Move focus into Go-to menuitem when opened via keyboard
  useEffect(() => {
    if (!goToOpen || pendingMenuFocusIndexRef.current === null) return;
    const idx = pendingMenuFocusIndexRef.current;
    pendingMenuFocusIndexRef.current = null;
    goToItemRefs.current[idx]?.focus();
  }, [goToOpen]);

  // Keep fullscreen state synced with browser fullscreenchange events
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    onFullscreenChange();
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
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
    resetStick();
  };

  const isPlanMode = mode === 'plan';
  const shouldRender3D = hasMounted3D || !isPlanMode;
  const activeZoom = isPlanMode ? planZoom : zoom;
  const setActiveZoom = isPlanMode ? setPlanZoom : setZoom;

  const handleGoToButtonKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (goToOpen) {
        goToItemRefs.current[0]?.focus();
      } else {
        pendingMenuFocusIndexRef.current = 0;
        setGoToOpen(true);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const lastIdx = ROOM_VIEW_PRESETS.length - 1;
      if (goToOpen) {
        goToItemRefs.current[lastIdx]?.focus();
      } else {
        pendingMenuFocusIndexRef.current = lastIdx;
        setGoToOpen(true);
      }
    }
  };

  const handleGoToMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = goToItemRefs.current;
    const len = ROOM_VIEW_PRESETS.length;
    if (len === 0) return;

    const currentIdx = items.findIndex((el) => el === document.activeElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % len;
      items[nextIdx]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx = currentIdx < 0 ? len - 1 : (currentIdx - 1 + len) % len;
      items[prevIdx]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[len - 1]?.focus();
    } else if (e.key === 'Tab') {
      setGoToOpen(false);
    }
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
      {/* Keep PlanView2D mounted and HouseScene3D mounted after first 3D visit using visibility/opacity/inert so WebGL context and 2D pan/selection survive mode switches without 0x0 resize errors. */}
      <div
        aria-hidden={!isPlanMode}
        inert={!isPlanMode}
        className={`absolute inset-0 ${
          isPlanMode
            ? 'z-10 visible opacity-100 pointer-events-auto'
            : 'z-0 invisible opacity-0 pointer-events-none'
        }`}
      >
        <PlanView2D
          floor={floor}
          showFurniture={showFurniture}
          showDimensions={showDimensions}
          zoom={planZoom}
          onZoomChange={setPlanZoom}
          onJumpToRoom={(presetId) => {
            setActivePresetId(presetId);
            setPresetNonce((n) => n + 1);
            switchMode('interior');
          }}
        />
      </div>

      {shouldRender3D && (
        <div
          aria-hidden={isPlanMode}
          inert={isPlanMode}
          className={`absolute inset-0 ${
            isPlanMode
              ? 'z-0 invisible opacity-0 pointer-events-none'
              : 'z-10 visible opacity-100 pointer-events-auto'
          }`}
        >
          <Suspense
            fallback={
              <div className="w-full h-full flex items-center justify-center bg-[#f8f7f4] pointer-events-none">
                <div className="rounded-full bg-white/90 backdrop-blur-md px-4 py-2 shadow-sm border border-black/8 text-[12.5px] font-medium text-neutral-600">
                  Loading 3D residence…
                </div>
              </div>
            }
          >
            <HouseScene3D
              mode={mode}
              view3dLayer={view3dLayer}
              exteriorAngle={exteriorAngle}
              showFurniture={showFurniture}
              showFog={showFog}
              autoRotate={autoRotate}
              timeOfDay={timeOfDay}
              activePresetId={activePresetId}
              presetTrigger={presetNonce}
              zoom={zoom}
              onZoomChange={setZoom}
              walkInputRef={walkInputRef}
            />
          </Suspense>
        </div>
      )}

      {/* ================= TOP HEADER & INTERIOR PILLS (FLOW CONTAINER) ================= */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-20 flex flex-col items-stretch gap-2 px-3 py-3 sm:px-6 sm:py-5">
        <header className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
          {/* Top-Left: House Title & Specs */}
          <div className="pointer-events-auto max-w-full rounded-2xl bg-white/85 backdrop-blur-md px-3 py-2 sm:px-4 sm:py-2.5 shadow-sm border border-black/5">
            <h1 className="text-[15px] sm:text-[17px] font-semibold tracking-tight text-neutral-900 leading-tight">
              {HOUSE_META.title}
            </h1>
            <p className="text-[10.5px] sm:text-[11.5px] text-neutral-500 mt-0.5">
              {HOUSE_META.subtitle}
            </p>
          </div>

          {/* Top-Center: Floor Switcher (Plan) OR Cutaway/Angle Switcher (3D / Exterior) */}
          {mode === 'plan' && (
            <div className="pointer-events-auto inline-flex flex-wrap items-center justify-center max-w-full rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
              {(['ground', 'upper'] as FloorId[]).map((f) => {
                const active = floor === f;
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFloor(f)}
                    className={`px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-[11.5px] sm:text-[12.5px] font-medium transition-all cursor-pointer ${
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
            <div className="pointer-events-auto inline-flex flex-wrap items-center justify-center max-w-full rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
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
                    aria-pressed={active}
                    onClick={() => {
                      setView3dLayer(opt.id);
                      setZoom(100);
                    }}
                    className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-[11.5px] sm:text-[12.5px] font-medium transition-all cursor-pointer ${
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
            <div className="pointer-events-auto inline-flex flex-wrap items-center justify-center max-w-full rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8">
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
                    aria-pressed={active}
                    onClick={() => {
                      setExteriorAngle(opt.id);
                      setZoom(100);
                    }}
                    className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-[11.5px] sm:text-[12.5px] font-medium transition-all cursor-pointer ${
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
          <nav
            aria-label="View mode"
            className="pointer-events-auto inline-flex flex-wrap items-center justify-center max-w-full rounded-full bg-white/90 backdrop-blur-md p-1 shadow-sm border border-black/8"
          >
            {modes.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => switchMode(m.id)}
                  className={`px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-[11.5px] sm:text-[12.5px] font-medium transition-all cursor-pointer ${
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
          <div className="flex flex-wrap justify-center gap-1.5 max-w-full sm:max-w-[90vw] mx-auto">
            {ROOM_VIEW_PRESETS.map((p) => {
              const active = activePresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setActivePresetId(p.id);
                    setPresetNonce((n) => n + 1);
                    setZoom(100);
                  }}
                  className={`pointer-events-auto px-2.5 sm:px-3 py-1 rounded-full text-[11.5px] sm:text-[12px] font-medium backdrop-blur-md border transition-all cursor-pointer ${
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
      </div>

      {/* ================= BOTTOM OVERLAY STACK (THUMBSTICK + FOOTER) ================= */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 flex flex-col gap-3 px-3 py-3 sm:px-6 sm:py-4">
        {/* ================= WALK MODE VIRTUAL THUMBSTICK ================= */}
        {mode === 'walk' && (
          <div className="flex justify-start pl-1">
            <div
              onPointerDown={handleStickDown}
              onPointerMove={handleStickMove}
              onPointerUp={handleStickUp}
              onPointerCancel={handleStickUp}
              onLostPointerCapture={handleStickUp}
              className="pointer-events-auto relative w-24 h-24 rounded-full bg-black/25 backdrop-blur-md border border-white/30 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shadow-lg"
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
          </div>
        )}

        {/* ================= BOTTOM CONTROL BAR ================= */}
        <footer className="flex flex-wrap items-center justify-between gap-2">
          {/* Bottom-Left Toggles */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 max-w-full rounded-full bg-white/90 backdrop-blur-md px-3 sm:px-3.5 py-1.5 shadow-sm border border-black/8">
            <LayerToggleButton
              label="Furniture"
              checked={showFurniture}
              onToggle={() => setShowFurniture((v) => !v)}
            />

            {mode === 'plan' && (
              <LayerToggleButton
                label="Dimensions"
                checked={showDimensions}
                onToggle={() => setShowDimensions((v) => !v)}
              />
            )}

            {(mode === '3d' || mode === 'exterior' || mode === 'walk') && (
              <LayerToggleButton
                label="Fog"
                checked={showFog}
                onToggle={() => setShowFog((v) => !v)}
              />
            )}

            {(mode === '3d' || mode === 'exterior') && (
              <LayerToggleButton
                label="Auto-rotate"
                checked={autoRotate}
                onToggle={() => setAutoRotate((v) => !v)}
              />
            )}

            {mode === '3d' && (
              <span className="hidden sm:inline text-[11.5px] font-medium text-neutral-500 border-l border-black/10 pl-2.5">
                {view3dLayer === 'full'
                  ? 'Full Exterior'
                  : `${view3dLayer === 'ground' ? 'Ground' : 'Upper'} Section`}
              </span>
            )}

            {(mode === 'interior' || mode === 'exterior') && (
              <span className="hidden sm:inline text-[12px] font-medium text-neutral-600 border-l border-black/10 pl-2.5">
                {mode === 'interior' ? 'Interior View' : 'Exterior Orbit'}
              </span>
            )}
          </div>

          {/* Bottom-Center: Caption or Time-of-Day Slider + Hint */}
          <div className="pointer-events-auto flex items-center gap-3 sm:gap-4 max-w-full rounded-full bg-white/90 backdrop-blur-md px-3 sm:px-4 py-1.5 shadow-sm border border-black/8">
            {mode === 'plan' ? (
              <span className="text-[11px] sm:text-[11.5px] text-neutral-500 font-medium truncate">
                Draft · 10.8 × 15.5 m building · 12.0 × 19.0 m plot
              </span>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={6}
                    max={21.5}
                    step={0.25}
                    value={timeOfDay}
                    onChange={(e) => setTimeOfDay(parseFloat(e.target.value))}
                    className="time-slider w-20 sm:w-32"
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
          <div className="pointer-events-auto relative flex items-center gap-1 sm:gap-1.5 rounded-full bg-white/90 backdrop-blur-md px-2.5 sm:px-3 py-1.5 shadow-sm border border-black/8">
            {mode === 'walk' ? (
              <div ref={goToContainerRef} className="relative">
                <button
                  ref={goToButtonRef}
                  type="button"
                  aria-expanded={goToOpen}
                  aria-haspopup="menu"
                  aria-controls="walk-goto-menu"
                  onKeyDown={handleGoToButtonKeyDown}
                  onClick={(e) => {
                    if (!goToOpen && e.detail === 0) {
                      const activeIdx = ROOM_VIEW_PRESETS.findIndex(
                        (p) => p.id === activePresetId
                      );
                      pendingMenuFocusIndexRef.current =
                        activeIdx >= 0 ? activeIdx : 0;
                    }
                    setGoToOpen((o) => !o);
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-800 px-1.5 py-0.5 cursor-pointer"
                >
                  Go to
                  <ChevronDown className="w-3.5 h-3.5 text-neutral-500" />
                </button>
                {goToOpen && (
                  <div
                    id="walk-goto-menu"
                    role="menu"
                    aria-label="Go to room"
                    onKeyDown={handleGoToMenuKeyDown}
                    className="absolute bottom-9 right-0 w-44 rounded-xl bg-white shadow-lg border border-black/10 py-1.5 z-30"
                  >
                    {ROOM_VIEW_PRESETS.map((p, idx) => (
                      <button
                        key={p.id}
                        ref={(el) => {
                          goToItemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActivePresetId(p.id);
                          setPresetNonce((n) => n + 1);
                          setGoToOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-1.5 text-[12px] hover:bg-neutral-100 focus:bg-neutral-100 focus:outline-none cursor-pointer ${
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
                  disabled={activeZoom <= 50}
                  onClick={() => setActiveZoom((z) => Math.max(50, z - 15))}
                  className="p-1 text-neutral-600 hover:text-neutral-900 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Zoom out"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11.5px] font-medium text-neutral-700 w-10 text-center tabular-nums">
                  {activeZoom}%
                </span>
                <button
                  type="button"
                  disabled={activeZoom >= 220}
                  onClick={() => setActiveZoom((z) => Math.min(220, z + 15))}
                  className="p-1 text-neutral-600 hover:text-neutral-900 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Zoom in"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              aria-pressed={isFullscreen}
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
    </div>
  );
}

export default App;
