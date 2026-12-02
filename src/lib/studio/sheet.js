// "Make 3D from a design sheet": one picture of a blouse design on a black
// background, laid out as the shop draws them:
//   - the big outer U          → back neck
//   - the smaller inner half   → front neck (wearer's right side)
//   - the strip at the bottom  → both sleeve borders
// Each piece is cut out, its satin edge is found (the same way as for a
// DST) and it is straightened along that edge into a strip, ready to lay on
// the blouse edge. A picture has no real size, so it is scaled to a standard
// back neck depth (STANDARD_BACK_DEPTH_MM); the other pieces keep their
// proportions to the back.
import { edgeMapper, findEdge, neckGeometry } from './edgefit.js';
import { imageRelief } from './realism.js';

export const STANDARD_BACK_DEPTH_MM = 250;
const MAX_SIDE = 2400;
const THREAD_LEVEL = 60; // brightest channel above this = thread, below = background

/** Gold, silver and copper thread colours (same rule as realism.isMetallic, without parsing a colour per pixel). */
function shinyColour(r, g, b) {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.08) return l > 0.7 && l < 0.92;
  let h;
  if (max === r / 255) h = ((g - b) / 255 / d + 6) % 6;
  else if (max === g / 255) h = (b - r) / 255 / d + 2;
  else h = (r - g) / 255 / d + 4;
  h /= 6;
  return h > 0.08 && h < 0.17 && s > 0.35 && l > 0.35 && l < 0.75;
}

/** Draws an image (File, ImageBitmap, HTMLImageElement or canvas) into a canvas, at most MAX_SIDE px. */
async function toCanvas(source) {
  const image = source instanceof Blob ? await createImageBitmap(source) : source;
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const c = document.createElement('canvas');
  c.width = Math.round(image.width * scale);
  c.height = Math.round(image.height * scale);
  c.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, c.width, c.height);
  if (source instanceof Blob) image.close?.();
  return c;
}

/** Thread mask: bright enough and not transparent. */
function threadMask(data, w, h) {
  const mask = new Uint8Array(w * h);
  for (let i = 0, n = w * h; i < n; i++) {
    const j = i * 4;
    if (data[j + 3] >= 128 && Math.max(data[j], data[j + 1], data[j + 2]) > THREAD_LEVEL) mask[i] = 1;
  }
  return mask;
}

/**
 * Paints out the website's watermark ("Paavai Embroidery · PE-…", greyish
 * white text in the bottom-right corner). The text lies over the embroidery,
 * so its pixels are filled in from the colours around them, layer by layer
 * from the outside in: over background they turn black again, over leaves
 * they take the leaf colours. Changes `data` in place.
 */
function paintOutWatermark(data, w, h) {
  const x0 = Math.floor(w * 0.35);
  const y0 = Math.floor(h * 0.84);
  const rw = w - x0;
  const rh = h - y0;
  const hole = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++)
    for (let x = 0; x < rw; x++) {
      const j = ((y + y0) * w + x + x0) * 4;
      const hi = Math.max(data[j], data[j + 1], data[j + 2]);
      if (hi > 75 && hi - Math.min(data[j], data[j + 1], data[j + 2]) < 36) hole[y * rw + x] = 1;
    }
  // Grow by 2 px to take the soft edge of the letters too.
  for (let pass = 0; pass < 2; pass++) {
    const prev = hole.slice();
    for (let y = 1; y < rh - 1; y++)
      for (let x = 1; x < rw - 1; x++)
        if (!prev[y * rw + x] && (prev[y * rw + x - 1] || prev[y * rw + x + 1] || prev[(y - 1) * rw + x] || prev[(y + 1) * rw + x])) hole[y * rw + x] = 1;
  }
  let left = hole.reduce((a, b) => a + b, 0);
  for (let guard = 0; left > 0 && guard < 200; guard++) {
    const fill = [];
    for (let y = 0; y < rh; y++)
      for (let x = 0; x < rw; x++) {
        if (!hole[y * rw + x]) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if ((dx || dy) && xx >= 0 && yy >= 0 && xx < rw && yy < rh && !hole[yy * rw + xx]) {
              const j = ((yy + y0) * w + xx + x0) * 4;
              r += data[j]; g += data[j + 1]; b += data[j + 2]; n++;
            }
          }
        if (n >= 2 || (n && guard > 20)) fill.push(y * rw + x, r / n, g / n, b / n);
      }
    if (!fill.length) break;
    for (let k = 0; k < fill.length; k += 4) {
      const c = fill[k];
      const j = ((((c / rw) | 0) + y0) * w + (c % rw) + x0) * 4;
      data[j] = fill[k + 1]; data[j + 1] = fill[k + 2]; data[j + 2] = fill[k + 3];
      hole[c] = 0;
      left--;
    }
  }
}

