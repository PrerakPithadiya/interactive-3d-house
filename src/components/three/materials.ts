import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function createCanvas(
  w: number,
  h: number,
  willReadFrequently = false
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined)!;
  return [canvas, ctx];
}

/** Deterministic fast hash in [0, 1) */
function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) * 2.3283064365386963e-10;
}

/** Smooth 2D value noise in [0, 1) with power-of-2 bitmask fast path */
function valueNoise(
  x: number,
  y: number,
  periodX = 64,
  seed = 1337,
  periodY = periodX
): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const maskX = periodX - 1;
  let x0: number;
  let x1: number;
  if ((periodX & maskX) === 0) {
    x0 = xi & maskX;
    x1 = (x0 + 1) & maskX;
  } else {
    x0 = ((xi % periodX) + periodX) % periodX;
    x1 = (x0 + 1) % periodX;
  }

  const maskY = periodY - 1;
  let y0: number;
  let y1: number;
  if ((periodY & maskY) === 0) {
    y0 = yi & maskY;
    y1 = (y0 + 1) & maskY;
  } else {
    y0 = ((yi % periodY) + periodY) % periodY;
    y1 = (y0 + 1) % periodY;
  }

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);

  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

function fbm(
  x: number,
  y: number,
  octaves = 4,
  periodX = 64,
  seed = 1337,
  periodY = periodX
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, periodX * freq, seed + i * 97, periodY * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 12;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height RGBA buffer into a seamless tangent-space RGB Normal Map
 * using a wrapping 3x3 Sobel gradient kernel without per-pixel closures or modulo ops.
 */
function bumpBufferToNormalTexture(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  repeatX: number,
  repeatY: number,
  strength = 2.6
): THREE.CanvasTexture {
  const total = w * h;
  const heights = new Float32Array(total);
  const inv255 = 1 / 255;
  for (let i = 0, j = 0; i < total; i++, j += 4) {
    heights[i] = src[j] * inv255;
  }

  const [normC, normCtx] = createCanvas(w, h);
  const dst = normCtx.createImageData(w, h);
  const out = dst.data;

  for (let y = 0; y < h; y++) {
    const ym1 = (y === 0 ? h - 1 : y - 1) * w;
    const y0 = y * w;
    const yp1 = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xm1 = x === 0 ? w - 1 : x - 1;
      const xp1 = x === w - 1 ? 0 : x + 1;

      const tl = heights[ym1 + xm1];
      const t = heights[ym1 + x];
      const tr = heights[ym1 + xp1];
      const l = heights[y0 + xm1];
      const r = heights[y0 + xp1];
      const bl = heights[yp1 + xm1];
      const b = heights[yp1 + x];
      const br = heights[yp1 + xp1];

      const dx = tr + 2 * r + br - (tl + 2 * l + bl);
      const dy = bl + 2 * b + br - (tl + 2 * t + tr);

      const nx = -dx * strength;
      const ny = -dy * strength;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);

      const idx = (y0 + x) * 4;
      out[idx] = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx + 1] = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx + 3] = 255;
    }
  }

  normCtx.putImageData(dst, 0, 0);
  return finalizeTexture(normC, repeatX, repeatY, false);
}

/**
 * Converts a grayscale height canvas into a seamless tangent-space RGB Normal Map.
 */
function bumpCanvasToNormalTexture(
  bumpCanvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  strength = 2.6
): THREE.CanvasTexture {
  const w = bumpCanvas.width;
  const h = bumpCanvas.height;
  const bCtx = bumpCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = bCtx.getImageData(0, 0, w, h).data;
  return bumpBufferToNormalTexture(src, w, h, repeatX, repeatY, strength);
}

/* ============================================================================
 * 1. TERRACOTTA WIRE-CUT BRICK (Diffuse + Bump + Roughness)
 * ========================================================================== */
