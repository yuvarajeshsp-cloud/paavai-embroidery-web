// Photographic look for the Blouse Studio: studio lighting with soft
// shadows and ambient occlusion, procedural fabric / linen / wood surfaces,
// and raised-thread relief for embroidery. Everything is generated in code
// (no texture downloads).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------- noise helpers

/** Small deterministic random, so textures look the same on every visit. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Turns a grey height canvas into a tangent-space normal map canvas. */
export function heightToNormal(height, strength = 2, wrap = true) {
  const w = height.width;
  const h = height.height;
  const src = height.getContext('2d').getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const at = (x, y) => {
    if (wrap) {
      x = (x + w) % w;
      y = (y + h) % h;
    } else {
      x = Math.max(0, Math.min(w - 1, x));
      y = Math.max(0, Math.min(h - 1, y));
    }
    return src[(y * w + x) * 4] / 255;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      // Canvas y runs down, texture v runs up.
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = src[i + 3];
    }
  ctx.putImageData(img, 0, 0);
  return out;
}

const tiled = (canvas, repeat, colorSpace = THREE.NoColorSpace) => {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = colorSpace;
  t.anisotropy = 8;
  return t;
};

/** Fine plain-weave silk: warp and weft ridges with slub irregularity. */
export function silkWeave() {
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d');
  const rand = rng(7);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, n, n);
  const threads = 64;
  const step = n / threads;
  for (let i = 0; i < threads; i++) {
    const slubA = 0.85 + rand() * 0.3;
    const slubB = 0.85 + rand() * 0.3;
    for (let j = 0; j < threads; j++) {
      const over = (i + j) % 2 === 0;
      // Warp (vertical) over, then weft (horizontal) over, alternating.
      const g = ctx.createLinearGradient(over ? i * step : 0, over ? 0 : j * step, over ? (i + 1) * step : 0, over ? 0 : (j + 1) * step);
      const peak = Math.round(150 + 60 * (over ? slubA : slubB));
      g.addColorStop(0, '#5a5a5a');
      g.addColorStop(0.5, `rgb(${peak},${peak},${peak})`);
      g.addColorStop(1, '#5a5a5a');
      ctx.fillStyle = g;
      ctx.fillRect(i * step, j * step, step, step);
    }
  }
  return tiled(heightToNormal(c, 1.6), 1);
}

/** Coarse linen for the dress form cover. */
export function linenWeave() {
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d');
  const rand = rng(11);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, n, n);
  const threads = 32;
  const step = n / threads;
  for (let i = 0; i < threads; i++)
    for (let j = 0; j < threads; j++) {
      const over = (i + j) % 2 === 0;
      const v = Math.round(110 + rand() * 120);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      if (over) ctx.fillRect(i * step + step * 0.12, j * step, step * 0.76, step);
      else ctx.fillRect(i * step, j * step + step * 0.12, step, step * 0.76);
    }
  // Slubs: a few thicker irregular threads.
  for (let k = 0; k < 14; k++) {
    const y = rand() * n;
    ctx.fillStyle = 'rgba(220,220,220,0.5)';
    ctx.fillRect(0, y, n, 1 + rand() * 2);
  }
  return tiled(heightToNormal(c, 2.2), 1);
}

