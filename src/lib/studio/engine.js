// The Blouse Studio 3D scene as a reusable engine: mannequin, blouse cut from
// the shell with adjustable necklines, sample zari borders, four embroidery
// panels (PNG or DST, fitted along the blouse edge or placed freely), size
// adjustments, neckline drag handles and an orbit camera.
//
// Ported from Paavai Blouse Studio (dist/app.js). The scene logic is the
// studio's; the page controls moved out so /studio, the design page's
// "View in 3D" and /admin can each drive it.
import * as THREE from 'three';
import { loadMannequin } from './model.js';
import { DEFAULT_NECK, FORM_BOTTOM, PaavaiShape } from './garment.js';
import { PaavaiFeatures } from './features.js';
import { PaavaiEdgeFit, disposeMaps } from './edgefit.js';
import { dressFormMaterial, embroideryMaterial, enableShadows, imageRelief, silkWeave, stitchMaps, studioSetup, tailoredSilk, walnutWood } from './realism.js';

/** Panel order used throughout the engine. */
export const PART_KEYS = ['front', 'sleeve_right', 'sleeve_left', 'back'];
// sleeve width 86 % gives a 30.3 cm elbow-sleeve round, typical for a 34" blouse.
export const DEFAULT_SIZE = { width: 100, length: 100, sleeve: 100, sleeveWidth: 86, frontHeight: 100, frontWidth: 100, backHeight: 100, backWidth: 100 };
export const SIZE_LIMITS = {
  width: [75, 135],
  length: [85, 120],
  sleeve: [75, 135],
  sleeveWidth: [80, 125],
  // Wide enough for real neck designs (e.g. a 20 cm deep front, a narrow deep back).
  frontHeight: [10, 140],
  frontWidth: [45, 140],
  backHeight: [40, 140],
  backWidth: [45, 140],
};
/**
 * Millimetres per model unit at width 100 %: the mannequin's bust measures
 * 3.53 units around, a 34" (86.4 cm) bust. Bust size in inches sets the
 * width: width % = bust ÷ 34 × 100. Used to fit designs at their real size.
 */
export const BASE_BUST_INCHES = 34;
export const MM_PER_UNIT = 244.6;
export const bustToWidth = (inches) => Math.round((inches / BASE_BUST_INCHES) * 100);
export const widthToBust = (width) => Math.round((width / 100) * BASE_BUST_INCHES * 2) / 2;
export const SIZE_PRESETS = { compact: { width: 90, length: 95, sleeve: 90 }, regular: { width: 100, length: 100, sleeve: 100 }, full: { width: 112, length: 105, sleeve: 108 } };
export const VIEWS = { front: 0, back: Math.PI, right: -Math.PI / 2, left: Math.PI / 2 };
/** Camera angle that shows each panel best. */
export const PANEL_VIEW = [-0.35, -1.57, 1.57, Math.PI];
/** Floor under the stand (the default view shows the form down to the top of the column, as in a studio photo). */
const FLOOR_Y = -4.6;
/** Height the camera looks at: the middle of the form from finial to hips, framed like the reference photos. */
const LOOK_Y = -0.42;
export const DST_PALETTE = ['#c8a65f', '#c27e99', '#81a186', '#ecd7a2', '#956dba', '#ab6c52'];
export const PLACEMENT_DEFAULTS = { mode: 'edge', layout: 'auto', width: 100, height: 100, x: 0, y: 0, angle: 0 };

/** One embroidery panel. `strip` and `edgeAspect` are filled in when a design is fitted along an edge. */
export const blankPanel = () => ({ ...PLACEMENT_DEFAULTS, border: true, image: null, edgeImage: null, imageRelief: null, edgeRelief: null, edgeMaps: null, lengthMM: 0, dst: null, colors: [], name: '', strip: null, edgeAspect: 0 });

/** Draws a DST's stitches onto a canvas with the given thread colours. */
export function rasterDST(dst, colors) {
  const w = Math.max(1, dst.maxX - dst.minX);
  const h = Math.max(1, dst.maxY - dst.minY);
  const scale = 1400 / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * scale) + 24;
  c.height = Math.ceil(h * scale) + 24;
  const ctx = c.getContext('2d');
  ctx.lineWidth = Math.max(1.35, 3.5 * scale);
  ctx.lineCap = 'round';
  const segments = [];
  for (const [x, y, nx, ny, g] of dst.lines) {
    const seg = [12 + (x - dst.minX) * scale, 12 + (y - dst.minY) * scale, 12 + (nx - dst.minX) * scale, 12 + (ny - dst.minY) * scale, colors[g]];
    ctx.strokeStyle = colors[g];
    ctx.beginPath();
    ctx.moveTo(seg[0], seg[1]);
    ctx.lineTo(seg[2], seg[3]);
    ctx.stroke();
    segments.push(seg);
  }
  // Raised-thread relief, satin direction and zari, aligned with the drawing.
  c.maps = stitchMaps(c.width, c.height, segments, ctx.lineWidth);
  return c;
}

