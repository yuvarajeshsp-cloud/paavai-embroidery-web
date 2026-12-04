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
  // Seamless grey paper, lit a little brighter behind the form (as in the reference photos).
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 220, 20, 256, 256, 380);
  g.addColorStop(0, '#a9abb0');
  g.addColorStop(0.55, '#9c9ea3');
  g.addColorStop(1, '#85878c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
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
export function studioSetup(renderer, scene, camera, { floorY, quality = 'high', floorShadow = 0.22 }) {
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
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 3.6;
  key.shadow.camera.bottom = -3.6;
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

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: floorShadow }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  floor.receiveShadow = true;
  // No shadow wanted: hide the floor (ambient occlusion would still shade it).
  floor.visible = floorShadow > 0;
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
          float torso = step(p.y, 1.2);
          float s = 0.0;
          // centre front / back
          s = max(s, seamLine(p.x, 0.006));
          // princess lines: straight down the hips, curving in over the bust to the shoulder
          float px = 0.46 - 0.14 * smoothstep(-0.9, 0.3, p.y) - 0.04 * smoothstep(0.3, 0.85, p.y);
          s = max(s, seamLine(abs(p.x) - px, 0.006) * step(0.0, p.z) * step(p.y, 0.86));
          s = max(s, seamLine(abs(p.x) - (px - 0.05), 0.006) * step(p.z, 0.0) * step(p.y, 0.86));
          // side seams
          s = max(s, seamLine(p.z + 0.01, 0.006) * step(0.35, abs(p.x)));
          s *= torso;
          // linen waist tape with stitched edges, and a piped bottom edge
          float tape = 1.0 - smoothstep(0.022, 0.028, abs(p.y + 0.82));
          float tapeEdge = seamLine(abs(p.y + 0.82) - 0.024, 0.004);
          float hem = seamLine(p.y + 2.215, 0.006);
          diffuseColor.rgb *= 1.0 - 0.38 * max(s, max(tapeEdge, hem));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.87, 0.82), tape);
        }`,
      );
  };
  return m;
}

/**
 * Tailoring on the silk, as on the reference blouse: the front opening strip
 * (placket) and curved princess seams at the front and back, plus side,
 * shoulder and armhole seams. Each seam is a slight groove between two
 * pressed seam allowances, with a darker stitch line; the placket is a
 * raised strip with folded edges. Worked out per pixel from the blouse's
 * rest shape (the `rest` attribute set by features.resizeMeshes), so it stays
 * in place when the size changes.
 */
export function tailoredSilk(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rest;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRest;
        // Seam across signed distance d (rest units): groove with puffed allowances either side.
        float seamH(float d) { return 0.003 * exp(-pow((abs(d) - 0.02) / 0.016, 2.0)) - 0.002 * exp(-pow(d / 0.012, 2.0)); }
        float seamInk(float d, float px) { return 1.0 - smoothstep(0.5 * px + 0.001, 1.5 * px + 0.003, abs(d)); }
        // Princess seams: |x| of the seam at height y (front from the reference photo, back a little straighter).
        float princessFront(float y) { return 0.434 + 0.093 * smoothstep(-0.75, -0.075, y) + 0.24 * pow(smoothstep(-0.075, 0.32, y), 1.4); }
        float princessBack(float y) { return 0.42 + 0.08 * smoothstep(-0.75, -0.05, y) + 0.22 * pow(smoothstep(-0.05, 0.36, y), 1.4); }
        void tailoring(vec3 p, float px, out float h, out float ink) {
          h = 0.0;
          ink = 0.0;
          float ax = abs(p.x);
          float body = 1.0 - smoothstep(0.735, 0.75, ax);
          // princess seams
          float front = smoothstep(-0.02, 0.06, p.z);
          float back = smoothstep(0.02, -0.06, p.z);
          float limitF = 1.0 - smoothstep(0.30, 0.34, p.y);
          float limitB = 1.0 - smoothstep(0.34, 0.38, p.y);
          float dF = ax - princessFront(p.y);
          float dB = ax - princessBack(p.y);
          h += seamH(dF) * front * limitF * body + seamH(dB) * back * limitB * body;
          ink = max(ink, seamInk(dF, px) * front * limitF * body);
          ink = max(ink, seamInk(dB, px) * back * limitB * body);
          // side seams below the arm, shoulder seams on top
          float side = step(0.38, ax) * body;
          float dS = p.z + 0.02;
          h += seamH(dS) * side;
          ink = max(ink, seamInk(dS, px) * side);
          // armhole seam where the sleeve is set in (allowance pressed onto the sleeve)
          float dA = ax - 0.75;
          float arm = smoothstep(-0.2, 0.0, p.y);
          h += (0.004 * exp(-pow((dA - 0.012) / 0.012, 2.0)) - 0.004 * exp(-pow(dA / 0.005, 2.0))) * arm;
          ink = max(ink, seamInk(dA, px) * arm);
          // placket: a raised strip down the centre front with folded edges and a topstitch line
          float pw = 0.046;
          float onFront = smoothstep(0.05, 0.12, p.z);
          float strip = 1.0 - smoothstep(pw - 0.003, pw + 0.001, ax);
          float stripSoft = 1.0 - smoothstep(pw - 0.012, pw + 0.004, ax);
          h += 0.006 * stripSoft * onFront;
          // folded edges either side of the strip, each throwing a fine shadow onto the blouse
          ink = max(ink, seamInk(ax - pw, px * 1.4) * onFront);
          ink = max(ink, (1.0 - smoothstep(0.0, 0.007 + px, ax - pw)) * step(pw, ax) * onFront * 0.55);
          float dash = step(0.35, fract(p.y / 0.011));
          ink = max(ink, seamInk(ax - (pw - 0.009), px * 0.7) * onFront * dash * 0.45);
          ink = max(ink, seamInk(p.x, px * 0.7) * onFront * 0.5);
        }
        vec3 tailorNormal(vec3 surfPos, vec3 n, float h, float faceDirection) {
          vec3 dpx = dFdx(surfPos);
          vec3 dpy = dFdy(surfPos);
          vec3 sx = normalize(dpx);
          vec3 sy = normalize(dpy);
          vec2 slope = vec2(dFdx(h) / max(length(dpx), 1e-6), dFdy(h) / max(length(dpy), 1e-6));
          vec3 r1 = cross(sy, n);
          vec3 r2 = cross(n, sx);
          float det = dot(sx, r1) * faceDirection;
          return normalize(abs(det) * n - sign(det) * (slope.x * r1 + slope.y * r2));
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float tailorH;
        float tailorInk;
        {
          vec3 dx = dFdx(vRest);
          vec3 dy = dFdy(vRest);
          float px = max(length(dx), length(dy));
          tailoring(vRest, px, tailorH, tailorInk);
          diffuseColor.rgb *= 1.0 - 0.3 * tailorInk;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = tailorNormal(-vViewPosition, normal, tailorH, faceDirection);`,
      );
  };
  material.customProgramCacheKey = () => 'tailored-silk';
  return material;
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
