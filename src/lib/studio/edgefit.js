// Fitting embroidery along a blouse edge (neckline or sleeve cuff).
//
// A DST is analysed for the edge it was digitised to follow: the inner side
// of its stitches facing the neck opening (U-shaped back neck, one-sided
// "half" front neck), or the bottom line of a straight border. Every stitch
// is then re-expressed as (distance along that edge, distance from it) and
// drawn into a straight strip. The engine lays the strip along the blouse
// edge, so the design's own edge sits on the blouse edge and motifs keep
// their proportions. PNGs are laid along the edge as they are.
//
// Design coordinates are DST units (0.1 mm), y pointing down as drawn.
import { heightToNormal, imageRelief, stitchMaps } from './realism.js';

/** Stitch length per cell of a 3×3 grid over the design, for shape detection. */
function occupancy(dst) {
  const w = dst.maxX - dst.minX || 1;
  const h = dst.maxY - dst.minY || 1;
  const grid = Array.from({ length: 3 }, () => [0, 0, 0]);
  let total = 0;
  for (const [x, y, nx, ny] of dst.lines) {
    const len = Math.hypot(nx - x, ny - y) || 1;
    const cx = Math.min(2, Math.floor((((x + nx) / 2 - dst.minX) / w) * 3));
    const cy = Math.min(2, Math.floor((((y + ny) / 2 - dst.minY) / h) * 3));
    grid[cy][cx] += len;
    total += len;
  }
  return grid.map((row) => row.map((v) => v / (total || 1)));
}

/** The DST turned by a multiple of 90° (clockwise as drawn). */
export function rotateDST(dst, quarterTurns) {
  const q = ((quarterTurns % 4) + 4) % 4;
  if (!q) return dst;
  const turn = (x, y) => (q === 1 ? [-y, x] : q === 2 ? [-x, -y] : [y, -x]);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const lines = dst.lines.map(([x, y, nx, ny, g]) => {
    const [a, b] = turn(x, y);
    const [c, d] = turn(nx, ny);
    minX = Math.min(minX, a, c);
    maxX = Math.max(maxX, a, c);
    minY = Math.min(minY, b, d);
    maxY = Math.max(maxY, b, d);
    return [a, b, c, d, g];
  });
  return { ...dst, lines, minX, maxX, minY, maxY };
}

/**
 * Shape of a DST: 'u' (neckline open at the top), 'half' (one side of a
 * neckline, open at the top right; `mirror` when it opens at the top left),
 * or 'straight' (a border or motif). Designs digitised sideways or upside
 * down are recognised too: `turns` is the quarter turns that set them upright.
 */
export function analyseShape(dst) {
  for (const turns of [0, 2, 1, 3]) {
    const found = shapeOf(turns ? rotateDST(dst, turns) : dst);
    if (found.shape !== 'straight') return { ...found, turns };
  }
  // A tall narrow strip is a border drawn sideways.
  return { shape: 'straight', mirror: false, turns: dst.maxY - dst.minY > (dst.maxX - dst.minX) * 2.2 ? 1 : 0 };
}

function shapeOf(dst) {
  const w = dst.maxX - dst.minX;
  const h = dst.maxY - dst.minY;
  if (w <= 0 || h <= 0 || w > h * 2.2) return { shape: 'straight', mirror: false };
  const g = occupancy(dst);
  const empty = (v) => v < 0.02;
  const used = (v) => v > 0.03;
  if (empty(g[0][1]) && used(g[0][0]) && used(g[0][2]) && used(g[2][1])) return { shape: 'u', mirror: false };
  if (empty(g[0][2]) && empty(g[1][2]) && used(g[0][0]) && used(g[2][2])) return { shape: 'half', mirror: false };
  if (empty(g[0][0]) && empty(g[1][0]) && used(g[0][2]) && used(g[2][0])) return { shape: 'half', mirror: true };
  return { shape: 'straight', mirror: false };
}

const smooth = (values, rounds) => {
  let v = values;
  for (let r = 0; r < rounds; r++) v = v.map((x, i) => (v[Math.max(0, i - 1)] + 2 * x + v[Math.min(v.length - 1, i + 1)]) / 4);
  return v;
};