/**
 * Creates the scene inside `container` (which should be position: relative).
 * Options: fabric, size, sampleBorder, autoRotate, onStatus(text, error),
 * onView(name), onAutoRotate(on), onNeckEdit(side|null), onSize(size).
 */
export async function createStudio(container, opts = {}) {
  const status = (t, error = false) => opts.onStatus?.(t, error);
  const geometries = await loadMannequin();

  const panels = PART_KEYS.map(() => ({ ...blankPanel(), border: opts.sampleBorder ?? true }));
  let fabric = opts.fabric ?? '#654577';
  let auto = opts.autoRotate ?? false;
  let azimuth = 0;
  let elevation = 0.12;
  let distance = 8.0;
  let disposed = false;
  // Draw only when something changed (saves phone batteries; still images cost nothing).
  let dirty = true;
  const invalidate = () => (dirty = true);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const pixelRatio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
  container.prepend(canvas);
  // Studio lighting, shadows and ambient occlusion (realism.js).
  const studioLook = studioSetup(renderer, scene, camera, { floorY: FLOOR_Y, floorShadow: 0, quality: opts.quality ?? 'high' });

  const model = new THREE.Group();
  scene.add(model);
  // A tailor's dress form: linen cover with seams, walnut and brass fittings.
  const skin = dressFormMaterial();
  const metal = new THREE.MeshStandardMaterial({ color: '#b8925a', metalness: 1, roughness: 0.32 });
  const wood = new THREE.MeshPhysicalMaterial({ map: walnutWood(), roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const resizable = [];
  const size = { ...DEFAULT_SIZE, ...opts.size };
  const mesh = (g, m, parent = model) => {
    const o = new THREE.Mesh(g, m);
    parent.add(o);
    return o;
  };

  const formGeometry = geometries.skin.clone();
  resizable.push(mesh(formGeometry, skin));
  // Turned walnut neck cap and finial, sized to the form's neck (as on the reference form).
  const lathe = (profile, material, y) => {
    const o = mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 64), material);
    o.position.y = y;
    return o;
  };
  {
    const pos = formGeometry.attributes.position.array;
    let top = -Infinity;
    for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i]);
    let r = 0;
    for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > top - 0.04) r = Math.max(r, Math.hypot(pos[i], pos[i + 2]));
    // Profile as [radius, height above the neck top]: a disc with a moulded rim, a ball, and a tapered urn with a flat top.
    lathe(
      [
        [0, -0.02], [r * 1.01, -0.02], [r * 1.06, 0.0], [r * 1.07, 0.03], [r * 1.02, 0.055], [r * 0.82, 0.07], [r * 0.35, 0.08],
        [r * 0.2, 0.1], [r * 0.3, 0.135], [r * 0.33, 0.16], [r * 0.3, 0.185], [r * 0.15, 0.205], [r * 0.13, 0.23],
        [r * 0.2, 0.3], [r * 0.3, 0.42], [r * 0.38, 0.5], [r * 0.4, 0.52], [r * 0.36, 0.535], [0, 0.535],
      ],
      wood,
      top,
    );
  }
  // Turned walnut column with a collar under the form, on a round base.
  const columnTop = FORM_BOTTOM + 0.01;
  const columnLength = columnTop - FLOOR_Y;
  lathe(
    [
      [0, 0], [0.5, 0], [0.52, 0.03], [0.5, 0.07], [0.36, 0.1], [0.16, 0.14], [0.11, 0.2],
      [0.085, 0.4], [0.075, columnLength * 0.55], [0.09, columnLength * 0.62], [0.12, columnLength * 0.7], [0.09, columnLength * 0.78],
      [0.075, columnLength * 0.82], [0.085, columnLength * 0.88], [0.13, columnLength * 0.93], [0.14, columnLength * 0.965], [0.125, columnLength],
      [0, columnLength],
    ],
    wood,
    FLOOR_Y,
  );

  const canvasTexture = () => {
    const make = (colour) => {
      const c = document.createElement('canvas');
      c.width = 2048;
      c.height = 1024;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return [c, t];
    };
    // Colour, raised-embroidery height (bump) and zari mask for designs placed freely on the silk.
    const [c, t] = make(true);
    const [hc, ht] = make(false);
    const [mc, mt] = make(false);
    return { c, t, hc, ht, mc, mt };
  };
  const textures = [canvasTexture(), canvasTexture(), canvasTexture()];
  // Silk: woven surface, soft sheen that catches the light along folds.
  const weave = silkWeave();
  weave.repeat.set(70, 70);
  // Silk with the reference blouse's tailoring (placket, princess seams) drawn on it.
  const cloth = textures.map(
    (t) =>
      tailoredSilk(new THREE.MeshPhysicalMaterial({
        map: t.t,
        normalMap: weave,
        normalScale: new THREE.Vector2(0.3, 0.3),
        bumpMap: t.ht,
        bumpScale: 1.2,
        metalnessMap: t.mt,
        metalness: 0.85,
        roughness: 0.66,
        sheen: 0.38,
        sheenRoughness: 0.35,
        // Silk glows in its own colour; the tint follows the chosen fabric (setFabricColors).
        sheenColor: new THREE.Color(fabric),
        side: THREE.DoubleSide,
      })),
  );

  // The blouse is the full shell cut at the current necklines.
  const shellGeometry = geometries.shell;
  // Necklines taken from neck designs (mm profiles: { halfWidth, points: [[x, depth]] }), per side.
  const neckProfiles = { front: opts.neck?.front ?? null, back: opts.neck?.back ?? null };
  /** Height of the shoulder line at |x| on one side (rest units), from the shell. */
  function shoulderTop(side, ax) {
    const pos = shellGeometry.attributes.position.array;
    let top = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      const z = pos[i + 2];
      if ((side === 'front' ? z < -0.02 : z > 0.02) || Math.abs(z) > 0.12) continue;
      if (Math.abs(Math.abs(pos[i]) - ax) < 0.02) top = Math.max(top, pos[i + 1]);
    }
    return Number.isFinite(top) ? top : 0.9;
  }
  /** A design's neck profile in rest model units, scaled by the side's neckline sliders (100 % = the design). */
  function profileUnits(side, prof) {
    if (!prof) return null;
    const sw = size[side + 'Width'] / 100;
    const sh = 1 + (100 - size[side + 'Height']) / 100;
    const kx = (MM_PER_UNIT * (size.width / 100)) / sw;
    const w = prof.halfWidth / kx;
    return { top: shoulderTop(side, w), w, xs: prof.points.map((p) => p[0] / kx), ds: prof.points.map((p) => (p[1] * sh) / MM_PER_UNIT) };
  }
  /**
   * The reference blouse's neckline for a side (garment.DEFAULT_NECK), shaped by
   * the side's sliders: width scales it sideways, height makes it shallower
   * (higher %) or deeper (0.006 units per %), the shoulder end staying put.
   */
  function defaultProfile(side, s, other = null) {
    const pts = DEFAULT_NECK[side];
    const end = pts[pts.length - 1];
    // Front and back necks meet at the same shoulder point: next to a design neckline, end where it ends.
    const sw = other ? other.w / end[0] : s[side + 'Width'] / 100;
    const top0 = end[1];
    const d0 = top0 - pts[0][1];
    const k = Math.max(0.05, (d0 - (s[side + 'Height'] - 100) * 0.006) / d0);
    const top = other ? other.top : top0;
    return { top, w: end[0] * sw, xs: pts.map((p) => p[0] * sw), ds: pts.map((p) => (top0 - p[1]) * k + (top - top0)) };
  }
  function neckShape(s = size) {
    const front = profileUnits('front', neckProfiles.front);
    const back = profileUnits('back', neckProfiles.back);
    return { ...s, frontProfile: front ?? defaultProfile('front', s, back), backProfile: back ?? defaultProfile('back', s, front) };
  }
  const first = PaavaiShape.build(THREE, shellGeometry, neckShape());
  const blouseMesh = mesh(first.geometry, cloth);
  resizable.push(blouseMesh);
  let currentPaths = first.paths;
  let hems = [];
  let borders = [];
  let uploadedEdges = [];
  const hemMaterials = [];

  const borderTexture = PaavaiFeatures.makeBorderTexture(THREE);
  const borderMaterial = new THREE.MeshStandardMaterial({ map: borderTexture, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

  // Rolled fabric edges remove the infinitely thin cutout look.
  const makeHems = (paths) =>
    paths.map((path) => {
      const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), true, 'centripetal');
      // Piped edge: a rolled, slightly darker binding.
      const material = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(fabric).multiplyScalar(0.82), roughness: 0.6, sheen: 0.5, sheenRoughness: 0.35, sheenColor: new THREE.Color(fabric) });
      return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(192, path.length * 2), 0.0095, 10, true), material);
    });
  const attachEdges = (cut) => {
    hems = makeHems(cut.paths);
    hemMaterials.splice(0, hemMaterials.length, ...hems.map((m) => m.material));
    borders = PaavaiFeatures.makeBorders(THREE, cut.geometry, cut.paths, borderMaterial);
    for (const m of [...hems, ...borders]) {
      model.add(m);
      resizable.push(m);
    }
    enableShadows(model);
  };
  attachEdges(first);

  function refreshUploads() {
    for (const old of uploadedEdges) {
      model.remove(old);
      old.geometry.dispose();
      old.material.dispose();
    }
    const oldSet = new Set(uploadedEdges);
    resizable.splice(0, resizable.length, ...resizable.filter((m) => !oldSet.has(m)));
    uploadedEdges = [];
    for (const p of panels) if (!p.image && p.edgeTexture) disposeMaps(p);
    if (!panels.some((p) => p.image && p.mode === 'edge')) return;
    const g = blouseMesh.geometry;
    const restGeometry = new THREE.BufferGeometry();
    restGeometry.setAttribute('position', new THREE.BufferAttribute(g.userData.restPosition || g.attributes.position.array, 3));
    restGeometry.setAttribute('normal', new THREE.BufferAttribute(g.userData.restNormal || g.attributes.normal.array, 3));
    // Embroidery along the edges: thread colour, raised threads, satin shine and zari.
    const materials = panels.map((p) => (p.image && p.mode === 'edge' ? embroideryMaterial(PaavaiEdgeFit.texture(THREE, p), p.edgeMaps) : embroideryMaterial(null, null)));
    // A DST (straightened along its own edge) keeps its proportions and its edge sits on the blouse edge;
    // a PNG keeps the studio's fixed band, as before.
    // Sleeve borders go on at their true length (in rest units of the cuff); necklines are fitted to the design.
    const sleeveScale = (size.sleeveWidth / 100) * Math.sqrt(size.width / 100);
    const options = panels.map((p, i) =>
      p.strip || p.edgeImage
        ? {
            aspect: p.edgeAspect,
            height: p.height,
            inset: 0.005 + Math.max(0, p.y) * 0.001,
            width: p.width,
            shift: p.x,
            trueLength: (i === 1 || i === 2) && (p.strip?.lengthMM || p.lengthMM) ? (p.strip?.lengthMM || p.lengthMM) / (MM_PER_UNIT * sleeveScale) : 0,
            // A plain gap at the underarm seam, as on a stitched sleeve (4 cm).
            seamGap: i === 1 || i === 2 ? 40 / (MM_PER_UNIT * sleeveScale) : 0,
          }
        : { bandWidth: (0.14 * p.height) / 100, inset: 0.012 + Math.max(0, p.y) * 0.001, width: p.width, shift: p.x },
    );
    uploadedEdges = PaavaiFeatures.makeBorders(THREE, restGeometry, currentPaths, materials, options);
    restGeometry.dispose();
    for (const m of uploadedEdges) {
      const p = panels[m.userData.panel];
      m.visible = !!p.image && p.mode === 'edge';
      model.add(m);
      resizable.push(m);
    }
    PaavaiFeatures.resizeMeshes(THREE, uploadedEdges, size);
    enableShadows(model);
  }

  const updateBorders = () => borders.forEach((m) => (m.visible = panels[m.userData.panel].border));

  function updateSize() {
    invalidate();
    PaavaiFeatures.resizeMeshes(THREE, resizable, size);
    opts.onSize?.({ ...size });
  }

  let appliedNeck = { length: size.length, frontHeight: size.frontHeight, frontWidth: size.frontWidth, backHeight: size.backHeight, backWidth: size.backWidth };
  function rebuildNeck() {
    try {
      const cut = PaavaiShape.build(THREE, shellGeometry, neckShape());
      const obsolete = new Set([...hems, ...borders]);
      for (const old of obsolete) {
        model.remove(old);
        old.geometry.dispose();
      }
      for (const old of hems) old.material.dispose();
      resizable.splice(0, resizable.length, ...resizable.filter((m) => !obsolete.has(m)));
      blouseMesh.geometry.dispose();
      blouseMesh.geometry = cut.geometry;
      currentPaths = cut.paths;
      attachEdges(cut);
      appliedNeck = { length: size.length, frontHeight: size.frontHeight, frontWidth: size.frontWidth, backHeight: size.backHeight, backWidth: size.backWidth };
      refreshUploads();
      updateSize();
      updateBorders();
      return true;
    } catch (error) {
      Object.assign(size, appliedNeck);
      opts.onSize?.({ ...size });
      status(error.message, true);
      return false;
    }
  }

  /** Neck opening of a cut blouse, in model units: front half-width or back width, and depth below the shoulder seam. */
  function measureNeck(paths, side) {
    const neck = paths.find((raw) => {
      const c = raw.reduce((a, p) => [a[0] + p[0] / raw.length, a[1] + p[1] / raw.length], [0, 0]);
      return Math.abs(c[0]) < 0.5 && c[1] > -0.4;
    });
    if (!neck) return null;
    const pts = neck.filter((p) => (side === 'front' ? p[2] > 0.02 : p[2] < -0.02));
    // Depth from this side's own highest point (its shoulder), so fitting one side never shifts the other.
    const top = Math.max(...pts.map((p) => p[1]));
    const xs = pts.map((p) => p[0]);
    return {
      width: side === 'front' ? Math.max(...xs.map(Math.abs)) : Math.max(...xs) - Math.min(...xs),
      depth: top - Math.min(...pts.map((p) => p[1])),
    };
  }

  /**
   * Reshapes the front or back neckline to the opening a neck design was
   * digitised for (mm): front = half-width and depth, back = width and depth.
   * A few trial cuts, each corrected from what it measured.
   */
  function fitNeck(side, opening) {
    // Widths follow the bust size (the form is scaled sideways); depths do not.
    const target = { width: opening.width / (MM_PER_UNIT * (size.width / 100)), depth: opening.depth / MM_PER_UNIT };
    const hk = side + 'Height';
    const wk = side + 'Width';
    const trial = { ...size };
    for (let round = 0; round < 5; round++) {
      let m;
      try {
        m = measureNeck(PaavaiShape.build(THREE, shellGeometry, neckShape(trial)).paths, side);
      } catch {
        m = null;
      }
      if (!m) break;
      const dh = (m.depth - target.depth) / 0.006;
      const ratio = target.width / m.width;
      if (Math.abs(m.depth - target.depth) < 0.008 && Math.abs(ratio - 1) < 0.02) break;
      trial[hk] = clampSize(hk, trial[hk] + dh);
      trial[wk] = clampSize(wk, trial[wk] * ratio);
    }
    size[hk] = trial[hk];
    size[wk] = trial[wk];
    return rebuildNeck();
  }

  // Soft contact shadow anchors the dress form to its pedestal.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d');
  const gradient = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(64,42,79,0.20)');
  gradient.addColorStop(1, 'rgba(64,42,79,0)');
  sctx.fillStyle = gradient;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const shadow = mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = FLOOR_Y + 0.003;

  /** Relief maps for a panel's image: a DST drawing carries its own; a PNG gets a soft relief once. */
  function reliefOf(p) {
    if (p.image?.maps) return p.image.maps;
    if (p.imageRelief) return p.imageRelief;
    if (p._reliefFor !== p.image) {
      p._reliefFor = p.image;
      p._relief = { height: imageRelief(p.image) };
    }
    return p._relief;
  }
  function drawDesign(ctx, p, rect, layer = 'colour') {
    if (!p.image || p.mode === 'edge') return;
    const maps = layer === 'colour' ? null : reliefOf(p);
    const source = layer === 'colour' ? p.image : layer === 'height' ? maps.height : maps.metal;
    if (!source) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(...rect);
    ctx.clip();
    const [x, y, w, h] = rect;
    const factor = Math.min((w * 0.9) / p.image.width, (h * 0.9) / p.image.height);
    ctx.translate(x + w / 2 + (p.x * w) / 100, y + h / 2 + (p.y * h) / 100);
    ctx.rotate((p.angle * Math.PI) / 180);
    const dw = (p.image.width * factor * p.width) / 100;
    const dh = (p.image.height * factor * p.height) / 100;
    if (layer !== 'colour') ctx.globalCompositeOperation = 'lighten';
    ctx.drawImage(source, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }
  function paint() {
    invalidate();
    textures.forEach((o, i) => {
      for (const [canvasKey, textureKey, layer, ground] of [
        ['c', 't', 'colour', fabric],
        ['hc', 'ht', 'height', '#000'],
        ['mc', 'mt', 'metal', '#000'],
      ]) {
        const c = o[canvasKey];
        const ctx = c.getContext('2d');
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, c.width, c.height);
        if (i === 0) {
          drawDesign(ctx, panels[0], [1536, 0, 512, 1024], layer);
          drawDesign(ctx, panels[3], [512, 0, 1024, 1024], layer);
        } else drawDesign(ctx, panels[i], [0, 0, 2048, 1024], layer);
        o[textureKey].needsUpdate = true;
      }
    });
    refreshUploads();
  }

  // ---------------------------------------------------------------- camera & input

  const views = Object.entries(VIEWS);
  const viewName = (a) => views.find(([, v]) => Math.abs(v - a) < 0.01)?.[0] ?? 'custom';
  let editSide = null;
  function setView(a) {
    if (editSide && Math.abs(a - (editSide === 'front' ? 0 : Math.PI)) > 0.01) stopEditing();
    azimuth = a;
    elevation = 0.1;
    setAuto(false);
    opts.onView?.(viewName(a));
  }
  function setAuto(on) {
    if (auto === on) return;
    auto = on;
    opts.onAutoRotate?.(on);
  }
  const zoom = (d) => (distance = Math.max(3.4, Math.min(10, d)));

  const touches = new Map();
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (editSide) return;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    setAuto(false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return;
    const old = touches.get(e.pointerId);
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) {
      const a = [...touches.values()];
      const len = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
      if (pinch) zoom((distance * pinch) / len);
      pinch = len;
    } else {
      azimuth -= (e.clientX - old[0]) * 0.009;
      elevation = Math.max(-0.35, Math.min(0.65, elevation + (e.clientY - old[1]) * 0.006));
    }
    opts.onView?.('custom');
  });
  const release = (e) => {
    touches.delete(e.pointerId);
    pinch = 0;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(distance + e.deltaY * 0.003);
    },
    { passive: false },
  );

  // ---------------------------------------------------------------- neckline handles

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  container.append(overlay);
  const handleElements = [];
  let draggedHandle = null;
  function stopEditing() {
    if (!editSide) return;
    editSide = null;
    draggedHandle = null;
    handleElements.forEach((h) => (h.element.hidden = true));
    opts.onNeckEdit?.(null);
  }
  function startEditing(side) {
    setView(side === 'front' ? 0 : Math.PI);
    editSide = side;
    setAuto(false);
    opts.onNeckEdit?.(side);
    positionHandles();
  }
  function neckAnchors() {
    const path = currentPaths.find((raw) => {
      const c = raw.reduce((a, p) => [a[0] + p[0] / raw.length, a[1] + p[1] / raw.length], [0, 0]);
      return Math.abs(c[0]) < 0.5 && c[1] > -0.4;
    });
    if (!path) return null;
    const points = path.filter((p) => (editSide === 'front' ? p[2] > 0.1 : p[2] < -0.1));
    if (!points.length) return null;
    const center = points.reduce((a, p) => (p[1] < a[1] ? p : a));
    const left = points.reduce((a, p) => (p[0] < a[0] ? p : a));
    const right = points.reduce((a, p) => (p[0] > a[0] ? p : a));
    return [left, center, right].map((p) => new THREE.Vector3((p[0] * size.width) / 100, p[1], (p[2] * size.width) / 100));
  }
  function positionHandles() {
    if (!editSide) return;
    const anchors = neckAnchors();
    if (!anchors) return;
    handleElements.forEach((h, i) => {
      h.anchor = anchors[i];
      h.element.hidden = false;
      if (draggedHandle?.handle === h) return;
      const point = h.anchor.clone().project(camera);
      h.element.style.left = ((point.x + 1) * container.clientWidth) / 2 + 'px';
      h.element.style.top = ((1 - point.y) * container.clientHeight) / 2 + 'px';
    });
  }
  function pointerOnNeck(event, anchor) {
    const r = container.getBoundingClientRect();
    const v = new THREE.Vector3(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
    const ray = v.sub(camera.position).normalize();
    if (Math.abs(ray.z) < 0.01) return anchor.clone();
    return camera.position.clone().addScaledVector(ray, (anchor.z - camera.position.z) / ray.z);
  }
  const clampSize = (k, v) => Math.max(SIZE_LIMITS[k][0], Math.min(SIZE_LIMITS[k][1], Math.round(v)));
  for (let index = 0; index < 3; index++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'neck-handle';
    button.hidden = true;
    button.textContent = index === 1 ? '↕' : '↔';
    button.dataset.handle = index === 1 ? 'height' : 'width';
    button.setAttribute('aria-label', index === 1 ? 'Neckline depth: drag, or use the up and down arrow keys' : 'Neckline width: drag, or use the left and right arrow keys');
    const h = { element: button, index, anchor: null };
    handleElements.push(h);
    overlay.append(button);
    button.addEventListener('pointerdown', (e) => {
      if (!editSide || !h.anchor) return;
      e.preventDefault();
      e.stopPropagation();
      button.setPointerCapture(e.pointerId);
      draggedHandle = { handle: h, side: editSide, start: pointerOnNeck(e, h.anchor), anchor: h.anchor.clone(), height: size[editSide + 'Height'], width: size[editSide + 'Width'] };
    });
    button.addEventListener('pointermove', (e) => {
      const d = draggedHandle;
      if (!d || d.handle !== h) return;
      e.preventDefault();
      const world = pointerOnNeck(e, d.anchor);
      if (index === 1) {
        size[d.side + 'Height'] = clampSize(d.side + 'Height', d.height + (world.y - d.start.y) / 0.006);
      } else size[d.side + 'Width'] = clampSize(d.side + 'Width', (d.width * Math.abs(world.x)) / Math.max(0.01, Math.abs(d.start.x)));
      const r = container.getBoundingClientRect();
      button.style.left = e.clientX - r.left + 'px';
      button.style.top = e.clientY - r.top + 'px';
      opts.onSize?.({ ...size });
    });
    button.addEventListener('pointerup', (e) => {
      if (draggedHandle?.handle !== h) return;
      e.preventDefault();
      draggedHandle = null;
      status('Updating neckline…');
      setTimeout(() => rebuildNeck() && status('Neckline updated.'), 0);
    });
    button.addEventListener('pointercancel', () => {
      const d = draggedHandle;
      if (!d || d.handle !== h) return;
      size[d.side + 'Height'] = d.height;
      size[d.side + 'Width'] = d.width;
      draggedHandle = null;
      opts.onSize?.({ ...size });
    });
    button.addEventListener('keydown', (e) => {
      if (!editSide) return;
      const k = editSide + (index === 1 ? 'Height' : 'Width');
      const delta = index === 1 ? (e.key === 'ArrowUp' ? 2 : e.key === 'ArrowDown' ? -2 : 0) : e.key === 'ArrowRight' ? 2 : e.key === 'ArrowLeft' ? -2 : 0;
      if (!delta) return;
      e.preventDefault();
      size[k] = clampSize(k, size[k] + delta);
      rebuildNeck();
    });
  }

  // ---------------------------------------------------------------- loop

  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    studioLook.setSize(w, h, pixelRatio);
    camera.aspect = w / h;
    // Portrait screens: step back so the sleeves stay in view.
    camera.fov = w / h < 0.75 ? 44 : 34;
    camera.updateProjectionMatrix();
    invalidate();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const setFabricColors = () => {
    hemMaterials.forEach((m) => {
      m.color.set(fabric).multiplyScalar(0.82);
      m.sheenColor.set(fabric).lerp(new THREE.Color('#ffffff'), 0.2);
    });
    cloth.forEach((m) => m.sheenColor.set(fabric).lerp(new THREE.Color('#ffffff'), 0.2));
  };
  updateSize();
  updateBorders();
  paint();
  setFabricColors();

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    status('3D graphics paused. Reload this page to reconnect.', true);
  });
  let last = performance.now();
  let lastView = '';
  renderer.setAnimationLoop((now) => {
    if (auto) azimuth += Math.min((now - last) / 1000, 0.05) * 0.35;
    last = now;
    const viewKey = `${azimuth},${elevation},${distance}`;
    if (!dirty && !editSide && viewKey === lastView) return;
    dirty = false;
    lastView = viewKey;
    camera.position.set(Math.sin(azimuth) * distance * Math.cos(elevation), distance * Math.sin(elevation) + LOOK_Y, Math.cos(azimuth) * distance * Math.cos(elevation));
    camera.lookAt(0, LOOK_Y, 0);
    camera.updateMatrixWorld();
    positionHandles();
    studioLook.render();
  });
  enableShadows(model);

  // ---------------------------------------------------------------- API

  let neckTimer = 0;
  return {
    panels,
    getSize: () => ({ ...size }),
    getFabric: () => fabric,
    setFabric(color) {
      fabric = color;
      invalidate();
      setFabricColors();
      paint();
    },
    /** Changes sizes; neckline keys re-cut the blouse (after `delay` ms, so sliders stay smooth). */
    setSize(patch, delay = 100) {
      // A design neckline is sized in mm, so the bust size (width) re-cuts it too.
      // Blouse length moves the hem cut, so it re-cuts too.
      const neck = Object.keys(patch).some((k) => (/Height$|Width$/.test(k) && k !== 'sleeveWidth') || k === 'length' || (k === 'width' && (neckProfiles.front || neckProfiles.back)));
      for (const [k, v] of Object.entries(patch)) if (k in SIZE_LIMITS) size[k] = clampSize(k, v);
      if (!neck) return void updateSize();
      clearTimeout(neckTimer);
      if (delay <= 0) return void rebuildNeck();
      status('Updating neckline…');
      neckTimer = setTimeout(() => rebuildNeck() && status('Neckline updated.'), delay);
    },
    /** Merges `patch` into panel `i` (0 front, 1 right sleeve, 2 left sleeve, 3 back) and repaints. */
    updatePanel(i, patch) {
      const p = panels[i];
      if ('image' in patch && p.image !== patch.image) p.image?.close?.();
      if ('image' in patch || 'dst' in patch || 'edgeImage' in patch) p.strip = null;
      Object.assign(p, patch);
      updateBorders();
      paint();
    },
    /**
     * Fits panel i's neckline (0 front, 3 back) to its DST design's opening.
     * Returns false when the design is not a neckline shape.
     */
    fitNeckToDesign(i) {
      const p = panels[i];
      const strip = p.strip;
      if (!strip?.opening || p.mode !== 'edge' || (i !== 0 && i !== 3)) return false;
      const side = i === 0 ? 'front' : 'back';
      // The neckline follows the design's own neck edge exactly.
      if (strip.profile) {
        const previous = { profile: neckProfiles[side], h: size[side + 'Height'], w: size[side + 'Width'] };
        neckProfiles[side] = strip.profile;
        size[side + 'Height'] = 100;
        size[side + 'Width'] = 100;
        if (!rebuildNeck()) {
          neckProfiles[side] = previous.profile;
          size[side + 'Height'] = previous.h;
          size[side + 'Width'] = previous.w;
          rebuildNeck();
          return false;
        }
        opts.onSize?.({ ...size });
        return true;
      }
      // A full U on the front: its width is the whole opening.
      const opening = i === 0 && strip.shape === 'u' ? { width: strip.opening.width / 2, depth: strip.opening.depth } : strip.opening;
      const ok = fitNeck(side, opening);
      opts.onSize?.({ ...size });
      return ok;
    },
    /** Necklines taken from designs (mm profiles), for saving. */
    getNeckProfiles: () => ({ ...neckProfiles }),
    /** Sets (or clears, with null) a side's design neckline and re-cuts the blouse. */
    setNeckProfile(side, profile) {
      neckProfiles[side] = profile ?? null;
      return rebuildNeck();
    },
    /** Real measurements of the blouse as shown, in cm: neck depths, front neck width, sleeve round. */
    measurements() {
      const front = measureNeck(currentPaths, 'front');
      const back = measureNeck(currentPaths, 'back');
      const cuff = currentPaths.find((p) => p.reduce((a, v) => a + v[0], 0) / p.length < -0.5);
      let round = 0;
      if (cuff) for (let i = 0; i < cuff.length; i++) round += Math.hypot(...cuff[i].map((v, k) => v - cuff[(i + 1) % cuff.length][k]));
      const cm = (u) => Math.round(u * MM_PER_UNIT) / 10;
      return {
        bust: widthToBust(size.width),
        frontNeckDepth: front ? cm(front.depth) : 0,
        frontNeckWidth: front ? cm(front.width * 2 * (size.width / 100)) : 0,
        backNeckDepth: back ? cm(back.depth) : 0,
        sleeveRound: cm(round * (size.sleeveWidth / 100) * Math.sqrt(size.width / 100)),
      };
    },
    /** What the design in panel i was analysed as: { shape, lengthMM, depthMM, opening } or null. */
    designInfo(i) {
      const s = panels[i].strip;
      return s ? { shape: s.shape, lengthMM: s.lengthMM, depthMM: s.depthMM, opening: s.opening } : null;
    },
    setSampleBorder(on) {
      panels.forEach((p, i) => (p.border = Array.isArray(on) ? on[i] : on));
      invalidate();
      updateBorders();
    },
    view(name) {
      setView(typeof name === 'number' ? name : VIEWS[name] ?? 0);
    },
    setAutoRotate: (on) => {
      stopEditing();
      setAuto(on);
    },
    isAutoRotating: () => auto,
    zoomBy: (d) => zoom(distance + d),
    editNeck: (side) => (side ? startEditing(side) : stopEditing()),
    /** PNG data URL of the current view. */
    capture() {
      studioLook.render();
      return canvas.toDataURL('image/png');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(neckTimer);
      renderer.setAnimationLoop(null);
      ro.disconnect();
      scene.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
      textures.forEach((t) => [t.t, t.ht, t.mt].forEach((x) => x.dispose()));
      panels.forEach(disposeMaps);
      borderTexture.dispose();
      shadowTexture.dispose();
      weave.dispose();
      skin.normalMap?.dispose();
      wood.map?.dispose();
      studioLook.dispose();
      renderer.dispose();
      canvas.remove();
      overlay.remove();
    },
  };
}