/** Connected pieces of the mask (stitches within `join` px count as one piece), on a 2× coarser grid. */
function pieces(mask, w, h, join) {
  const f = 2;
  const gw = Math.ceil(w / f);
  const gh = Math.ceil(h / f);
  const cell = new Uint8Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) cell[((y / f) | 0) * gw + ((x / f) | 0)] = 1;
  // Dilate (separable box) so the gaps between leaves and stems are bridged.
  const r = Math.ceil(join / f);
  const tmp = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    let run = -1e9;
    for (let x = 0; x < gw; x++) if (cell[y * gw + x]) run = x;
    else if (x - run <= r) tmp[y * gw + x] = 1;
    run = 1e9;
    for (let x = gw - 1; x >= 0; x--) {
      if (cell[y * gw + x]) run = x;
      if (cell[y * gw + x] || run - x <= r) tmp[y * gw + x] = 1;
    }
  }
  const grown = new Uint8Array(gw * gh);
  for (let x = 0; x < gw; x++) {
    let run = -1e9;
    for (let y = 0; y < gh; y++) {
      if (tmp[y * gw + x]) run = y;
      if (y - run <= r) grown[y * gw + x] = 1;
    }
    run = 1e9;
    for (let y = gh - 1; y >= 0; y--) {
      if (tmp[y * gw + x]) run = y;
      if (run - y <= r) grown[y * gw + x] = 1;
    }
  }
  // Label.
  const label = new Int32Array(gw * gh);
  const found = [];
  const stack = [];
  for (let start = 0; start < gw * gh; start++) {
    if (!grown[start] || label[start]) continue;
    const id = found.length + 1;
    const p = { id, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, area: 0 };
    label[start] = id;
    stack.push(start);
    while (stack.length) {
      const k = stack.pop();
      const x = k % gw;
      const y = (k / gw) | 0;
      if (cell[k]) {
        p.area++;
        p.x0 = Math.min(p.x0, x * f);
        p.y0 = Math.min(p.y0, y * f);
        p.x1 = Math.max(p.x1, x * f + f);
        p.y1 = Math.max(p.y1, y * f + f);
      }
      for (const n of [k - 1, k + 1, k - gw, k + gw]) {
        if (n < 0 || n >= gw * gh || label[n] || !grown[n]) continue;
        if ((n === k - 1 && x === 0) || (n === k + 1 && x === gw - 1)) continue;
        label[n] = id;
        stack.push(n);
      }
    }
    found.push(p);
  }
  const owner = (x, y) => label[((y / f) | 0) * gw + ((x / f) | 0)];
  return { found, owner };
}

/** The sheet's layout → which piece is which. Throws when it does not match. */
function assign(found, w, h) {
  const total = found.reduce((a, p) => a + p.area, 0);
  const real = found.filter((p) => p.area > total * 0.02);
  const strip = real.filter((p) => p.x1 - p.x0 > 2.5 * (p.y1 - p.y0) && (p.y0 + p.y1) / 2 > h * 0.6).sort((a, b) => b.area - a.area)[0];
  const necks = real.filter((p) => p !== strip).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
  const back = necks[0];
  const front = necks.find((p) => p !== back && p.x0 >= back.x0 && p.x1 <= back.x1 && p.y1 <= back.y1);
  if (!back || !front || !strip) throw new Error('missing');
  return { back, front, strip };
}

