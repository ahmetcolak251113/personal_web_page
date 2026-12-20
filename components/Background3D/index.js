/**
 * Background3D — fixed full-screen WebGL layer (Three.js).
 *
 *   const bg = initBackground3D({ container, reducedMotion });
 *   bg.setReducedMotion(true|false);
 *   bg.destroy();
 *
 * Curated "exhibition chambers" connected end-to-end along a 3D spline:
 *   0  hero         → trefoil + figure-eight knots + calibration chamber
 *   1  research     → 3D extruded macromolecular fold (wireframe -> Cryo-EM)
 *   2  publications → multi-hop GNN constellation lightmap + message passing
 * Sections declare their station with `data-station="<number>"`.
 */
import * as THREE from 'three';
import {
  TIERS,
  pickInitialTier,
  STATION_SPACING,
  BASE_FOV,
  CAMERA_Z,
  CAMERA_Z_PORTRAIT,
  FOG_COLOR,
  FOG_DENSITY,
} from './config.js';
import { createKnot, trefoil, figureEight } from './knots.js';
import { createProtein } from './protein.js';
import { createGNN } from './gnn.js';
import { createDust } from './dust.js';
import { createBridges, createChamberRings } from './bridges.js';
import { createAtmosphere } from './atmosphere.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function initBackground3D({ container, reducedMotion = false } = {}) {
  let tierIndex = pickInitialTier();
  const tier = TIERS[tierIndex];

  // ------------------------------------------------------------- renderer
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: tier.antialias,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    console.warn('[Background3D] WebGL unavailable', err);
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const isLightTheme = () => document.documentElement.getAttribute('data-theme') === 'light';
  const darkFog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  const fogDensity = { value: isLightTheme() ? 0.0 : FOG_DENSITY };
  scene.fog = isLightTheme() ? null : darkFog;

  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 140);
  const px = { value: 1 };
  const velocity = { value: 0 };

  // -------------------------------------------------------------- objects
  const atmosphere = createAtmosphere({ velocity, fogDensity });
  atmosphere.setLightMode(isLightTheme());

  const knotA = createKnot({
    fn: trefoil,
    scale: 1.05,
    segments: tier.knotSegments,
    radial: tier.knotRadial,
    hue: 0.0,
    opacity: 1,
    beads: tier.beads,
    px,
    velocity,
    fogDensity,
  });
  const knotB = createKnot({
    fn: figureEight,
    scale: 0.72,
    segments: Math.floor(tier.knotSegments * 0.8),
    radial: Math.max(5, tier.knotRadial - 1),
    hue: 0.42,
    opacity: 0.56,
    beads: Math.floor(tier.beads * 0.6),
    px,
    velocity,
    fogDensity,
  });
  const protein = createProtein({
    samples: tier.proteinSamples,
    opacity: 1,
    px,
    velocity,
    fogDensity,
  });
  const gnn = createGNN({
    nodes: tier.gnnNodes,
    particles: tier.gnnParticles,
    opacity: 1,
    px,
    velocity,
    fogDensity,
  });
  const bridges = createBridges({ px, velocity, fogDensity });
  const dust = createDust({
    count: tier.dust,
    yMin: -STATION_SPACING * 2 - 18,
    yMax: 16,
    px,
    velocity,
    fogDensity,
    opacity: 0.32,
  });

  // Whisper-thin architectural halo arcs around each exhibition chamber
  const rings0 = createChamberRings({ radius: 3.75, hue: 0.02, tiltX: 0.94, tiltZ: 0.22, velocity, fogDensity });
  const rings1 = createChamberRings({ radius: 4.25, hue: 0.46, tiltX: 0.80, tiltZ: -0.24, velocity, fogDensity });
  const rings2 = createChamberRings({ radius: 4.75, hue: 0.70, tiltX: 0.76, tiltZ: 0.20, velocity, fogDensity });

  const stations = [
    {
      y: 0,
      objs: [
        { inst: knotA, baseOpacity: 1 },
        { inst: knotB, baseOpacity: 0.56 },
        { inst: rings0, baseOpacity: 1 },
      ],
    },
    {
      y: -STATION_SPACING,
      objs: [
        { inst: protein, baseOpacity: 1 },
        { inst: rings1, baseOpacity: 1 },
      ],
    },
    {
      y: -STATION_SPACING * 2,
      objs: [
        { inst: gnn, baseOpacity: 1 },
        { inst: rings2, baseOpacity: 1 },
      ],
    },
  ];
  [atmosphere, knotA, knotB, protein, gnn, bridges, rings0, rings1, rings2].forEach((o) => scene.add(o.group));
  scene.add(dust.points);

  // Live chamber center anchors & portrait-safe bounds for sweeping light currents
  const chamberAnchors = {
    chambers: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
  };
  let currentHalfW = 10;

  function syncBridges(t) {
    chamberAnchors.chambers[0].lerpVectors(knotA.group.position, knotB.group.position, 0.26);
    chamberAnchors.chambers[1].copy(protein.group.position);
    chamberAnchors.chambers[2].copy(gnn.group.position);
    bridges.update(t, chamberAnchors, {
      minX: isPortrait ? currentHalfW * 0.80 : 0.45,
      isPortrait,
    });
  }

  // -------------------------------------------------------------- state
  let reduced = reducedMotion;
  let width = 0;
  let height = 0;
  let camZ = CAMERA_Z;
  let isPortrait = false;
  const base = new Map();
  let anchors = [];
  const pointer = { x: 0, y: 0, sx: 0, sy: 0, active: false, last: 0 };
  let stationNow = 0;
  let stationTarget = 0;
  let time = 0;
  let raf = 0;
  let running = false;
  let destroyed = false;

  // 3D Exhibition Chamber camera trajectories (rebuilt on layout)
  let cameraPath = null;
  let lookPath = null;
  const camBase = new THREE.Vector3();
  const lookBase = new THREE.Vector3();
  const camTan = new THREE.Vector3();

  function rebuildCameraSplines() {
    const S = STATION_SPACING;
    if (isPortrait) {
      // Fixed camZ across full scroll (no dolly zoom); tight lateral sweep clears centered #about portrait
      cameraPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.18, 0.20, camZ),
          new THREE.Vector3(-0.24, -0.50 * S, camZ),
          new THREE.Vector3(0.24, -1.00 * S + 0.30, camZ),
          new THREE.Vector3(0.10, -1.50 * S, camZ),
          new THREE.Vector3(-0.20, -2.00 * S - 0.2, camZ),
        ],
        false,
        'centripetal'
      );
      lookPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0, 0, -3.4),
          new THREE.Vector3(0, -0.50 * S, -3.4),
          new THREE.Vector3(0, -1.00 * S + 0.1, -3.4),
          new THREE.Vector3(0, -1.50 * S, -3.4),
          new THREE.Vector3(0, -2.00 * S - 0.2, -3.4),
        ],
        false,
        'centripetal'
      );
    } else {
      // Fixed camZ across full scroll (no dolly zoom); smooth Y travel + gentle lateral sway
      cameraPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.55, 0.25, camZ),
          new THREE.Vector3(-0.75, -0.50 * S + 0.10, camZ),
          new THREE.Vector3(0.95, -1.00 * S + 0.35, camZ),
          new THREE.Vector3(0.30, -1.50 * S, camZ),
          new THREE.Vector3(-0.75, -2.00 * S - 0.25, camZ),
        ],
        false,
        'centripetal'
      );
      lookPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.15, 0.0, -3.0),
          new THREE.Vector3(-0.25, -0.50 * S, -3.0),
          new THREE.Vector3(-0.10, -1.00 * S + 0.05, -3.0),
          new THREE.Vector3(-0.05, -1.50 * S, -3.0),
          new THREE.Vector3(-0.15, -2.00 * S - 0.25, -3.0),
        ],
        false,
        'centripetal'
      );
    }
  }

  // --------------------------------------------------------------- layout
  function layout() {
    const aspect = width / Math.max(1, height);
    isPortrait = aspect < 0.85;
    camZ = isPortrait ? CAMERA_Z_PORTRAIT : CAMERA_Z;
    const dist = reduced ? 36 : camZ;
    const halfH = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * dist;
    const halfW = halfH * aspect;
    currentHalfW = halfW;
    const fit = clamp(halfW / 9.5, 0.55, 1.12);

    const ys = reduced ? [-8, -16, -24] : stations.map((s) => s.y);
    atmosphere.setLayout({ halfW, ys, isPortrait });
    const set = (o, x, y, z, s) => {
      o.group.position.set(x, y, z);
      o.group.scale.setScalar(s);
      base.set(o.group, new THREE.Vector3(x, y, z));
    };

    if (isPortrait) {
      // Strictly push structures & rings to x >= halfW * 0.78 to keep centered #about portrait clean
      const kScale = 0.66 * Math.min(fit, 1.0);
      const pScale = 0.56 * Math.min(fit, 1.0);
      const gScale = 0.66 * Math.min(fit, 1.0);
      set(knotA, halfW * 0.90, ys[0] + 4.3, -3.5, kScale);
      set(knotB, halfW * 0.88, ys[0] - 4.0, -4.4, 0.56 * Math.min(fit, 1.0));
      set(rings0, halfW * 0.90, ys[0] + 4.3, -3.5, 0.50 * Math.min(fit, 1.0));

      set(protein, halfW * 0.95, ys[1] - 0.85, -3.4, pScale);
      set(rings1, halfW * 0.95, ys[1] - 0.85, -3.4, 0.46 * Math.min(fit, 1.0));

      set(gnn, halfW * 0.82, ys[2] - 0.2, -3.4, gScale);
      set(rings2, halfW * 0.82, ys[2] - 0.2, -3.4, 0.50 * Math.min(fit, 1.0));
    } else {
      // Align Knots -> Protein -> GNN cleanly in the right half (x > 0)
      const narrowDesktop = aspect < 1.45;
      const knotAX = halfW * (narrowDesktop ? 0.64 : 0.58);
      const knotAScale = clamp(aspect * (narrowDesktop ? 0.68 : 0.75), 0.80, 1.16) * Math.min(fit, 1.05);
      set(knotA, knotAX, ys[0] + 0.8, -2.5, knotAScale);
      set(knotB, halfW * 0.46, ys[0] - 4.2, -3.8, 0.75 * Math.min(fit, 1.02));
      set(rings0, knotAX, ys[0] + 0.8, -2.5, knotAScale * 0.94);

      const protX = halfW * 0.51;
      const protScale = 1.00 * Math.min(fit, 1.05);
      set(protein, protX, ys[1] + 1.15, -3.0, protScale);
      set(rings1, protX, ys[1] + 1.15, -3.0, protScale * 0.96);

      const gnnX = halfW * 0.49;
      const gnnScale = 1.04 * Math.min(fit, 1.08);
      set(gnn, gnnX, ys[2] - 0.35, -3.2, gnnScale);
      set(rings2, gnnX, ys[2] - 0.35, -3.2, gnnScale * 0.96);
    }

    stations.forEach((s, i) => {
      s.worldY = ys[i];
    });
    rebuildCameraSplines();
    if (reduced) {
      camera.fov = BASE_FOV;
      camera.updateProjectionMatrix();
      camera.up.set(0, 1, 0);
      camera.position.set(0, -16, dist);
      camera.lookAt(0, -16, 0);
    } else {
      camera.position.z = camZ;
    }
  }

  function computeAnchors() {
    anchors = [...document.querySelectorAll('[data-station]')]
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        const s = parseFloat(el.dataset.station) || 0;
        const offset = Math.min(window.innerHeight * 0.36, rect.height * 0.38);
        return { y: top + offset, s };
      })
      .sort((a, b) => a.y - b.y);
  }

  function stationAt(scrollY) {
    if (!anchors.length) return 0;
    const y = scrollY + window.innerHeight * 0.35;
    if (y <= anchors[0].y) return anchors[0].s;
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      if (y >= a.y && y < b.y) return lerp(a.s, b.s, (y - a.y) / Math.max(1, b.y - a.y));
    }
    return anchors[anchors.length - 1].s;
  }

  // --------------------------------------------------------------- resize
  function resize(force = false) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!force && w === width && Math.abs(h - height) < 140) return;
    width = w;
    height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, TIERS[tierIndex].dpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.fov = BASE_FOV;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    px.value = dpr * clamp(h / 900, 0.65, 1.45);
    layout();
    computeAnchors();
    if (reduced) renderStatic();
  }

  // ------------------------------------------------------------ main step
  function step(dt) {
    time += dt;

    const scrollY = window.scrollY;
    stationTarget = stationAt(scrollY);
    stationNow += (stationTarget - stationNow) * Math.min(1, dt * 4.5);
    velocity.value = 0;

    const idle = !pointer.active && time - pointer.last > 2;
    const tx = idle ? Math.sin(time * 0.10) * 0.30 : pointer.x;
    const ty = idle ? Math.cos(time * 0.08) * 0.22 : pointer.y;
    pointer.sx += (tx - pointer.sx) * Math.min(1, dt * 3);
    pointer.sy += (ty - pointer.sy) * Math.min(1, dt * 3);

    // Smooth Y-axis exhibition camera trajectory at strictly fixed camZ & BASE_FOV (zero scroll zoom)
    const u = clamp(stationNow / 2, 0, 1);
    cameraPath.getPoint(u, camBase);
    lookPath.getPoint(u, lookBase);
    cameraPath.getTangent(u, camTan);

    const pScaleX = isPortrait ? 0.22 : 1.05;
    const pScaleY = isPortrait ? 0.35 : 0.78;
    const bank = isPortrait ? 0 : clamp(-camTan.x * 0.055 - pointer.sx * 0.010, -0.036, 0.036);

    camera.up.set(Math.sin(bank), Math.cos(bank), 0);
    camera.position.set(camBase.x + pointer.sx * pScaleX, camBase.y + pointer.sy * pScaleY, camZ);
    camera.lookAt(lookBase.x + pointer.sx * (isPortrait ? 0.08 : 0.32), lookBase.y, lookBase.z);

    // Clean chamber isolation at stations while keeping adjacent transitions visible
    const camY = -stationNow * STATION_SPACING;
    const fadeStart = STATION_SPACING * 0.68;
    const fadeEnd = STATION_SPACING * 0.92;
    stations.forEach((s) => {
      const dist = Math.abs(camY - s.y);
      const fade = 1 - smoothstep(fadeStart, fadeEnd, dist);
      const vis = fade > 0.005;
      s.objs.forEach(({ inst, baseOpacity }) => {
        inst.group.visible = vis;
        if (vis) inst.setOpacity(baseOpacity * fade);
      });
    });

    // Wireframe-to-solid scanline morph on Protein + lightmap ignition on GNN
    protein.setMorph(smoothstep(0.32, 0.94, stationNow));
    gnn.setReveal(smoothstep(1.12, 1.86, stationNow));

    // Gentle showcase sway for calm, meditative museum presence
    const tiltX = pointer.sy * 0.16;
    const tiltY = pointer.sx * 0.22;
    if (knotA.group.visible) {
      knotA.update(time);
      knotB.update(time);
      rings0.update(time, dt);
      knotA.group.rotation.set(
        0.68 + Math.sin(time * 0.09) * 0.10 + tiltX,
        0.55 + Math.cos(time * 0.075) * 0.22 + tiltY,
        -0.22 + Math.sin(time * 0.06) * 0.05
      );
      knotB.group.rotation.set(
        0.52 + Math.cos(time * 0.085) * 0.12 - tiltX,
        0.42 + Math.sin(time * 0.07) * 0.24 - tiltY,
        0.25
      );
      bob(knotA, 0.0, 0.18);
      bob(rings0, 0.0, 0.18);
      bob(knotB, 1.7, 0.14);
    }
    if (protein.group.visible) {
      protein.update(time);
      rings1.update(time, dt);
      protein.group.rotation.set(
        0.18 + Math.sin(time * 0.085) * 0.08 + tiltX * 0.35,
        0.35 + Math.sin(time * 0.065) * 0.30 + tiltY * 0.60,
        Math.sin(time * 0.07) * 0.04
      );
      bob(protein, 3.1, 0.16);
      bob(rings1, 3.1, 0.16);
    }
    if (gnn.group.visible) {
      gnn.update(time, dt);
      rings2.update(time, dt);
      gnn.group.rotation.set(tiltX * 0.45, Math.sin(time * 0.06) * 0.22 + tiltY * 0.45, 0);
      bob(gnn, 4.2, 0.14);
      bob(rings2, 4.2, 0.14);
      gnn.updatePointer(camera, { x: pointer.sx, y: pointer.sy }, pointer.active);
    }
    atmosphere.update(time);
    syncBridges(time);
    dust.update(time);
  }

  function bob(o, phase, amp) {
    const b = base.get(o.group);
    if (b) o.group.position.y = b.y + Math.sin(time * 0.20 + phase) * amp;
  }

  // ------------------------------------------------------ static rendering
  function renderStatic() {
    time = 7;
    velocity.value = 0;
    protein.setMorph(1);
    gnn.setReveal(1);
    stations.forEach((s) =>
      s.objs.forEach(({ inst, baseOpacity }) => {
        inst.group.visible = true;
        inst.setOpacity(baseOpacity);
      })
    );
    knotA.update(time);
    knotB.update(time);
    protein.update(time);
    gnn.update(time, 1);
    rings0.update(time, 0);
    rings1.update(time, 0);
    rings2.update(time, 0);
    dust.update(time);
    knotA.group.rotation.set(0.68, 0.55, -0.22);
    knotB.group.rotation.set(0.52, 0.42, 0.25);
    protein.group.rotation.set(0.18, 0.35, 0);
    gnn.group.rotation.set(0.08, 0.22, 0);
    atmosphere.update(time);
    syncBridges(time);
    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.position.set(0, -16, 36);
    camera.lookAt(0, -16, 0);
    renderer.render(scene, camera);
  }

  // ---------------------------------------------- loop + adaptive quality
  const perf = { frames: 0, acc: 0, windowStart: 0, drops: 0 };
  function monitor(dt) {
    perf.frames++;
    if (perf.frames < 90) return;
    perf.acc += dt * 1000;
    const n = perf.frames - 90;
    if (n >= 120) {
      const avg = perf.acc / n;
      perf.frames = 60;
      perf.acc = 0;
      if (avg > 26 && tierIndex < TIERS.length - 1 && perf.drops < 2) downgrade();
    }
  }

  function downgrade() {
    perf.drops++;
    tierIndex++;
    const t = TIERS[tierIndex];
    dust.setFraction(Math.min(1, t.dust / tier.dust));
    gnn.setParticleFraction(Math.min(1, t.gnnParticles / tier.gnnParticles));
    resize(true);
    console.info(`[Background3D] quality → ${t.name}`);
  }

  let last = 0;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    const dt = Number.isFinite(raw) && raw > 0 ? Math.min(0.05, raw) : 0.016;
    last = now;
    step(dt);
    renderer.render(scene, camera);
    monitor(dt);
  }
  function start() {
    if (running || destroyed) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  // --------------------------------------------------------------- events
  function onPointerMove(e) {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    pointer.active = true;
    pointer.last = time;
  }
  function onPointerLeave() {
    pointer.active = false;
  }
  let touchTimer = 0;
  function onPointerUp(e) {
    if (e.pointerType === 'mouse') return;
    clearTimeout(touchTimer);
    touchTimer = setTimeout(() => (pointer.active = false), 900);
  }
  function onVisibility() {
    if (document.hidden) stop();
    else if (!reduced) start();
  }
  function onContextLost(e) {
    e.preventDefault();
    stop();
    document.documentElement.classList.add('no-webgl');
  }
  function onContextRestored() {
    document.documentElement.classList.remove('no-webgl');
    resize(true);
    if (!reduced) start();
  }
  let resizeTimer = 0;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => resize(), 120);
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('blur', onPointerLeave);
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => computeAnchors()) : null;
  ro && ro.observe(document.body);

  function syncTheme() {
    const light = isLightTheme();
    scene.fog = light ? null : darkFog;
    fogDensity.value = light ? 0.0 : FOG_DENSITY;
    atmosphere.setLightMode(light);
    if (reduced) renderStatic();
  }
  const themeObserver = typeof MutationObserver !== 'undefined' ? new MutationObserver(syncTheme) : null;
  themeObserver &&
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

  // ----------------------------------------------------------------- boot
  resize(true);
  stationNow = stationAt(window.scrollY);
  if (reduced) renderStatic();
  else start();
  requestAnimationFrame(() => canvas.classList.add('is-ready'));

  // ------------------------------------------------------------------ api
  return {
    setReducedMotion(v) {
      if (reduced === v) return;
      reduced = v;
      stop();
      resize(true);
      if (reduced) renderStatic();
      else {
        stationNow = stationAt(window.scrollY);
        if (!document.hidden) start();
      }
    },
    getTier: () => TIERS[tierIndex].name,
    destroy() {
      destroyed = true;
      stop();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onPointerLeave);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      ro && ro.disconnect();
      themeObserver && themeObserver.disconnect();
      [atmosphere, knotA, knotB, protein, gnn, bridges, rings0, rings1, rings2].forEach((o) => o.dispose());
      dust.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