let cachedBrickSet: PBRTextureSet | null = null;
export function getBrickTextures(): PBRTextureSet {
  if (cachedBrickSet) return cachedBrickSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size, true);
  const [roughC, roughCtx] = createCanvas(size, size);

  // Mortar base
  diffCtx.fillStyle = '#9f9488';
  diffCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = 'rgb(60, 60, 60)';
  bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = 'rgb(245, 245, 245)';
  roughCtx.fillRect(0, 0, size, size);

  const rows = 20;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 3;

  const brickTones: Array<[number, number, number]> = [
    [168, 79, 49],
    [154, 72, 44],
    [179, 89, 55],
    [142, 66, 41],
    [172, 85, 52],
    [160, 77, 48],
  ];

  // Subtle mortar speckle
  for (let i = 0; i < 2000; i++) {
    const mx = hash2(i, 1, 71) * size;
    const my = hash2(i, 2, 71) * size;
    const v = 135 + Math.floor(hash2(i, 3, 71) * 40);
    diffCtx.fillStyle = `rgb(${v + 8}, ${v}, ${v - 8})`;
    diffCtx.fillRect(mx, my, 1.5, 1.5);
  }

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const wc = ((c % cols) + cols) % cols;
      const n = hash2(wc + 10, r, 404);
      const tone = brickTones[Math.floor(n * brickTones.length)];
      const jitter = (hash2(wc + 20, r, 505) - 0.5) * 18;
      const cr = Math.min(255, Math.max(0, Math.round(tone[0] + jitter)));
      const cg = Math.min(255, Math.max(0, Math.round(tone[1] + jitter * 0.6)));
      const cb = Math.min(255, Math.max(0, Math.round(tone[2] + jitter * 0.4)));

      const bx = c * colW + offset + mortar * 0.5;
      const by = r * rowH + mortar * 0.5;
      const bw = colW - mortar;
      const bh = rowH - mortar;

      // Brick diffuse
      diffCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
      diffCtx.fillRect(bx, by, bw, bh);

      // Subtle top highlight & bottom shadow for depth
      diffCtx.fillStyle = 'rgba(255, 220, 195, 0.10)';
      diffCtx.fillRect(bx, by, bw, 2.5);
      diffCtx.fillStyle = 'rgba(40, 15, 8, 0.16)';
      diffCtx.fillRect(bx, by + bh - 2.5, bw, 2.5);

      // Wire-cut horizontal striations on brick face
      for (let s = 0; s < 8; s++) {
        const sy = by + 2 + hash2(wc * 17 + s, r, 606) * (bh - 4);
        const dark = hash2(s, r * 13 + wc, 707) > 0.5;
        diffCtx.fillStyle = dark ? 'rgba(55, 22, 12, 0.10)' : 'rgba(230, 175, 140, 0.08)';
        diffCtx.fillRect(bx + 1, sy, bw - 2, 1);
      }

      // Bump height (raised brick face with subtle edge chamfer)
      const bVal = 195 + Math.floor((hash2(wc, r, 808) - 0.5) * 32);
      bumpCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bumpCtx.fillRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

      for (let s = 0; s < 6; s++) {
        const sx = bx + hash2(s, r, 909) * bw;
        const sy = by + hash2(wc, s, 910) * bh;
        const bv = bVal - 30;
        bumpCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bumpCtx.fillRect(sx, sy, 6, 1.5);
      }

      // Roughness (matte fired clay ~0.78-0.88)
      const rVal = 195 + Math.floor(hash2(wc, r, 911) * 28);
      roughCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      roughCtx.fillRect(bx, by, bw, bh);
    }
  }

  cachedBrickSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 1, 1, 3.2),
    roughnessMap: finalizeTexture(roughC, 1, 1, false),
  };
  return cachedBrickSet;
}

export function getBrickTexture(): THREE.CanvasTexture {
  return getBrickTextures().map;
}

/* ============================================================================
 * 2. ARCHITECTURAL STUCCO PLASTER (Diffuse + Bump + Roughness)
 * ========================================================================== */
let cachedStuccoSet: PBRTextureSet | null = null;
export function getStuccoTextures(): PBRTextureSet {
  if (cachedStuccoSet) return cachedStuccoSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const macro = fbm(x / 32, y / 32, 3, 16, 111);
      const micro = fbm(x / 4, y / 4, 2, 128, 222);
      const grain = hash2(x, y, 333);

      // Warm limestone-cream stucco (#efeae0 base with subtle mineral depth)
      const base = 236 + (macro - 0.5) * 10 + (micro - 0.5) * 6 + (grain - 0.5) * 4;
      diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(base + 3)));
      diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(base - 2)));
      diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(base - 11)));
      diffImg.data[idx + 3] = 255;

      const b = Math.min(255, Math.max(0, Math.round(128 + (micro - 0.5) * 70 + (grain - 0.5) * 40)));
      bumpImg.data[idx] = b;
      bumpImg.data[idx + 1] = b;
      bumpImg.data[idx + 2] = b;
      bumpImg.data[idx + 3] = 255;

      const r = Math.min(255, Math.max(185, Math.round(215 + (macro - 0.5) * 30)));
      roughImg.data[idx] = r;
      roughImg.data[idx + 1] = r;
      roughImg.data[idx + 2] = r;
      roughImg.data[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedStuccoSet = {
    map: finalizeTexture(diffC, 3, 3, true),
    bumpMap: finalizeTexture(bumpC, 3, 3, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 3, 3, 1.4),
    roughnessMap: finalizeTexture(roughC, 3, 3, false),
  };
  return cachedStuccoSet;
}

/* ============================================================================
 * 3. WARM TEAK WOOD SLATS (Soffits, Doors, Window Frames)
 * ========================================================================== */
