import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Deterministic fast hash in [0, 1) */
function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1) */
function valueNoise(x: number, y: number, period = 64, seed = 1337): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number, octaves = 4, period = 64, seed = 1337): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, period * freq, seed + i * 97);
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
 * Converts a grayscale height canvas into a seamless tangent-space RGB Normal Map
 * using a wrapping 3x3 Sobel gradient kernel for crisp micro-relief lighting.
 */
function bumpCanvasToNormalTexture(
  bumpCanvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  strength = 2.6
): THREE.CanvasTexture {
  const w = bumpCanvas.width;
  const h = bumpCanvas.height;
  const bCtx = bumpCanvas.getContext('2d')!;
  const src = bCtx.getImageData(0, 0, w, h).data;
  const [normC, normCtx] = createCanvas(w, h);
  const dst = normCtx.createImageData(w, h);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }

  normCtx.putImageData(dst, 0, 0);
  return finalizeTexture(normC, repeatX, repeatY, false);
}

/* ============================================================================
 * 1. TERRACOTTA WIRE-CUT BRICK (Diffuse + Bump + Roughness)
 * ========================================================================== */
let cachedBrickSet: PBRTextureSet | null = null;
export function getBrickTextures(): PBRTextureSet {
  if (cachedBrickSet) return cachedBrickSet;
  const size = 1024;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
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
  const mortar = 5;

  const brickTones: Array<[number, number, number]> = [
    [168, 79, 49],
    [154, 72, 44],
    [179, 89, 55],
    [142, 66, 41],
    [172, 85, 52],
    [160, 77, 48],
  ];

  // Subtle mortar speckle
  for (let i = 0; i < 6000; i++) {
    const mx = hash2(i, 1, 71) * size;
    const my = hash2(i, 2, 71) * size;
    const v = 135 + Math.floor(hash2(i, 3, 71) * 40);
    diffCtx.fillStyle = `rgb(${v + 8}, ${v}, ${v - 8})`;
    diffCtx.fillRect(mx, my, 2, 2);
  }

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const n = hash2(c + 10, r, 404);
      const tone = brickTones[Math.floor(n * brickTones.length)];
      const jitter = (hash2(c + 20, r, 505) - 0.5) * 18;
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
      diffCtx.fillRect(bx, by, bw, 4);
      diffCtx.fillStyle = 'rgba(40, 15, 8, 0.16)';
      diffCtx.fillRect(bx, by + bh - 4, bw, 4);

      // Wire-cut horizontal striations on brick face
      for (let s = 0; s < 14; s++) {
        const sy = by + 4 + hash2(c * 17 + s, r, 606) * (bh - 8);
        const dark = hash2(s, r * 13 + c, 707) > 0.5;
        diffCtx.fillStyle = dark ? 'rgba(55, 22, 12, 0.10)' : 'rgba(230, 175, 140, 0.08)';
        diffCtx.fillRect(bx + 2, sy, bw - 4, 1.5);
      }

      // Bump height (raised brick face with subtle edge chamfer)
      const bVal = 195 + Math.floor((hash2(c, r, 808) - 0.5) * 32);
      bumpCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bumpCtx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);

      for (let s = 0; s < 10; s++) {
        const sx = bx + hash2(s, r, 909) * bw;
        const sy = by + hash2(c, s, 910) * bh;
        const bv = bVal - 30;
        bumpCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bumpCtx.fillRect(sx, sy, 10, 2);
      }

      // Roughness (matte fired clay ~0.78-0.88)
      const rVal = 195 + Math.floor(hash2(c, r, 911) * 28);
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
    normalMap: bumpCanvasToNormalTexture(bumpC, 3, 3, 1.4),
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
  const size = 1024;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const slats = 14;
  const slatW = size / slats;

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const slatIdx = Math.floor(x / slatW);
      const localX = x - slatIdx * slatW;
      const groove = localX < 2.5 || localX > slatW - 2.5;

      const slatShift = (hash2(slatIdx, 1, 777) - 0.5) * 24;
      const grainNoise = fbm(
        (x + slatIdx * 37) / 14,
        y / 140,
        3,
        64,
        888 + slatIdx * 13
      );
      const ring = Math.sin(
        (localX * 0.45 + grainNoise * 8.5) * Math.PI
      ) * 0.5 + 0.5;
      const finePore = hash2(x, Math.floor(y / 3), 999);

      if (groove) {
        diffImg.data[idx] = 34;
        diffImg.data[idx + 1] = 20;
        diffImg.data[idx + 2] = 11;
        diffImg.data[idx + 3] = 255;

        bumpImg.data[idx] = 25;
        bumpImg.data[idx + 1] = 25;
        bumpImg.data[idx + 2] = 25;
        bumpImg.data[idx + 3] = 255;

        roughImg.data[idx] = 235;
        roughImg.data[idx + 1] = 235;
        roughImg.data[idx + 2] = 235;
        roughImg.data[idx + 3] = 255;
      } else {
        const edgeChamfer = Math.min(1, Math.min(localX - 2.5, slatW - 2.5 - localX) / 4);
        const shade = slatShift + (ring - 0.5) * 22 + (finePore - 0.5) * 8;
        const r = Math.min(255, Math.max(0, Math.round(126 + shade)));
        const g = Math.min(255, Math.max(0, Math.round(74 + shade * 0.62)));
        const b = Math.min(255, Math.max(0, Math.round(42 + shade * 0.36)));

        diffImg.data[idx] = r;
        diffImg.data[idx + 1] = g;
        diffImg.data[idx + 2] = b;
        diffImg.data[idx + 3] = 255;

        const bh = Math.round(140 + edgeChamfer * 55 + (ring - 0.5) * 28 - (finePore > 0.88 ? 25 : 0));
        bumpImg.data[idx] = bh;
        bumpImg.data[idx + 1] = bh;
        bumpImg.data[idx + 2] = bh;
        bumpImg.data[idx + 3] = 255;

        const rv = Math.round(135 + (1 - ring) * 35);
        roughImg.data[idx] = rv;
        roughImg.data[idx + 1] = rv;
        roughImg.data[idx + 2] = rv;
        roughImg.data[idx + 3] = 255;
      }
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedTeakSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 1, 1, 2.4),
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
  const size = 1024;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const rows = 10;
  const plankH = size / rows;

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  const jointXs = Array.from({ length: rows }, (_, r) =>
    Math.floor(hash2(r, 42, 303) * (size * 0.65) + size * 0.15)
  );

  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / plankH);
    const localY = y - r * plankH;
    const hSeam = localY < 2 || localY > plankH - 2;
    const jx = jointXs[r];

    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const vSeam = Math.abs(x - jx) < 2;
      const plankId = r * 2 + (x > jx ? 1 : 0);

      if (hSeam || vSeam) {
        diffImg.data[idx] = 105;
        diffImg.data[idx + 1] = 74;
        diffImg.data[idx + 2] = 46;
        diffImg.data[idx + 3] = 255;
        bumpImg.data[idx] = 50;
        bumpImg.data[idx + 1] = 50;
        bumpImg.data[idx + 2] = 50;
        bumpImg.data[idx + 3] = 255;
        roughImg.data[idx] = 220;
        roughImg.data[idx + 1] = 220;
        roughImg.data[idx + 2] = 220;
        roughImg.data[idx + 3] = 255;
      } else {
        const toneShift = (hash2(plankId, 9, 444) - 0.5) * 20;
        const g = fbm(x / 120, (y + plankId * 31) / 14, 3, 64, 555 + plankId);
        const shade = toneShift + (g - 0.5) * 22;

        diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(192 + shade)));
        diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(145 + shade * 0.78)));
        diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(97 + shade * 0.55)));
        diffImg.data[idx + 3] = 255;

        const bh = Math.round(170 + (g - 0.5) * 35);
        bumpImg.data[idx] = bh;
        bumpImg.data[idx + 1] = bh;
        bumpImg.data[idx + 2] = bh;
        bumpImg.data[idx + 3] = 255;

        const rv = Math.round(125 + (1 - g) * 35);
        roughImg.data[idx] = rv;
        roughImg.data[idx + 1] = rv;
        roughImg.data[idx + 2] = rv;
        roughImg.data[idx + 3] = 255;
      }
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedWoodFloorSet = {
    map: finalizeTexture(diffC, 2.5, 2.5, true),
    bumpMap: finalizeTexture(bumpC, 2.5, 2.5, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 2.5, 2.5, 2.0),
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
  const size = 1024;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const cells = 8;
  const step = size / cells;

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const cx = Math.floor(x / step);
      const cy = Math.floor(y / step);
      const lx = (x % step) / step; // 0..1
      const ly = (y % step) / step; // 0..1

      // Offset alternate rows like staggered interlocking grass-grid blocks
      const rowOffset = (cy % 2) * 0.5;
      const sx = ((x / step + rowOffset) % 1 + 1) % 1;
      const sy = ly;

      // Cross-shaped grass pocket inside concrete ring
      const dx = Math.abs(sx - 0.5);
      const dy = Math.abs(sy - 0.5);
      const inGrassHole =
        dx < 0.23 && dy < 0.28 && !(dx > 0.13 && dy > 0.14);
      const inJoint = sx < 0.028 || sx > 0.972 || sy < 0.028 || sy > 0.972;

      const grit = fbm(x / 6, y / 6, 3, 128, 701);
      const tuft = hash2(x, y, 702);
      const blockVar = (hash2(cx + cy * 3, cy, 703) - 0.5) * 16;

      if (inGrassHole) {
        const greenN = fbm(x / 6, y / 6, 3, 64, 704);
        const blade = tuft > 0.65 ? 14 : tuft < 0.25 ? -16 : 0;
        diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(68 + greenN * 24 + blade * 0.4)));
        diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(92 + greenN * 28 + blade)));
        diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(45 + greenN * 14)));
        diffImg.data[idx + 3] = 255;

        const bh = Math.round(90 + tuft * 75);
        bumpImg.data[idx] = bh;
        bumpImg.data[idx + 1] = bh;
        bumpImg.data[idx + 2] = bh;
        bumpImg.data[idx + 3] = 255;

        roughImg.data[idx] = 242;
        roughImg.data[idx + 1] = 242;
        roughImg.data[idx + 2] = 242;
        roughImg.data[idx + 3] = 255;
      } else if (inJoint) {
        diffImg.data[idx] = 104;
        diffImg.data[idx + 1] = 102;
        diffImg.data[idx + 2] = 88;
        diffImg.data[idx + 3] = 255;
        bumpImg.data[idx] = 55;
        bumpImg.data[idx + 1] = 55;
        bumpImg.data[idx + 2] = 55;
        bumpImg.data[idx + 3] = 255;
        roughImg.data[idx] = 240;
        roughImg.data[idx + 1] = 240;
        roughImg.data[idx + 2] = 240;
        roughImg.data[idx + 3] = 255;
      } else {
        // Warm weathered stone-concrete paver
        const tone = 176 + blockVar + (grit - 0.5) * 30 + (tuft - 0.5) * 12;
        const nearHole = dx < 0.28 && dy < 0.32;
        diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(tone - (nearHole ? 14 : 0))));
        diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(tone - 4 - (nearHole ? 4 : 0))));
        diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(tone - 14 - (nearHole ? 12 : 0))));
        diffImg.data[idx + 3] = 255;

        const bh = Math.round(195 + (grit - 0.5) * 45);
        bumpImg.data[idx] = bh;
        bumpImg.data[idx + 1] = bh;
        bumpImg.data[idx + 2] = bh;
        bumpImg.data[idx + 3] = 255;

        const rv = Math.round(210 + (grit - 0.5) * 25);
        roughImg.data[idx] = rv;
        roughImg.data[idx + 1] = rv;
        roughImg.data[idx + 2] = rv;
        roughImg.data[idx + 3] = 255;
      }

      // suppress unused warning if any
      void lx;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedPaverSet = {
    map: finalizeTexture(diffC, 4.2, 2.8, true),
    bumpMap: finalizeTexture(bumpC, 4.2, 2.8, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 4.2, 2.8, 2.8),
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
  const [bumpC, bumpCtx] = createCanvas(size, size);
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
    diffCtx.fillStyle = chipColors[i % chipColors.length];
    diffCtx.beginPath();
    diffCtx.moveTo(x, y);
    for (let v = 0; v < 5; v++) {
      const ang = (v / 5) * Math.PI * 2;
      const rad = r * (0.65 + hash2(i, v, 902) * 0.55);
      diffCtx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
    }
    diffCtx.closePath();
    diffCtx.fill();

    roughCtx.fillStyle = 'rgb(75, 75, 75)';
    roughCtx.beginPath();
    roughCtx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    roughCtx.fill();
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
    normalMap: bumpCanvasToNormalTexture(bumpC, 6, 1.5, 2.5),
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
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const macro = fbm(x / 28, y / 28, 3, 18, 811);
      const blade = hash2(x, y, 812);
      img.data[idx] = Math.round(78 + macro * 28 + (blade - 0.5) * 14);
      img.data[idx + 1] = Math.round(114 + macro * 32 + (blade - 0.5) * 18);
      img.data[idx + 2] = Math.round(54 + macro * 18 + (blade - 0.5) * 10);
      img.data[idx + 3] = 255;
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
  const [bumpC, bumpCtx] = createCanvas(size, size);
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
      const sx = c * colW + offset + 1.5;
      const sy = r * rowH + 1.5;
      const sw = colW - 3;
      const sh = rowH - 2.5;
      const jitter = (hash2(c + 11, r, 1201) - 0.5) * 14;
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

      const rv = Math.round(170 + (hash2(c, r, 1202) - 0.5) * 30);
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
  const [bumpC, bumpCtx] = createCanvas(size, size);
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
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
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
    diffCtx.fillRect(0, r * rh, size, rh - 3);
    diffCtx.fillStyle = 'rgba(36, 28, 22, 0.55)';
    diffCtx.fillRect(0, (r + 1) * rh - 3.5, size, 3.5);

    bumpCtx.fillStyle = `rgb(${175 + Math.round(shade)}, ${175 + Math.round(shade)}, ${175 + Math.round(shade)})`;
    bumpCtx.fillRect(0, r * rh, size, rh - 3);
    bumpCtx.fillStyle = 'rgb(55, 55, 55)';
    bumpCtx.fillRect(0, (r + 1) * rh - 3.5, size, 3.5);
  }
  // Vertical fibrous bark streaks
  for (let i = 0; i < 1200; i++) {
    const sx = hash2(i, 1, 951) * size;
    const sy = hash2(i, 2, 951) * size;
    diffCtx.fillStyle = i % 2 === 0 ? 'rgba(40,30,22,0.18)' : 'rgba(165,148,132,0.14)';
    diffCtx.fillRect(sx, sy, 2, 16);
    bumpCtx.fillStyle = i % 2 === 0 ? 'rgba(90,90,90,0.35)' : 'rgba(220,220,220,0.3)';
    bumpCtx.fillRect(sx, sy, 2, 16);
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
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 (base) -> 1 (tip)
    for (let x = 0; x < size; x++) {
      const u = x / size; // 0..1 across width, 0.5 is midrib
      const distMid = Math.abs(u - 0.5) * 2;
      const midrib = Math.exp(-Math.pow(distMid / 0.045, 2));
      // Angled secondary veins radiating from midrib toward leaf tip
      const veinPhase = (v * 14 - distMid * 4.5) * Math.PI * 2;
      const secVein = Math.pow(Math.max(0, Math.cos(veinPhase)), 8) * (1 - midrib) * (1 - distMid * 0.45);
      const cell = fbm(u * 14, v * 14, 3, 32, 1501);

      const bright = midrib * 48 + secVein * 24 + (cell - 0.5) * 18;
      const idx = (y * size + x) * 4;
      diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(72 + bright * 0.9)));
      diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(126 + bright)));
      diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(48 + bright * 0.45)));
      diffImg.data[idx + 3] = 255;

      const bh = Math.min(255, Math.max(0, Math.round(128 + midrib * 95 + secVein * 50 + (cell - 0.5) * 24)));
      bumpImg.data[idx] = bh;
      bumpImg.data[idx + 1] = bh;
      bumpImg.data[idx + 2] = bh;
      bumpImg.data[idx + 3] = 255;

      // Waxy cuticle (lower roughness on lamina, slightly rougher on veins)
      const rv = Math.min(255, Math.max(40, Math.round(82 + midrib * 55 + secVein * 28 + (cell - 0.5) * 22)));
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedLeafSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 1, 1, 2.2),
    roughnessMap: finalizeTexture(roughC, 1, 1, false),
  };
  return cachedLeafSet;
}