/** Fills NaN gaps by linear interpolation. */
function fillGaps(values) {
  const out = values.slice();
  for (let i = 0; i < out.length; i++) {
    if (Number.isFinite(out[i])) continue;
    let a = i - 1;
    let b = i + 1;
    while (a >= 0 && !Number.isFinite(out[a])) a--;
    while (b < out.length && !Number.isFinite(out[b])) b++;
    out[i] = a >= 0 && b < out.length ? out[a] + ((out[b] - out[a]) * (i - a)) / (b - a) : a >= 0 ? out[a] : out[b];
  }
  return out;
}

/** Points sampled along every stitch (at most `step` apart): [x, y, group, newStitch]. */
function samples(dst, step) {
  const pts = [];
  for (const [x, y, nx, ny, g] of dst.lines) {
    const n = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / step));
    for (let k = 0; k <= n; k++) pts.push([x + ((nx - x) * k) / n, y + ((ny - y) * k) / n, g, k === 0]);
  }
  return pts;
}

/**
 * The design's edge as a polyline from its start (left arm / shoulder end /
 * left end) to its end, plus `fabric(p, e)`: +1 when p is on the fabric side.
 */
export function findEdge(dst, shape, mirror) {
  const pts = samples(dst, 8);
  if (shape === 'straight') {
    // Bottom or top: whichever side holds more stitching close to it (the border's edge line).
    const h = dst.maxY - dst.minY || 1;
    let near = 0;
    for (const [, y] of pts) near += y > dst.maxY - h * 0.15 ? 1 : y < dst.minY + h * 0.15 ? -1 : 0;
    const bottom = near >= 0;
    const bins = 160;
    const w = dst.maxX - dst.minX || 1;
    const env = new Array(bins).fill(NaN);
    for (const [x, y] of pts) {
      const i = Math.min(bins - 1, Math.floor(((x - dst.minX) / w) * bins));
      env[i] = Number.isFinite(env[i]) ? (bottom ? Math.max(env[i], y) : Math.min(env[i], y)) : y;
    }
    const ys = smooth(fillGaps(env), 6);
    const edge = ys.map((y, i) => [dst.minX + ((i + 0.5) / bins) * w, y]);
    return { edge, fabric: (p, e) => (bottom ? (p[1] <= e[1] ? 1 : -1) : p[1] >= e[1] ? 1 : -1) };
  }
  // Necklines: the inner envelope seen from a point in the opening.
  const w = dst.maxX - dst.minX;
  const anchor = shape === 'u' ? [(dst.minX + dst.maxX) / 2, dst.minY - 0.02 * w] : mirror ? [dst.minX, dst.minY] : [dst.maxX, dst.minY];
  // Angles (y down): U sweeps from left (π) through down (π/2) to right (0); a right-open half from left to down.
  const [a0, a1] = shape === 'u' ? [Math.PI, 0] : mirror ? [0, Math.PI / 2] : [Math.PI, Math.PI / 2];
  const bins = 240;
  const radii = Array.from({ length: bins }, () => []);
  for (const [x, y] of pts) {
    const a = Math.atan2(y - anchor[1], x - anchor[0]);
    const t = (a - a0) / (a1 - a0);
    if (t < 0 || t > 1) continue;
    radii[Math.min(bins - 1, Math.floor(t * bins))].push(Math.hypot(x - anchor[0], y - anchor[1]));
  }
  // The inner side of the bulk of the stitching: a few stray tie-in or jump
  // stitches inside the opening must not dent the edge.
  const env = radii.map((list) => {
    if (!list.length) return NaN;
    list.sort((a, b) => a - b);
    return list[Math.min(list.length - 1, Math.floor(list.length * 0.04))];
  });
  const filled = fillGaps(env);
  const median = filled.map((_, i) => {
    const win = filled.slice(Math.max(0, i - 3), i + 4).sort((a, b) => a - b);
    return win[win.length >> 1];
  });
  const rs = smooth(median, 6);
  let edge = rs.map((r, i) => {
    const a = a0 + ((i + 0.5) / bins) * (a1 - a0);
    return [anchor[0] + Math.cos(a) * r, anchor[1] + Math.sin(a) * r];
  });
  // Only the part of the envelope that is real stitching (the opening itself has none at the top).
  const first = env.findIndex(Number.isFinite);
  const last = env.length - 1 - [...env].reverse().findIndex(Number.isFinite);
  edge = edge.slice(Math.max(0, first), last + 1);
  const dist = (p) => Math.hypot(p[0] - anchor[0], p[1] - anchor[1]);
  return { edge, fabric: (p, e) => (dist(p) >= dist(e) ? 1 : -1) };
}