let cachedTeakSet: PBRTextureSet | null = null;
export function getTeakTextures(): PBRTextureSet {
  if (cachedTeakSet) return cachedTeakSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const slats = 14;
  const slatW = size / slats;
  const grooveWidth = 1.4;

  // Precompute x-invariant slat properties once outside the pixel loop
  const isGroove = new Uint8Array(size);
  const slatIdxArr = new Int16Array(size);
  const localXArr = new Float32Array(size);
  const slatShiftArr = new Float32Array(size);
  const edgeChamferArr = new Float32Array(size);

  for (let x = 0; x < size; x++) {
    const slatIdx = Math.floor(x / slatW);
    const localX = x - slatIdx * slatW;
    const groove = localX < grooveWidth || localX > slatW - grooveWidth;
    isGroove[x] = groove ? 1 : 0;
    slatIdxArr[x] = slatIdx;
    localXArr[x] = localX;
    slatShiftArr[x] = (hash2(slatIdx, 1, 777) - 0.5) * 24;
    edgeChamferArr[x] = Math.min(1, Math.min(localX - grooveWidth, slatW - grooveWidth - localX) / 2.2);
  }

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const diffData = diffImg.data;
  const bumpData = bumpImg.data;
  const roughData = roughImg.data;

  for (let y = 0; y < size; y++) {
    const yScaled = y / 64;
    const yPore = Math.floor(y / 2);
    const rowOff = y * size;

    for (let x = 0; x < size; x++) {
      const idx = (rowOff + x) * 4;

      if (isGroove[x]) {
        diffData[idx] = 34;
        diffData[idx + 1] = 20;
        diffData[idx + 2] = 11;
        diffData[idx + 3] = 255;

        bumpData[idx] = 25;
        bumpData[idx + 1] = 25;
        bumpData[idx + 2] = 25;
        bumpData[idx + 3] = 255;

        roughData[idx] = 235;
        roughData[idx + 1] = 235;
        roughData[idx + 2] = 235;
        roughData[idx + 3] = 255;
      } else {
        const slatIdx = slatIdxArr[x];
        const grainNoise = fbm((x + slatIdx * 19) / 8, yScaled, 3, 64, 888 + slatIdx * 13, 8);
        const ring = Math.sin((localXArr[x] * 0.9 + grainNoise * 8.5) * Math.PI) * 0.5 + 0.5;
        const finePore = hash2(x, yPore, 999);

        const shade = slatShiftArr[x] + (ring - 0.5) * 22 + (finePore - 0.5) * 8;
        const r = Math.min(255, Math.max(0, Math.round(126 + shade)));
        const g = Math.min(255, Math.max(0, Math.round(74 + shade * 0.62)));
        const b = Math.min(255, Math.max(0, Math.round(42 + shade * 0.36)));

        diffData[idx] = r;
        diffData[idx + 1] = g;
        diffData[idx + 2] = b;
        diffData[idx + 3] = 255;

        const bh = Math.round(
          140 + edgeChamferArr[x] * 55 + (ring - 0.5) * 28 - (finePore > 0.88 ? 25 : 0)
        );
        bumpData[idx] = bh;
        bumpData[idx + 1] = bh;
        bumpData[idx + 2] = bh;
        bumpData[idx + 3] = 255;

        const rv = Math.round(135 + (1 - ring) * 35);
        roughData[idx] = rv;
        roughData[idx + 1] = rv;
        roughData[idx + 2] = rv;
        roughData[idx + 3] = 255;
      }
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedTeakSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 1, 1, 2.4),
    roughnessMap: finalizeTexture(roughC, 1, 1, false),
  };
  return cachedTeakSet;
}

export function getTeakTexture(): THREE.CanvasTexture {
  return getTeakTextures().map;
}

/* ============================================================================
 * 4. ENGINEERED OAK WOOD FLOORING (Diffuse + Bump + Roughness)
 * ========================================================================== */