/** A piece cut out on a transparent background (soft edge), plus its thread points in sheet pixels. */
function cutOut(src, data, mask, owner, piece, w) {
  const pad = 4;
  const x0 = Math.max(0, piece.x0 - pad);
  const y0 = Math.max(0, piece.y0 - pad);
  const cw = Math.min(src.width, piece.x1 + pad) - x0;
  const ch = Math.min(src.height, piece.y1 + pad) - y0;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(cw, ch);
  const points = [];
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const sx = x + x0;
      const sy = y + y0;
      const k = sy * w + sx;
      if (!mask[k] || owner(sx, sy) !== piece.id) continue;
      const i = k * 4;
      const o = (y * cw + x) * 4;
      const hi = Math.max(data[i], data[i + 1], data[i + 2]);
      img.data[o] = data[i];
      img.data[o + 1] = data[i + 1];
      img.data[o + 2] = data[i + 2];
      img.data[o + 3] = Math.min(255, Math.round(((hi - THREAD_LEVEL) / 30) * 255));
      if (sx % 2 === 0 && sy % 2 === 0) points.push([sx, sy]);
    }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, x0, y0, points };
}

/**
 * Straightens a cut-out piece along its satin edge by warping its pixels:
 * each strip pixel (distance along the edge, distance from it) is read from
 * the edge point plus the edge normal times that distance.
 * `unit` converts sheet pixels to DST units (0.1 mm).
 */