/** Resamples a polyline every `step` units and extends both ends straight by `extend`. */
function resample(line, step, extend) {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = cum.at(-1) || 1;
  const n = Math.max(2, Math.ceil(total / step));
  const out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const at = (i / n) * total;
    while (j < cum.length - 2 && cum[j + 1] < at) j++;
    const t = (at - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push([line[j][0] + (line[j + 1][0] - line[j][0]) * t, line[j][1] + (line[j + 1][1] - line[j][1]) * t]);
  }
  const ext = (a, b) => {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    const l = Math.hypot(dx, dy) || 1;
    return Array.from({ length: Math.ceil(extend / step) }, (_, k) => [a[0] + (dx / l) * step * (k + 1), a[1] + (dy / l) * step * (k + 1)]);
  };
  return [...ext(out[0], out[1]).reverse(), ...out, ...ext(out.at(-1), out.at(-2))];
}

/**
 * Smooths a design edge (resampled every 1 mm, extended 30 mm at both ends)
 * and returns nearest(x, y) → { s: distance along it, d: signed distance
 * from it (> 0 on the fabric side), i }. Shared by DSTs and design sheets.
 */
export function edgeMapper(rough, fabric) {
  // Smooth the edge over a few millimetres so no small kink can pinch the design.
  let edge = resample(rough, 10, 300);
  for (let round = 0; round < 40; round++)
    edge = edge.map((p, i) => (i === 0 || i === edge.length - 1 ? p : [(edge[i - 1][0] + 2 * p[0] + edge[i + 1][0]) / 4, (edge[i - 1][1] + 2 * p[1] + edge[i + 1][1]) / 4]));
  const cum = [0];
  for (let i = 1; i < edge.length; i++) cum.push(cum[i - 1] + Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]));

  // Nearest edge point for every sample, using a coarse grid over the edge points.
  const cell = 60;
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  edge.forEach((p, i) => {
    const k = key(p[0], p[1]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  const nearest = (x, y) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    let best = -1;
    let bd = Infinity;
    for (let ring = 0; ring < 60 && (best < 0 || ring * cell < Math.sqrt(bd) + cell); ring++) {
      for (let a = -ring; a <= ring; a++)
        for (let b = -ring; b <= ring; b++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue;
          for (const i of grid.get(`${cx + a},${cy + b}`) ?? []) {
            const d = (edge[i][0] - x) ** 2 + (edge[i][1] - y) ** 2;
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        }
    }
    // Refine on the two neighbouring segments.
    let s = cum[best];
    let dist = Math.sqrt(bd);
    for (const j of [best - 1, best]) {
      if (j < 0 || j + 1 >= edge.length) continue;
      const [ax, ay] = edge[j];
      const [bx, by] = edge[j + 1];
      const vx = bx - ax;
      const vy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(x - (ax + vx * t), y - (ay + vy * t));
      if (d < dist) {
        dist = d;
        s = cum[j] + t * (cum[j + 1] - cum[j]);
      }
    }
    return { s, d: dist * fabric([x, y], edge[best]), i: best };
  };

  return { edge, cum, nearest };
}

/** Neck profile (centre → shoulder end, mm) and opening of a U or half neckline edge; nulls otherwise. */
export function neckGeometry(rough, shape) {
  // The design's neck edge as a line from the centre (bottom) to the shoulder end:
  // [distance from the centre line, depth below the top] in mm. A U's two
  // halves are averaged (necklines are symmetric).
  let profile = null;
  if (shape === 'u' || shape === 'half') {
    const [x0, y0] = rough[0];
    const [x1, y1] = rough.at(-1);
    const cx = shape === 'u' ? (x0 + x1) / 2 : x1;
    const top = shape === 'u' ? Math.min(y0, y1) : y0;
    const N = 64;
    const half = (pts) => {
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const total = cum.at(-1) || 1;
      const out = [];
      let j = 0;
      for (let k = 0; k <= N; k++) {
        const at = (k / N) * total;
        while (j < cum.length - 2 && cum[j + 1] < at) j++;
        const t = (at - cum[j]) / (cum[j + 1] - cum[j] || 1);
        const x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t;
        const y = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t;
        out.push([Math.abs(x - cx), Math.max(0, y - top)]);
      }
      return out;
    };
    let line;
    if (shape === 'u') {
      let k = 0;
      rough.forEach((p, i) => {
        if (p[1] > rough[k][1]) k = i;
      });
      const a = half(rough.slice(0, k + 1).reverse());
      const b = half(rough.slice(k));
      line = a.map((p, i) => [(p[0] + b[i][0]) / 2, (p[1] + b[i][1]) / 2]);
    } else line = half(rough.slice().reverse());
    // Light smoothing of the inside points; the centre and the shoulder end stay put.
    for (let round = 0; round < 2; round++)
      line = line.map((p, i) => (i === 0 || i === line.length - 1 ? p : [(line[i - 1][0] + 2 * p[0] + line[i + 1][0]) / 4, (line[i - 1][1] + 2 * p[1] + line[i + 1][1]) / 4]));
    line[0][0] = 0;
    line[line.length - 1][1] = 0;
    const halfWidth = line[line.length - 1][0];
    profile = { halfWidth: halfWidth / 10, points: line.map(([x, d]) => [x / 10, d / 10]) };
  }
  let opening = null;
  if (shape === 'u' || shape === 'half') {
    const [sx, sy] = rough[0];
    const [ex, ey] = rough.at(-1);
    opening = shape === 'u' ? { width: Math.abs(ex - sx) / 10, depth: (Math.max(...rough.map((p) => p[1])) - Math.min(sy, ey)) / 10 } : { width: Math.abs(ex - sx) / 10, depth: Math.abs(ey - sy) / 10 };
  }
  return { profile, opening };
}

/**
 * Analyses a DST and draws it straightened along its edge.
 * Returns { canvas, shape, mirror, lengthMM, depthMM, opening } where
 * `opening` (U and half shapes) gives the neck opening the design was made
 * for, in mm: { width, depth } (width is the half-width for 'half').
 */
export function straightenDST(original, colors, forced) {
  const auto = analyseShape(original);
  const dst = rotateDST(original, auto.turns);
  const shape = forced && forced !== 'auto' ? forced : auto.shape;
  const mirror = shape === 'half' ? (forced === 'half' && auto.shape !== 'half' ? false : auto.mirror) : false;
  const { edge: rough, fabric } = findEdge(dst, shape, mirror);
  const { nearest } = edgeMapper(rough, fabric);

  const pts = samples(dst, 10).map(([x, y, g, start]) => ({ ...nearest(x, y), g, start }));
  let sMin = Infinity;
  let sMax = -Infinity;
  let dMin = Infinity;
  let dMax = -Infinity;
  for (const p of pts) {
    sMin = Math.min(sMin, p.s);
    sMax = Math.max(sMax, p.s);
    dMin = Math.min(dMin, p.d);
    dMax = Math.max(dMax, p.d);
  }
  // The design's own edge line starts at the blouse edge (no gap below its innermost stitches).
  const lengthMM = (sMax - sMin) / 10;
  const depthMM = (dMax - dMin) / 10;
  const ppm = Math.min(8, 2000 / Math.max(lengthMM, depthMM, 1));
  const pad = 4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.round(lengthMM * ppm) + pad * 2);
  canvas.height = Math.max(16, Math.round(depthMM * ppm) + pad * 2);
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = Math.max(1, 0.35 * ppm);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const X = (s) => pad + ((s - sMin) / 10) * ppm;
  const Y = (d) => canvas.height - pad - ((d - dMin) / 10) * ppm;
  const segments = [];
  let prev = null;
  for (const p of pts) {
    if (p.start || !prev || prev.g !== p.g) {
      prev = p;
      continue;
    }
    // A stitch that jumps across the edge (rare) is skipped rather than smeared.
    if (Math.abs(p.s - prev.s) > 80) {
      prev = p;
      continue;
    }
    ctx.strokeStyle = colors[p.g];
    ctx.beginPath();
    ctx.moveTo(X(prev.s), Y(prev.d));
    ctx.lineTo(X(p.s), Y(p.d));
    ctx.stroke();
    segments.push([X(prev.s), Y(prev.d), X(p.s), Y(p.d), colors[p.g]]);
    prev = p;
  }
  // Raised threads, satin direction and zari for the same strip.
  const maps = stitchMaps(canvas.width, canvas.height, segments, ctx.lineWidth);

  const { profile, opening } = neckGeometry(rough, shape);
  return { canvas, maps, shape, mirror, turns: auto.turns, lengthMM, depthMM, opening, profile };
}

/**
 * Draws `src` (and its relief maps, if any) centred and rotated into padded
 * canvases, so colour, relief, thread direction and zari stay aligned.
 */
export function placeWithMaps(src, maps, angle, maxSize = 4000) {
  const sw = src.width || 1;
  const sh = src.height || 1;
  const scale = Math.min(1, maxSize / sw, maxSize / sh);
  const place = (image, fill) => {
    const c = document.createElement('canvas');
    c.width = Math.round(sw * scale) + 16;
    c.height = Math.round(sh * scale) + 16;
    const ctx = c.getContext('2d');
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.drawImage(image, (-sw * scale) / 2, (-sh * scale) / 2, sw * scale, sh * scale);
    ctx.restore();
    return c;
  };
  const height = place(maps?.height ?? imageRelief(src), '#000');
  return {
    colour: place(src),
    normal: heightToNormal(height, 3.5, false),
    direction: maps?.dir ? place(maps.dir, 'rgb(128,128,0)') : null,
    metal: maps?.metal ? place(maps.metal, '#000') : null,
    aspect: sh / sw,
  };
}

export const PaavaiEdgeFit = {
  layout: (dst) => analyseShape(dst).shape,
  /**
   * Edge textures for panel p: colour, plus p.edgeMaps (normal, direction,
   * metal). Also sets p.edgeAspect (strip height ÷ length) and p.detectedLayout.
   */
  texture(THREE, p) {
    const cacheKey = JSON.stringify([p.layout, p.angle, p.colors, !!p.edgeImage, !!p.edgeRelief]);
    const source = p.edgeImage || p.image;
    if (p.edgeTexture && p.edgeSource === source && p.edgeCacheKey === cacheKey) return p.edgeTexture;
    disposeMaps(p);
    let src = p.edgeImage || p.image;
    let maps = p.edgeImage ? p.edgeRelief : p.imageRelief;
    let chosen = p.edgeImage ? 'prepared' : 'image';
    p.strip = null;
    if (!p.edgeImage && p.dst) {
      const strip = straightenDST(p.dst, p.colors, p.layout);
      src = strip.canvas;
      maps = strip.maps;
      chosen = strip.shape;
      p.strip = strip;
    }
    const placed = placeWithMaps(src, maps, p.angle);
    const tex = (canvas, colour) => {
      if (!canvas) return null;
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
      return t;
    };
    const texture = tex(placed.colour, true);
    p.edgeMaps = { normal: tex(placed.normal), direction: tex(placed.direction), metal: tex(placed.metal) };
    p.detectedLayout = chosen;
    p.edgeAspect = placed.aspect;
    p.edgeTexture = texture;
    p.edgeSource = source;
    p.edgeCacheKey = cacheKey;
    return texture;
  },
};

/** Frees a panel's edge textures. */
export function disposeMaps(p) {
  p.edgeTexture?.dispose();
  p.edgeTexture = null;
  for (const t of Object.values(p.edgeMaps ?? {})) t?.dispose();
  p.edgeMaps = null;
}