let cachedWoodFloorSet: PBRTextureSet | null = null;
export function getWoodFloorTextures(): PBRTextureSet {
  if (cachedWoodFloorSet) return cachedWoodFloorSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const rows = 10;
  const plankH = size / rows;

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const diffData = diffImg.data;
  const bumpData = bumpImg.data;
  const roughData = roughImg.data;

  const jointXs = Array.from({ length: rows }, (_, r) => {
    const j1 = Math.floor(hash2(r, 42, 303) * (size * 0.35) + size * 0.1);
    const j2 = j1 + Math.floor(size * 0.5);
    return [j1, j2] as const;
  });

  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / plankH);
    const localY = y - r * plankH;
    const hSeam = localY < 1.3 || localY > plankH - 1.3;
    const [jx1, jx2] = jointXs[r];
    const rowOff = y * size;

    for (let x = 0; x < size; x++) {
      const idx = (rowOff + x) * 4;
      const vSeam = Math.abs(x - jx1) < 1.3 || Math.abs(x - jx2) < 1.3;

      if (hSeam || vSeam) {
        diffData[idx] = 105;
        diffData[idx + 1] = 74;
        diffData[idx + 2] = 46;
        diffData[idx + 3] = 255;
        bumpData[idx] = 50;
        bumpData[idx + 1] = 50;
        bumpData[idx + 2] = 50;
        bumpData[idx + 3] = 255;
        roughData[idx] = 220;
        roughData[idx + 1] = 220;
        roughData[idx + 2] = 220;
        roughData[idx + 3] = 255;
      } else {
        const plankId = r * 2 + (x > jx1 && x < jx2 ? 1 : 0);
        const toneShift = (hash2(plankId, 9, 444) - 0.5) * 20;
        const g = fbm(x / 64, (y + plankId * 16) / 8, 3, 8, 555 + plankId, 64);
        const shade = toneShift + (g - 0.5) * 22;

        diffData[idx] = Math.min(255, Math.max(0, Math.round(192 + shade)));
        diffData[idx + 1] = Math.min(255, Math.max(0, Math.round(145 + shade * 0.78)));
        diffData[idx + 2] = Math.min(255, Math.max(0, Math.round(97 + shade * 0.55)));
        diffData[idx + 3] = 255;

        const bh = Math.round(170 + (g - 0.5) * 35);
        bumpData[idx] = bh;
        bumpData[idx + 1] = bh;
        bumpData[idx + 2] = bh;
        bumpData[idx + 3] = 255;

        const rv = Math.round(125 + (1 - g) * 35);
        roughData[idx] = rv;
        roughData[idx + 1] = rv;
        roughData[idx + 2] = rv;
        roughData[idx + 3] = 255;
      }
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedWoodFloorSet = {
    map: finalizeTexture(diffC, 2.5, 2.5, true),
    bumpMap: finalizeTexture(bumpC, 2.5, 2.5, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 2.5, 2.5, 2.0),
    roughnessMap: finalizeTexture(roughC, 2.5, 2.5, false),
  };
  return cachedWoodFloorSet;
}

export function getWoodFloorTexture(): THREE.CanvasTexture {
  return getWoodFloorTextures().map;
}

/* ============================================================================
 * 5. PERMEABLE GRASS-GRID CONCRETE PAVERS (Matches exterior.png driveway!)
 * ========================================================================== */