function straighten(cut, shape, unit, probeOnly = false) {
  const pts = cut.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const lines = pts.map(([x, y]) => {
    const X = x * unit;
    const Y = y * unit;
    minX = Math.min(minX, X);
    maxX = Math.max(maxX, X);
    minY = Math.min(minY, Y);
    maxY = Math.max(maxY, Y);
    return [X, Y, X, Y, 0];
  });
  const pseudo = { lines, minX, maxX, minY, maxY };
  const { edge: rough, fabric } = findEdge(pseudo, shape, false);
  if (probeOnly) return neckGeometry(rough, shape);
  const { edge, cum, nearest } = edgeMapper(rough, fabric);
  let sMin = Infinity;
  let sMax = -Infinity;
  let dMin = Infinity;
  let dMax = -Infinity;
  for (let i = 0; i < lines.length; i += 3) {
    const m = nearest(lines[i][0], lines[i][1]);
    sMin = Math.min(sMin, m.s);
    sMax = Math.max(sMax, m.s);
    dMin = Math.min(dMin, m.d);
    dMax = Math.max(dMax, m.d);
  }
  const lengthMM = (sMax - sMin) / 10;
  const depthMM = (dMax - dMin) / 10;
  const W = Math.round(Math.min(2000, Math.max(64, lengthMM * 6)));
  const H = Math.max(16, Math.round((W * depthMM) / lengthMM));
  // Edge point and fabric-side normal at a distance s along the edge.
  const total = edge.length;
  const at = (s) => {
    let lo = 0;
    let hi = total - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < s) lo = mid;
      else hi = mid;
    }
    const t = Math.max(0, Math.min(1, (s - cum[lo]) / (cum[hi] - cum[lo] || 1)));
    const p = [edge[lo][0] + (edge[hi][0] - edge[lo][0]) * t, edge[lo][1] + (edge[hi][1] - edge[lo][1]) * t];
    const a = edge[Math.max(0, lo - 3)];
    const b = edge[Math.min(total - 1, hi + 3)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    let n = [-ty / l, tx / l];
    if (fabric([p[0] + n[0] * 20, p[1] + n[1] * 20], p) < 0) n = [-n[0], -n[1]];
    return { p, n };
  };
  const srcCtx = cut.canvas.getContext('2d', { willReadFrequently: true });
  const src = srcCtx.getImageData(0, 0, cut.canvas.width, cut.canvas.height).data;
  const sw = cut.canvas.width;
  const sh = cut.canvas.height;
  const sample = (x, y, out, o) => {
    // Bilinear read from the cut-out (x, y in its own pixels).
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const tx = x - fx;
    const ty = y - fy;
    for (let c = 0; c < 4; c++) out[o + c] = 0;
    for (const [dx, dy, wgt] of [
      [0, 0, (1 - tx) * (1 - ty)],
      [1, 0, tx * (1 - ty)],
      [0, 1, (1 - tx) * ty],
      [1, 1, tx * ty],
    ]) {
      const X = fx + dx;
      const Y = fy + dy;
      if (X < 0 || Y < 0 || X >= sw || Y >= sh) continue;
      const i = (Y * sw + X) * 4;
      const a = (src[i + 3] / 255) * wgt;
      out[o] += src[i] * a;
      out[o + 1] += src[i + 1] * a;
      out[o + 2] += src[i + 2] * a;
      out[o + 3] += a;
    }
    const a = out[o + 3];
    if (a > 0) for (let c = 0; c < 3; c++) out[o + c] /= a;
    out[o + 3] = Math.round(a * 255);
  };
  const strip = document.createElement('canvas');
  strip.width = W;
  strip.height = H;
  const sctx = strip.getContext('2d');
  const img = sctx.createImageData(W, H);
  const metal = document.createElement('canvas');
  metal.width = W;
  metal.height = H;
  const mctx = metal.getContext('2d');
  const mimg = mctx.createImageData(W, H);
  const px = new Float32Array(4);
  for (let u = 0; u < W; u++) {
    const { p, n } = at(sMin + ((u + 0.5) / W) * (sMax - sMin));
    for (let v = 0; v < H; v++) {
      const d = dMin + (1 - (v + 0.5) / H) * (dMax - dMin);
      const x = (p[0] + n[0] * d) / unit - cut.x0;
      const y = (p[1] + n[1] * d) / unit - cut.y0;
      sample(x, y, px, 0);
      const o = (v * W + u) * 4;
      img.data[o] = px[0];
      img.data[o + 1] = px[1];
      img.data[o + 2] = px[2];
      img.data[o + 3] = px[3];
      const shiny = px[3] > 128 && shinyColour(px[0], px[1], px[2]);
      mimg.data[o] = mimg.data[o + 1] = mimg.data[o + 2] = shiny ? 255 : 0;
      mimg.data[o + 3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);
  mctx.putImageData(mimg, 0, 0);
  const { profile, opening } = neckGeometry(rough, shape);
  return { strip, maps: { height: imageRelief(strip, Math.max(W, H)), metal }, shape, lengthMM, depthMM, profile, opening };
}

/**
 * Reads a design sheet. Returns { back, front, sleeve }: each { image (the
 * piece cut out, for free placement), strip, maps, shape, lengthMM, depthMM,
 * profile }. Throws Error('missing') when the layout is not recognised.
 * @typedef {ReturnType<typeof neckGeometry>} NeckGeometry
 * @typedef {{ image: HTMLCanvasElement, strip: HTMLCanvasElement, maps: { height: HTMLCanvasElement, metal: HTMLCanvasElement }, shape: string, lengthMM: number, depthMM: number, profile: NeckGeometry['profile'], opening: NeckGeometry['opening'] }} SheetPiece
 * @param {Blob | HTMLImageElement | HTMLCanvasElement | ImageBitmap} source
 * @returns {Promise<{ back: SheetPiece, front: SheetPiece, sleeve: SheetPiece }>}
 */
export async function readDesignSheet(source, { removeWatermark = false } = {}) {
  const canvas = await toCanvas(source);
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const pixels = ctx.getImageData(0, 0, w, h);
  const data = pixels.data;
  if (removeWatermark) {
    paintOutWatermark(data, w, h);
    ctx.putImageData(pixels, 0, 0);
  }
  const mask = threadMask(data, w, h);
  const { found, owner } = pieces(mask, w, h, Math.max(6, Math.round(Math.max(w, h) / 230)));
  const parts = assign(found, w, h);
  const cuts = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, cutOut(canvas, data, mask, owner, p, w)]));
  // Scale: the back neck's satin U is STANDARD_BACK_DEPTH_MM deep. Measure it in pixels first.
  const probe = straighten(cuts.back, 'u', 10, true);
  const pxDepth = probe.opening?.depth ?? 1; // mm at 1 px = 1 mm
  const unit = (STANDARD_BACK_DEPTH_MM / pxDepth) * 10;
  const back = straighten(cuts.back, 'u', unit);
  const front = straighten(cuts.front, 'half', unit);
  const sleeve = straighten(cuts.strip, 'straight', unit);
  return {
    back: { ...back, image: cuts.back.canvas },
    front: { ...front, image: cuts.front.canvas },
    sleeve: { ...sleeve, image: cuts.strip.canvas },
  };
}