let cachedBananaLeafSet: PBRTextureSet | null = null;
export function getBananaLeafTextures(): PBRTextureSet {
  if (cachedBananaLeafSet) return cachedBananaLeafSet;
  const size = 512;
  const [diffC, diffCtx] = createCanvas(size, size);
  const [bumpC, bumpCtx] = createCanvas(size, size);
  const [roughC, roughCtx] = createCanvas(size, size);

  const diffImg = diffCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const distMid = Math.abs(u - 0.5) * 2;
      const midrib = Math.exp(-Math.pow(distMid / 0.055, 2));
      // Dense parallel lateral veins characteristic of banana/bird-of-paradise leaves
      const latWave = Math.sin((v * 34 - distMid * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const cell = fbm(u * 12, v * 12, 3, 32, 1601);
      const sunTint = (1 - v) * 14 + (cell - 0.5) * 16;

      const idx = (y * size + x) * 4;
      diffImg.data[idx] = Math.min(255, Math.max(0, Math.round(92 + midrib * 48 + latWave * 14 + sunTint * 0.7)));
      diffImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(146 + midrib * 40 + latWave * 18 + sunTint)));
      diffImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(52 + midrib * 22 + latWave * 8)));
      diffImg.data[idx + 3] = 255;

      const bh = Math.min(255, Math.max(0, Math.round(120 + midrib * 95 + latWave * 36)));
      bumpImg.data[idx] = bh;
      bumpImg.data[idx + 1] = bh;
      bumpImg.data[idx + 2] = bh;
      bumpImg.data[idx + 3] = 255;

      const rv = Math.min(255, Math.max(45, Math.round(86 + midrib * 45 + (1 - latWave) * 18)));
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  cachedBananaLeafSet = {
    map: finalizeTexture(diffC, 1, 1, true),
    bumpMap: finalizeTexture(bumpC, 1, 1, false),
    normalMap: bumpCanvasToNormalTexture(bumpC, 1, 1, 2.4),
    roughnessMap: finalizeTexture(roughC, 1, 1, false),
  };
  return cachedBananaLeafSet;
}