let cachedPaverSet: PBRTextureSet | null = null;
export function getGrassPaverTextures(): PBRTextureSet {
  if (cachedPaverSet) return cachedPaverSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const cells = 8;
  const step = size / cells;

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const diffData = diffImg.data;
  const bumpData = bumpImg.data;
  const roughData = roughImg.data;

  for (let y = 0; y < size; y++) {
    const cy = Math.floor(y / step);
    const sy = (y % step) / step;
    const dy = Math.abs(sy - 0.5);
    const rowOffset = (cy % 2) * 0.5;
    const inJointY = sy < 0.028 || sy > 0.972;
    const rowOff = y * size;

    for (let x = 0; x < size; x++) {
      const idx = (rowOff + x) * 4;
      const cx = Math.floor(x / step + rowOffset) % cells;

      // Offset alternate rows like staggered interlocking grass-grid blocks
      const sx = ((x / step + rowOffset) % 1 + 1) % 1;

      // Cross-shaped grass pocket inside concrete ring
      const dx = Math.abs(sx - 0.5);
      const inGrassHole =
        dx < 0.23 && dy < 0.28 && !(dx > 0.13 && dy > 0.14);
      const inJoint = inJointY || sx < 0.028 || sx > 0.972;

      const tuft = hash2(x, y, 702);

      if (inGrassHole) {
        const greenN = fbm(x / 4, y / 4, 3, 128, 704);
        const blade = tuft > 0.65 ? 14 : tuft < 0.25 ? -16 : 0;
        diffData[idx] = Math.min(255, Math.max(0, Math.round(68 + greenN * 24 + blade * 0.4)));
        diffData[idx + 1] = Math.min(255, Math.max(0, Math.round(92 + greenN * 28 + blade)));
        diffData[idx + 2] = Math.min(255, Math.max(0, Math.round(45 + greenN * 14)));
        diffData[idx + 3] = 255;

        const bh = Math.round(90 + tuft * 75);
        bumpData[idx] = bh;
        bumpData[idx + 1] = bh;
        bumpData[idx + 2] = bh;
        bumpData[idx + 3] = 255;

        roughData[idx] = 242;
        roughData[idx + 1] = 242;
        roughData[idx + 2] = 242;
        roughData[idx + 3] = 255;
      } else if (inJoint) {
        diffData[idx] = 104;
        diffData[idx + 1] = 102;
        diffData[idx + 2] = 88;
        diffData[idx + 3] = 255;
        bumpData[idx] = 55;
        bumpData[idx + 1] = 55;
        bumpData[idx + 2] = 55;
        bumpData[idx + 3] = 255;
        roughData[idx] = 240;
        roughData[idx + 1] = 240;
        roughData[idx + 2] = 240;
        roughData[idx + 3] = 255;
      } else {
        // Warm weathered stone-concrete paver
        const grit = fbm(x / 4, y / 4, 3, 128, 701);
        const blockVar = (hash2(cx + cy * 3, cy, 703) - 0.5) * 16;
        const tone = 176 + blockVar + (grit - 0.5) * 30 + (tuft - 0.5) * 12;
        const nearHole = dx < 0.28 && dy < 0.32;
        diffData[idx] = Math.min(255, Math.max(0, Math.round(tone - (nearHole ? 14 : 0))));
        diffData[idx + 1] = Math.min(255, Math.max(0, Math.round(tone - 4 - (nearHole ? 4 : 0))));
        diffData[idx + 2] = Math.min(255, Math.max(0, Math.round(tone - 14 - (nearHole ? 12 : 0))));
        diffData[idx + 3] = 255;

        const bh = Math.round(195 + (grit - 0.5) * 45);
        bumpData[idx] = bh;
        bumpData[idx + 1] = bh;
        bumpData[idx + 2] = bh;
        bumpData[idx + 3] = 255;

        const rv = Math.round(210 + (grit - 0.5) * 25);
        roughData[idx] = rv;
        roughData[idx + 1] = rv;
        roughData[idx + 2] = rv;
        roughData[idx + 3] = 255;
      }
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedPaverSet = {
    map: finalizeTexture(diffC, 4.2, 2.8, true),
    bumpMap: finalizeTexture(bumpC, 4.2, 2.8, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 4.2, 2.8, 2.8),
    roughnessMap: finalizeTexture(roughC, 4.2, 2.8, false),
  };
  return cachedPaverSet;
}

export function getGrassPaverTexture(): THREE.CanvasTexture {
  return getGrassPaverTextures().map;
}

/* ============================================================================
 * 6. TERRAZZO STONE (Diffuse + Roughness)
 * ========================================================================== */
let cachedTerrazzoSet: PBRTextureSet | null = null;
export function getTerrazzoTextures(): PBRTextureSet {
  if (cachedTerrazzoSet) return cachedTerrazzoSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size, true);
  const [roughC, roughCtx] = createCanvas(size, size);

  diffCtx.fillStyle = '#eae4da';
  diffCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = 'rgb(140, 140, 140)';
  bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = 'rgb(115, 115, 115)';
  roughCtx.fillRect(0, 0, size, size);

  const chipColors = ['#c4b4a0', '#ab6a4c', '#747b70', '#d6c9b8', '#8e6d57', '#555b56'];
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 1, 901) * size;
    const y = hash2(i, 2, 901) * size;
    const r = 2 + hash2(i, 3, 901) * 6;
    const verts: Array<[number, number]> = [];
    for (let v = 0; v < 5; v++) {
      const ang = (v / 5) * Math.PI * 2;
      const rad = r * (0.65 + hash2(i, v, 902) * 0.55);
      verts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }
    const margin = r * 1.25 + 2;
    const dxOffsets = [0];
    if (x - margin < 0) dxOffsets.push(size);
    if (x + margin > size) dxOffsets.push(-size);
    const dyOffsets = [0];
    if (y - margin < 0) dyOffsets.push(size);
    if (y + margin > size) dyOffsets.push(-size);

    const color = chipColors[i % chipColors.length];
    for (const ox of dxOffsets) {
      for (const oy of dyOffsets) {
        const cx = x + ox;
        const cy = y + oy;
        diffCtx.fillStyle = color;
        diffCtx.beginPath();
        diffCtx.moveTo(cx + verts[0][0], cy + verts[0][1]);
        for (let v = 1; v < verts.length; v++) {
          diffCtx.lineTo(cx + verts[v][0], cy + verts[v][1]);
        }
        diffCtx.closePath();
        diffCtx.fill();

        roughCtx.fillStyle = 'rgb(75, 75, 75)';
        roughCtx.beginPath();
        roughCtx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
        roughCtx.fill();
      }
    }
  }

  cachedTerrazzoSet = {
    map: finalizeTexture(diffC, 2.5, 2.5, true),
    bumpMap: finalizeTexture(bumpC, 2.5, 2.5, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 2.5, 2.5, 1.0),
    roughnessMap: finalizeTexture(roughC, 2.5, 2.5, false),
  };
  return cachedTerrazzoSet;
}

export function getTerrazzoTexture(): THREE.CanvasTexture {
  return getTerrazzoTextures().map;
}

/* ============================================================================
 * 7. ASPHALT ROAD & TROPICAL LAWN TEXTURES
 * ========================================================================== */