/** Walnut wood: colour map with grain. */
export function walnutWood() {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rand = rng(3);
  ctx.fillStyle = '#4a2f1d';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const y = rand() * h;
    const amp = 2 + rand() * 6;
    const freq = 0.004 + rand() * 0.01;
    const phase = rand() * 6.28;
    ctx.strokeStyle = rand() < 0.5 ? `rgba(30,16,8,${0.15 + rand() * 0.3})` : `rgba(120,78,46,${0.1 + rand() * 0.25})`;
    ctx.lineWidth = 0.5 + rand() * 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const yy = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Soft studio backdrop (seamless paper sweep), used as the scene background. */
function backdrop() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#f3f0f6');
  g.addColorStop(0.62, '#ebe6ef');
  g.addColorStop(0.78, '#e2dce8');
  g.addColorStop(1, '#d8d1df');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- lighting & rendering

/**
 * Studio set: image-based lighting from a soft room, a shadow-casting key
 * light, a floor that only shows shadows, a backdrop, and ambient occlusion.
 * Returns { composer, setSize(w, h), render(), dispose() }.
 */
export function studioSetup(renderer, scene, camera, { floorY, quality = 'high' }) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const bg = backdrop();
  scene.background = bg;

  const key = new THREE.DirectionalLight(0xfff3e6, 2.4);
  key.position.set(-2.6, 5.5, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  key.shadow.camera.left = -2.2;
  key.shadow.camera.right = 2.2;
  key.shadow.camera.top = 2.4;
  key.shadow.camera.bottom = -2.4;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 14;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe8e4ff, 1.1);
  rim.position.set(3.5, 2.5, -4);
  scene.add(rim);
  const fill = new THREE.HemisphereLight(0xfffaf4, 0x9a8fa6, 0.45);
  scene.add(fill);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  floor.receiveShadow = true;
  scene.add(floor);

  // Multisampled target keeps edges smooth through post-processing.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null;
  if (quality === 'high') {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.blendIntensity = 0.85;
    gtao.updateGtaoMaterial({ radius: 0.12, distanceExponent: 1.6, thickness: 1.2, scale: 1, samples: 16 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    composer.addPass(gtao);
  }
  composer.addPass(new OutputPass());

  return {
    key,
    setSize(w, h, ratio) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
    },
    render() {
      composer.render();
    },
    dispose() {
      composer.dispose();
      target.dispose();
      gtao?.dispose();
      env.dispose();
      bg.dispose();
      pmrem.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
    },
  };
}

/** Marks meshes in `root` as casting and receiving shadows (decals only receive). */
export function enableShadows(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.material?.isShadowMaterial) return;
    const decal = o.renderOrder >= 2;
    o.castShadow = !decal;
    o.receiveShadow = true;
  });
}

// ---------------------------------------------------------------- dress form

/**
 * Linen dress-form cover with the seams of a real tailor's form: centre
 * front and back, princess lines, side seams, plus bust and waist tapes.
 * Seams are drawn in the shader from the model-space position.
 */