let cachedAsphaltSet: PBRTextureSet | null = null;
export function getAsphaltTextures(): PBRTextureSet {
  if (cachedAsphaltSet) return cachedAsphaltSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const macro = fbm(x / 32, y / 32, 3, 16, 611);
      const grit = hash2(x, y, 612);
      const val = 58 + (macro - 0.5) * 16 + (grit - 0.5) * 24;

      diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(val + 2)));
      diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(val + 1)));
      diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(val)));
      diffImg.data[idx + 3] = 255;

      const bh = Math.min(255, Math.max(0, Math.round(128 + (grit - 0.5) * 110)));
      bumpImg.data[idx] = bh;
      bumpImg.data[idx + 1] = bh;
      bumpImg.data[idx + 2] = bh;
      bumpImg.data[idx + 3] = 255;

      const rv = Math.round(215 + (grit - 0.5) * 25);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedAsphaltSet = {
    map: finalizeTexture(diffC, 6, 1.5, true),
    bumpMap: finalizeTexture(bumpC, 6, 1.5, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 6, 1.5, 2.5),
    roughnessMap: finalizeTexture(roughC, 6, 1.5, false),
  };
  return cachedAsphaltSet;
}

let cachedLawnTex: THREE.CanvasTexture | null = null;
export function getLawnTexture(): THREE.CanvasTexture {
  if (cachedLawnTex) return cachedLawnTex;
  const size = 512;
  const [c, ctx] = createCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const yScaled = y / 32;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const idx = (rowOff + x) * 4;
      const macro = fbm(x / 32, yScaled, 3, 16, 811);
      const blade = hash2(x, y, 812);
      data[idx] = Math.round(78 + macro * 28 + (blade - 0.5) * 14);
      data[idx + 1] = Math.round(114 + macro * 32 + (blade - 0.5) * 18);
      data[idx + 2] = Math.round(54 + macro * 18 + (blade - 0.5) * 10);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedLawnTex = finalizeTexture(c, 12, 12, true);
  return cachedLawnTex;
}

let cachedBarkTex: THREE.CanvasTexture | null = null;
export function getPalmBarkTexture(): THREE.CanvasTexture {
  if (cachedBarkTex) return cachedBarkTex;
  const size = 256;
  const [c, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#736152';
  ctx.fillRect(0, 0, size, size);
  const rings = 22;
  const rh = size / rings;
  for (let r = 0; r < rings; r++) {
    const shade = (hash2(r, 1, 950) - 0.5) * 20;
    ctx.fillStyle = `rgb(${115 + shade}, ${96 + shade * 0.8}, ${80 + shade * 0.7})`;
    ctx.fillRect(0, r * rh, size, rh - 2);
    ctx.fillStyle = 'rgba(42, 33, 26, 0.45)';
    ctx.fillRect(0, (r + 1) * rh - 2.5, size, 2.5);
  }
  cachedBarkTex = finalizeTexture(c, 1, 4, true);
  return cachedBarkTex;
}

/* ============================================================================
 * 8. DARK ESPRESSO ROOF SHINGLES / TILES (Diffuse + Bump + Roughness)
 * ========================================================================== */
let cachedRoofShingleSet: PBRTextureSet | null = null;
export function getRoofShingleTextures(): PBRTextureSet {
  if (cachedRoofShingleSet) return cachedRoofShingleSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size, true);
  const [roughC, roughCtx] = createCanvas(size, size);

  const rows = 14;
  const cols = 7;
  const rowH = size / rows;
  const colW = size / cols;

  diffCtx.fillStyle = '#241b17';
  diffCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = 'rgb(65, 65, 65)';
  bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = 'rgb(195, 195, 195)';
  roughCtx.fillRect(0, 0, size, size);

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const wc = ((c % cols) + cols) % cols;
      const sx = c * colW + offset + 1.5;
      const sy = r * rowH + 1.5;
      const sw = colW - 3;
      const sh = rowH - 2.5;
      const jitter = (hash2(wc + 11, r, 1201) - 0.5) * 14;
      const cr = Math.round(58 + jitter);
      const cg = Math.round(43 + jitter * 0.75);
      const cb = Math.round(37 + jitter * 0.65);

      diffCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
      diffCtx.fillRect(sx, sy, sw, sh);
      diffCtx.fillStyle = 'rgba(20, 12, 10, 0.38)';
      diffCtx.fillRect(sx, sy + sh - 3, sw, 3);

      const bv = Math.round(165 + jitter * 1.4);
      bumpCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bumpCtx.fillRect(sx, sy, sw, sh - 2);

      const rv = Math.round(170 + (hash2(wc, r, 1202) - 0.5) * 30);
      roughCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      roughCtx.fillRect(sx, sy, sw, sh);
    }
  }

  // Subtle mineral granule noise
  for (let i = 0; i < 4500; i++) {
    const gx = hash2(i, 1, 1203) * size;
    const gy = hash2(i, 2, 1203) * size;
    const g = hash2(i, 3, 1203) > 0.5 ? 'rgba(255,235,220,0.06)' : 'rgba(10,8,6,0.12)';
    diffCtx.fillStyle = g;
    diffCtx.fillRect(gx, gy, 2, 2);
  }

  cachedRoofShingleSet = {
    map: finalizeTexture(diffC, 3.2, 4.2, true),
    bumpMap: finalizeTexture(bumpC, 3.2, 4.2, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 3.2, 4.2, 3.4),
    roughnessMap: finalizeTexture(roughC, 3.2, 4.2, false),
  };
  return cachedRoofShingleSet;
}

/* ============================================================================
 * 9. TERRACOTTA PORCH FLOOR TILES (Matches backside_view.png porch & steps)
 * ========================================================================== */
let cachedTerracottaTileSet: PBRTextureSet | null = null;
export function getTerracottaTileTextures(): PBRTextureSet {
  if (cachedTerracottaTileSet) return cachedTerracottaTileSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size, true);
  const [roughC, roughCtx] = createCanvas(size, size);

  diffCtx.fillStyle = '#735a4b';
  diffCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = 'rgb(80, 80, 80)';
  bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = 'rgb(220, 220, 220)';
  roughCtx.fillRect(0, 0, size, size);

  const grid = 4;
  const step = size / grid;
  const grout = 4;

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const tx = c * step + grout * 0.5;
      const ty = r * step + grout * 0.5;
      const ts = step - grout;
      const shift = (hash2(c, r, 1401) - 0.5) * 18;
      const cr = Math.min(255, Math.max(0, Math.round(186 + shift)));
      const cg = Math.min(255, Math.max(0, Math.round(115 + shift * 0.7)));
      const cb = Math.min(255, Math.max(0, Math.round(76 + shift * 0.45)));

      diffCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
      diffCtx.fillRect(tx, ty, ts, ts);

      // Subtle mottled clay variation
      for (let k = 0; k < 28; k++) {
        const px = tx + hash2(c * 13 + k, r, 1402) * (ts - 8);
        const py = ty + hash2(c, r * 17 + k, 1403) * (ts - 8);
        diffCtx.fillStyle = k % 2 === 0 ? 'rgba(255, 225, 195, 0.08)' : 'rgba(70, 32, 16, 0.09)';
        diffCtx.fillRect(px, py, 10, 10);
      }

      bumpCtx.fillStyle = 'rgb(188, 188, 188)';
      bumpCtx.fillRect(tx + 1, ty + 1, ts - 2, ts - 2);

      const rv = Math.round(150 + (hash2(c, r, 1404) - 0.5) * 24);
      roughCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      roughCtx.fillRect(tx, ty, ts, ts);
    }
  }

  cachedTerracottaTileSet = {
    map: finalizeTexture(diffC, 2.2, 1.4, true),
    bumpMap: finalizeTexture(bumpC, 2.2, 1.4, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 2.2, 1.4, 2.6),
    roughnessMap: finalizeTexture(roughC, 2.2, 1.4, false),
  };
  return cachedTerracottaTileSet;
}

/* ============================================================================
 * 10. BOTANICAL FOLIAGE & PALM BARK PBR SETS (Diffuse + Normal + Roughness)
 * ========================================================================== */
let cachedBarkSet: PBRTextureSet | null = null;
export function getPalmBarkTextures(): PBRTextureSet {
  if (cachedBarkSet) return cachedBarkSet;
  const size = 256;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size, true);
  const [roughC, roughCtx] = createCanvas(size, size);

  diffCtx.fillStyle = '#705e4f';
  diffCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = 'rgb(160, 160, 160)';
  bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = 'rgb(228, 228, 228)';
  roughCtx.fillRect(0, 0, size, size);

  const rings = 24;
  const rh = size / rings;
  for (let r = 0; r < rings; r++) {
    const shade = (hash2(r, 1, 950) - 0.5) * 24;
    diffCtx.fillStyle = `rgb(${112 + shade}, ${94 + shade * 0.8}, ${78 + shade * 0.7})`;
    diffCtx.fillRect(0, r * rh, size, rh - 1.5);
    diffCtx.fillStyle = 'rgba(36, 28, 22, 0.55)';
    diffCtx.fillRect(0, (r + 1) * rh - 2, size, 2);

    bumpCtx.fillStyle = `rgb(${175 + Math.round(shade)}, ${175 + Math.round(shade)}, ${175 + Math.round(shade)})`;
    bumpCtx.fillRect(0, r * rh, size, rh - 1.5);
    bumpCtx.fillStyle = 'rgb(55, 55, 55)';
    bumpCtx.fillRect(0, (r + 1) * rh - 2, size, 2);
  }
  // Vertical fibrous bark streaks
  for (let i = 0; i < 600; i++) {
    const sx = hash2(i, 1, 951) * size;
    const sy = hash2(i, 2, 951) * size;
    diffCtx.fillStyle = i % 2 === 0 ? 'rgba(40,30,22,0.18)' : 'rgba(165,148,132,0.14)';
    diffCtx.fillRect(sx, sy, 1.5, 8);
    bumpCtx.fillStyle = i % 2 === 0 ? 'rgba(90,90,90,0.35)' : 'rgba(220,220,220,0.3)';
    bumpCtx.fillRect(sx, sy, 1.5, 8);
  }

  cachedBarkSet = {
    map: finalizeTexture(diffC, 1, 4, true),
    bumpMap: finalizeTexture(bumpC, 1, 4, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 1, 4, 3.0),
    roughnessMap: finalizeTexture(roughC, 1, 4, false),
  };
  return cachedBarkSet;
}