export function dressFormMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#c9b893',
    roughness: 0.95,
    sheen: 0.35,
    sheenColor: new THREE.Color('#fff6e6'),
    sheenRoughness: 0.8,
    normalMap: linenWeave(),
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
  m.normalMap.repeat.set(22, 22);
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFormPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFormPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFormPos;\nfloat seamLine(float d, float w) { return 1.0 - smoothstep(w * 0.35, w, abs(d)); }')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 p = vFormPos;
          float torso = step(abs(p.x), 0.66);
          float s = 0.0;
          // centre front / back
          s = max(s, seamLine(p.x, 0.006));
          // princess lines curve towards the bust
          float px = 0.19 + 0.05 * smoothstep(-0.2, 0.45, p.y) - 0.04 * smoothstep(0.45, 1.0, p.y);
          s = max(s, seamLine(abs(p.x) - px, 0.006) * step(0.0, p.z));
          s = max(s, seamLine(abs(p.x) - (px - 0.02), 0.006) * step(p.z, 0.0));
          // side seams
          s = max(s, seamLine(p.z + 0.01, 0.006) * step(0.35, abs(p.x)));
          s *= torso;
          // waist tape (black) and bust line
          float waist = seamLine(p.y + 0.62, 0.012) * torso;
          diffuseColor.rgb *= 1.0 - 0.38 * s;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.05, 0.05), waist * 0.9);
        }`,
      );
  };
  return m;
}

// ---------------------------------------------------------------- embroidery relief

/**
 * Draws stitch segments into three maps that make embroidery look stitched:
 * a height map (round threads), a direction map for anisotropic thread
 * shine, and a metalness mask for gold/silver (zari) colours.
 * `segments` are [x1, y1, x2, y2, colour] in canvas pixels; `width` is the
 * thread width in pixels.
 */
export function stitchMaps(w, h, segments, width) {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const height = make();
  const dir = make();
  const metal = make();
  const hc = height.getContext('2d');
  const dc = dir.getContext('2d');
  const mc = metal.getContext('2d');
  hc.fillStyle = '#000';
  hc.fillRect(0, 0, w, h);
  dc.fillStyle = 'rgb(128,128,0)';
  dc.fillRect(0, 0, w, h);
  mc.fillStyle = '#000';
  mc.fillRect(0, 0, w, h);
  hc.lineCap = dc.lineCap = mc.lineCap = 'round';
  for (const [x1, y1, x2, y2, colour] of segments) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    // Raised thread: wide soft base, bright narrow crest.
    hc.strokeStyle = 'rgba(255,255,255,0.35)';
    hc.lineWidth = width * 1.15;
    hc.beginPath();
    hc.moveTo(x1, y1);
    hc.lineTo(x2, y2);
    hc.stroke();
    hc.strokeStyle = 'rgba(255,255,255,0.9)';
    hc.lineWidth = Math.max(1, width * 0.45);
    hc.stroke();
    // Thread direction (texture space: canvas y is flipped).
    const r = Math.round((Math.cos(a) * 0.5 + 0.5) * 255);
    const g = Math.round((-Math.sin(a) * 0.5 + 0.5) * 255);
    dc.strokeStyle = `rgb(${r},${g},255)`;
    dc.lineWidth = width;
    dc.beginPath();
    dc.moveTo(x1, y1);
    dc.lineTo(x2, y2);
    dc.stroke();
    if (isMetallic(colour)) {
      mc.strokeStyle = '#fff';
      mc.lineWidth = width;
      mc.beginPath();
      mc.moveTo(x1, y1);
      mc.lineTo(x2, y2);
      mc.stroke();
    }
  }
  return { height, dir, metal };
}

/** Gold, silver and copper thread colours shine like zari. */
export function isMetallic(colour) {
  const c = new THREE.Color(colour);
  const hsl = {};
  c.getHSL(hsl);
  const gold = hsl.h > 0.08 && hsl.h < 0.17 && hsl.s > 0.35 && hsl.l > 0.35 && hsl.l < 0.75;
  const silver = hsl.s < 0.08 && hsl.l > 0.7 && hsl.l < 0.92;
  return gold || silver;
}

/**
 * Relief for a plain image (PNG): height from its alpha and brightness, so
 * motifs stand off the fabric a little.
 */
export function imageRelief(image, maxSize = 1024) {
  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(image.width * scale));
  c.height = Math.max(1, Math.round(image.height * scale));
  const ctx = c.getContext('2d');
  ctx.filter = 'blur(1px)';
  ctx.drawImage(image, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const lum = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 765;
    const v = (d.data[i + 3] / 255) * (0.75 + 0.25 * lum) * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

/** Material for embroidery laid on the blouse: thread colour, raised threads, satin shine, metallic zari. */
export function embroideryMaterial(colourTexture, maps) {
  const m = new THREE.MeshPhysicalMaterial({
    map: colourTexture,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide,
    roughness: 0.55,
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color('#ffffff').multiplyScalar(0.35),
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  if (maps?.normal) {
    m.normalMap = maps.normal;
    m.normalScale = new THREE.Vector2(1.1, 1.1);
  }
  if (maps?.direction) {
    m.anisotropy = 0.45;
    m.anisotropyMap = maps.direction;
  }
  if (maps?.metal) {
    m.metalnessMap = maps.metal;
    m.metalness = 0.85;
    m.roughness = 0.38;
  }
  return m;
}

/** CanvasTexture for a relief/direction/metal map (linear data, same size as its colour texture). */
export function dataTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Packs relief maps into one lossless PNG for storage: R,G = thread
 * direction, B = height (0–127) + 128 for zari. Saved next to a design's
 * picture so "View in 3D" shows the same raised threads.
 */
export function packRelief(maps) {
  const { height, dir, metal } = maps;
  const w = height.width;
  const h = height.height;
  const read = (c) => (c ? c.getContext('2d').getImageData(0, 0, w, h).data : null);
  const H = read(height);
  const D = read(dir);
  const M = read(metal);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < H.length; i += 4) {
    img.data[i] = D ? D[i] : 128;
    img.data[i + 1] = D ? D[i + 1] : 128;
    img.data[i + 2] = (H[i] >> 1) + (M && M[i] > 127 ? 128 : 0);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Reverses packRelief: { height, dir, metal } canvases from a stored relief image. */
export function unpackRelief(image) {
  const w = image.width;
  const h = image.height;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(image, 0, 0);
  const P = sctx.getImageData(0, 0, w, h).data;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    return { c, ctx, img: ctx.createImageData(w, h) };
  };
  const height = make();
  const dir = make();
  const metal = make();
  for (let i = 0; i < P.length; i += 4) {
    const b = P[i + 2];
    const hv = (b & 127) << 1;
    const thread = hv > 4;
    height.img.data[i] = height.img.data[i + 1] = height.img.data[i + 2] = hv;
    dir.img.data[i] = P[i];
    dir.img.data[i + 1] = P[i + 1];
    dir.img.data[i + 2] = thread ? 255 : 0;
    metal.img.data[i] = metal.img.data[i + 1] = metal.img.data[i + 2] = b & 128 ? 255 : 0;
    for (const m of [height, dir, metal]) m.img.data[i + 3] = 255;
  }
  for (const m of [height, dir, metal]) m.ctx.putImageData(m.img, 0, 0);
  return { height: height.c, dir: dir.c, metal: metal.c };
}