let cachedLeafSet: PBRTextureSet | null = null;
export function getTropicalLeafTextures(): PBRTextureSet {
  if (cachedLeafSet) return cachedLeafSet;
  const size = 256;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const diffData = diffImg.data;
  const bumpData = bumpImg.data;
  const roughData = roughImg.data;

  // Precompute x-invariant midrib profile
  const distMidArr = new Float32Array(size);
  const midribArr = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const distMid = Math.abs(x / size - 0.5) * 2;
    distMidArr[x] = distMid;
    const m = distMid * (1 / 0.045);
    midribArr[x] = Math.exp(-(m * m));
  }

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 (base) -> 1 (tip)
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size; // 0..1 across width, 0.5 is midrib
      const distMid = distMidArr[x];
      const midrib = midribArr[x];
      // Angled secondary veins radiating from midrib toward leaf tip
      const veinPhase = (v * 14 - distMid * 4.5) * Math.PI * 2;
      const cosV = Math.cos(veinPhase);
      let secVein = 0;
      if (cosV > 0) {
        const c2 = cosV * cosV;
        const c4 = c2 * c2;
        secVein = c4 * c4 * (1 - midrib) * (1 - distMid * 0.45);
      }
      const cell = fbm(u * 14, v * 14, 3, 32, 1501);

      const bright = midrib * 48 + secVein * 24 + (cell - 0.5) * 18;
      const idx = (rowOff + x) * 4;
      diffData[idx] = Math.min(255, Math.max(0, Math.round(72 + bright * 0.9)));
      diffData[idx + 1] = Math.min(255, Math.max(0, Math.round(126 + bright)));
      diffData[idx + 2] = Math.min(255, Math.max(0, Math.round(48 + bright * 0.45)));
      diffData[idx + 3] = 255;

      const bh = Math.min(255, Math.max(0, Math.round(128 + midrib * 95 + secVein * 50 + (cell - 0.5) * 24)));
      bumpData[idx] = bh;
      bumpData[idx + 1] = bh;
      bumpData[idx + 2] = bh;
      bumpData[idx + 3] = 255;

      // Waxy cuticle (lower roughness on lamina, slightly rougher on veins)
      const rv = Math.min(255, Math.max(40, Math.round(82 + midrib * 55 + secVein * 28 + (cell - 0.5) * 22)));
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedLeafSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 1, 1, 2.2),
    roughnessMap: finalizeTexture(roughC, 1, 1, false),
  };
  return cachedLeafSet;
}

let cachedBananaLeafSet: PBRTextureSet | null = null;
export function getBananaLeafTextures(): PBRTextureSet {
  if (cachedBananaLeafSet) return cachedBananaLeafSet;
  const size = 256;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const diffData = diffImg.data;
  const bumpData = bumpImg.data;
  const roughData = roughImg.data;

  const distMidArr = new Float32Array(size);
  const midribArr = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const distMid = Math.abs(x / size - 0.5) * 2;
    distMidArr[x] = distMid;
    const m = distMid * (1 / 0.055);
    midribArr[x] = Math.exp(-(m * m));
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const distMid = distMidArr[x];
      const midrib = midribArr[x];
      // Dense parallel lateral veins characteristic of banana/bird-of-paradise leaves
      const latWave = Math.sin((v * 34 - distMid * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const cell = fbm(u * 12, v * 12, 3, 32, 1601);
      const sunTint = (1 - v) * 14 + (cell - 0.5) * 16;

      const idx = (rowOff + x) * 4;
      diffData[idx] = Math.min(255, Math.max(0, Math.round(92 + midrib * 48 + latWave * 14 + sunTint * 0.7)));
      diffData[idx + 1] = Math.min(255, Math.max(0, Math.round(146 + midrib * 40 + latWave * 18 + sunTint)));
      diffData[idx + 2] = Math.min(255, Math.max(0, Math.round(52 + midrib * 22 + latWave * 8)));
      diffData[idx + 3] = 255;

      const bh = Math.min(255, Math.max(0, Math.round(120 + midrib * 95 + latWave * 36)));
      bumpData[idx] = bh;
      bumpData[idx + 1] = bh;
      bumpData[idx + 2] = bh;
      bumpData[idx + 3] = 255;

      const rv = Math.min(255, Math.max(45, Math.round(86 + midrib * 45 + (1 - latWave) * 18)));
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedBananaLeafSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpBufferToNormalTexture(bumpImg.data, size, size, 1, 1, 2.4),
    roughnessMap: finalizeTexture(roughC, 1, 1, false),
  };
  return cachedBananaLeafSet;
}
