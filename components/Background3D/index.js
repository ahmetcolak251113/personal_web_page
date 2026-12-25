/**
 * Background3D — Fixed full-screen Obsidian Fluid & 4-Chamber Observatory (Three.js).
 *
 * Pure velvet-obsidian backdrop with interactive GPU curl-advection mercury fluid,
 * smoothed scroll-momentum currents, and 4 seamlessly cross-choreographed sculptures:
 *   0  home         -> Liquid-titanium & champagne-silver Trefoil / Figure-Eight Knots
 *   1  research     -> Sculptural Pearl-Ceramic Protein Fold Manifold
 *   2  publications -> Graph Neural Network (GNN) & BFS Message Passing
 *   3  projects     -> Deep Multi-Layer Artificial Neural Network (ANN) & Residuals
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
import { createFluidSystem } from './fluid.js';
import { createKnot, trefoil, figureEight } from './knots.js';
import { createProtein } from './protein.js';
import { createGNN } from './gnn.js';
import { createANN } from './ann.js';
import { createDust } from './dust.js';
import { createBridges } from './bridges.js';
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
  const light = { value: isLightTheme() ? 1.0 : 0.0 };
  const darkFog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  const fogDensity = { value: isLightTheme() ? 0.0 : FOG_DENSITY };
  scene.fog = isLightTheme() ? null : darkFog;

  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 160);
  const px = { value: 1 };

  const fluid = createFluidSystem({ res: tier.fluidRes, light });
  scene.add(fluid.displayMesh);

  const atmosphere = createAtmosphere({ fogDensity, light });
  const knotA = createKnot({
    fn: trefoil,
    scale: 1.08,
    segments: tier.knotSegments,
    radial: tier.knotRadial,
    hue: 0.0,
    opacity: 1,
    beads: tier.beads,
    px,
    fogDensity,
    light,
  });
  const knotB = createKnot({
    fn: figureEight,
    scale: 0.72,
    segments: Math.floor(tier.knotSegments * 0.8),
    radial: Math.max(5, tier.knotRadial - 1),
    hue: 0.36,
    opacity: 0.54,
    beads: Math.floor(tier.beads * 0.6),
    px,
    fogDensity,
    light,
  });
  const protein = createProtein({ samples: tier.proteinSamples, opacity: 1, px, fogDensity, light });
  const gnn = createGNN({ nodes: tier.gnnNodes, particles: tier.gnnParticles, opacity: 1, px, fogDensity, light });
  const ann = createANN({ layers: tier.annLayers, particles: tier.annParticles, opacity: 1, px, fogDensity, light });
  const bridges = createBridges({ px, fogDensity, light });
  bridges.setOpacity(0.56);

  const dust = createDust({
    count: tier.dust,
    yMin: -STATION_SPACING * 3 - 18,
    yMax: 16,
    px,
    fogDensity,
    light,
    opacity: 0.28,
  });

  const stations = [
    {
      y: 0,
      objs: [
        { inst: knotA, baseOpacity: 1 },
        { inst: knotB, baseOpacity: 0.54 },
      ],
    },
    {
      y: -STATION_SPACING,
      objs: [{ inst: protein, baseOpacity: 1 }],
    },
    {
      y: -STATION_SPACING * 2,
      objs: [{ inst: gnn, baseOpacity: 1 }],
    },
    {
      y: -STATION_SPACING * 3,
      objs: [{ inst: ann, baseOpacity: 1 }],
    },
  ];
  const sceneModules = [atmosphere, knotA, knotB, protein, gnn, ann, bridges];
  sceneModules.forEach((o) => scene.add(o.group));
  scene.add(dust.points);

  const chamberAnchors = {
    chambers: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
  };
  let currentHalfW = 10;

  function syncBridgesLayout() {
    chamberAnchors.chambers[0].lerpVectors(knotA.group.position, knotB.group.position, 0.26);
    chamberAnchors.chambers[1].copy(protein.group.position);
    chamberAnchors.chambers[2].copy(gnn.group.position);
    chamberAnchors.chambers[3].copy(ann.group.position);
    bridges.setLayout(chamberAnchors, {
      minX: isPortrait ? currentHalfW * 0.86 : 0.65,
      isPortrait,
    });
  }

  let reduced = reducedMotion;
  let width = 0;
  let height = 0;
  let camZ = CAMERA_Z;
  let isPortrait = false;
  const basePos = new Map();
  const baseScale = new Map();
  let anchors = [];
  const pointer = { x: 0, y: 0, sx: 0, sy: 0, nx: 0.5, ny: 0.5, vx: 0, vy: 0, active: false, last: 0 };
  let stationNow = 0;
  let stationVel = 0;
  let stationTarget = 0;
  let prevScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
  let scrollVelSmooth = 0;
  let time = 0;
  let raf = 0;
  let running = false;
  let destroyed = false;

  let cameraPath = null;
  let lookPath = null;
  const camBase = new THREE.Vector3();
  const lookBase = new THREE.Vector3();
  const camTan = new THREE.Vector3();

  function rebuildCameraSplines() {
    const S = STATION_SPACING;
    if (isPortrait) {
      cameraPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.14, 0.2, camZ),
          new THREE.Vector3(-0.20, -0.5 * S, camZ),
          new THREE.Vector3(0.20, -1.0 * S + 0.25, camZ),
          new THREE.Vector3(0.10, -1.5 * S, camZ),
          new THREE.Vector3(-0.18, -2.0 * S - 0.1, camZ),
          new THREE.Vector3(0.14, -2.5 * S, camZ),
          new THREE.Vector3(-0.12, -3.0 * S - 0.15, camZ),
        ],
        false,
        'centripetal'
      );
      lookPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0, 0, -3.4),
          new THREE.Vector3(0, -0.5 * S, -3.4),
          new THREE.Vector3(0, -1.0 * S + 0.1, -3.4),
          new THREE.Vector3(0, -1.5 * S, -3.4),
          new THREE.Vector3(0, -2.0 * S - 0.1, -3.4),
          new THREE.Vector3(0, -2.5 * S, -3.4),
          new THREE.Vector3(0, -3.0 * S - 0.15, -3.4),
        ],
        false,
        'centripetal'
      );
    } else {
      cameraPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.48, 0.20, camZ),
          new THREE.Vector3(-0.68, -0.5 * S + 0.1, camZ),
          new THREE.Vector3(0.86, -1.0 * S + 0.30, camZ),
          new THREE.Vector3(0.28, -1.5 * S, camZ),
          new THREE.Vector3(-0.68, -2.0 * S - 0.15, camZ),
          new THREE.Vector3(0.48, -2.5 * S, camZ),
          new THREE.Vector3(-0.42, -3.0 * S - 0.2, camZ),
        ],
        false,
        'centripetal'
      );
      lookPath = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.14, 0.0, -3.0),
          new THREE.Vector3(-0.22, -0.5 * S, -3.0),
          new THREE.Vector3(-0.08, -1.0 * S + 0.05, -3.0),
          new THREE.Vector3(-0.04, -1.5 * S, -3.0),
          new THREE.Vector3(-0.14, -2.0 * S - 0.15, -3.0),
          new THREE.Vector3(-0.08, -2.5 * S, -3.0),
          new THREE.Vector3(-0.10, -3.0 * S - 0.2, -3.0),
        ],
        false,
        'centripetal'
      );
    }
  }

  function layout() {
    const aspect = width / Math.max(1, height);
    isPortrait = aspect < 0.85;
    camZ = isPortrait ? CAMERA_Z_PORTRAIT : CAMERA_Z;
    const dist = reduced ? 42 : camZ;
    const halfH = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * dist;
    const halfW = halfH * aspect;
    currentHalfW = halfW;
    const fit = clamp(halfW / 9.5, 0.55, 1.12);

    const ys = reduced ? [-7, -14, -21, -28] : stations.map((s) => s.y);
    atmosphere.setLayout({ halfW, ys, isPortrait });
    const set = (o, x, y, z, s) => {
      o.group.position.set(x, y, z);
      o.group.scale.setScalar(s);
      basePos.set(o.group, new THREE.Vector3(x, y, z));
      baseScale.set(o.group, s);
    };

    if (isPortrait) {
      const kScale = 0.50 * Math.min(fit, 1.0);
      const pScale = 0.50 * Math.min(fit, 1.0);
      const gScale = 0.58 * Math.min(fit, 1.0);
      const aScale = 0.48 * Math.min(fit, 1.0);
      set(knotA, halfW * 0.96, ys[0] + 2.8, -3.6, kScale);
      set(knotB, halfW * 0.92, ys[0] - 4.0, -4.4, 0.46 * Math.min(fit, 1.0));
      set(protein, halfW * 0.95, ys[1] - 0.85, -3.4, pScale);
      set(gnn, halfW * 0.82, ys[2] - 0.2, -3.4, gScale);
      set(ann, halfW * 0.78, ys[3] - 0.3, -3.6, aScale);
    } else {
      const narrowDesktop = aspect < 1.45;
      const knotAX = halfW * (narrowDesktop ? 0.66 : 0.60);
      const knotAScale = clamp(aspect * (narrowDesktop ? 0.68 : 0.76), 0.82, 1.16) * Math.min(fit, 1.05);
      set(knotA, knotAX, ys[0] + 0.7, -2.5, knotAScale);
      set(knotB, halfW * 0.50, ys[0] - 4.2, -3.8, 0.74 * Math.min(fit, 1.02));
      set(protein, halfW * 0.58, ys[1] + 0.85, -3.0, 0.98 * Math.min(fit, 1.04));
      set(gnn, halfW * 0.54, ys[2] - 0.20, -3.2, 1.02 * Math.min(fit, 1.06));
      set(ann, halfW * 0.54, ys[3] - 0.15, -3.2, 0.92 * Math.min(fit, 1.05));
    }

    rebuildCameraSplines();
    syncBridgesLayout();
    if (reduced) {
      camera.fov = BASE_FOV;
      camera.updateProjectionMatrix();
      camera.up.set(0, 1, 0);
      camera.position.set(0, -17.5, dist);
      camera.lookAt(0, -17.5, 0);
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
        const offset = Math.min(window.innerHeight * 0.14, rect.height * 0.18);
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
    fluid.resize(w, h);
    layout();
    computeAnchors();
    if (reduced) renderStatic();
  }

  function bob(o, phase, amp) {
    const b = basePos.get(o.group);
    if (b) o.group.position.y = b.y + Math.sin(time * 0.2 + phase) * amp;
  }

  function step(dt) {
    time += dt;

    // 1. Critically damped spring tracking of page station (`omega = 5.6` -> zero overshoot, buttery ease)
    const curY = window.scrollY;
    const rawScrollVel = (curY - prevScrollY) / Math.max(0.01, dt * 1200);
    prevScrollY = curY;
    scrollVelSmooth += (clamp(rawScrollVel, -0.45, 0.45) - scrollVelSmooth) * clamp(dt * 8, 0.08, 0.5);

    stationTarget = stationAt(curY);
    const omega = 5.6;
    const f = 1 + 2 * dt * omega;
    const oo = omega * omega;
    const hoo = dt * oo;
    const hhoo = dt * hoo;
    const detInv = 1 / (f + hhoo);
    const nextX = (f * stationNow + dt * stationVel + hhoo * stationTarget) * detInv;
    const nextV = (stationVel + hoo * (stationTarget - stationNow)) * detInv;
    stationNow = nextX;
    stationVel = nextV;

    // 2. Smooth spring-damped pointer coordinates & angular velocity impulse
    const idle = !pointer.active && time - pointer.last > 2.2;
    const tx = idle ? Math.sin(time * 0.11) * 0.28 : pointer.x;
    const ty = idle ? Math.cos(time * 0.09) * 0.20 : pointer.y;
    const prevSx = pointer.sx;
    const prevSy = pointer.sy;
    const pAlpha = clamp(1 - Math.exp(-5.8 * dt), 0.05, 0.45);
    pointer.sx += (tx - pointer.sx) * pAlpha;
    pointer.sy += (ty - pointer.sy) * pAlpha;
    pointer.vx += ((pointer.sx - prevSx) / Math.max(0.008, dt) - pointer.vx) * clamp(dt * 6, 0.08, 0.45);
    pointer.vy += ((pointer.sy - prevSy) / Math.max(0.008, dt) - pointer.vy) * clamp(dt * 6, 0.08, 0.45);

    const u = clamp(stationNow / 3, 0, 1);
    fluid.setPointer(pointer.nx, pointer.ny, pointer.active, dt);
    fluid.step(renderer, time, dt, u, scrollVelSmooth);

    cameraPath.getPoint(u, camBase);
    lookPath.getPoint(u, lookBase);
    cameraPath.getTangent(u, camTan);

    const pScaleX = isPortrait ? 0.22 : 1.15;
    const pScaleY = isPortrait ? 0.35 : 0.85;
    const bank = isPortrait ? 0 : clamp(-camTan.x * 0.048 - pointer.sx * 0.012, -0.036, 0.036);

    camera.up.set(Math.sin(bank), Math.cos(bank), 0);
    camera.position.set(camBase.x + pointer.sx * pScaleX, camBase.y + pointer.sy * pScaleY, camZ);
    camera.lookAt(lookBase.x + pointer.sx * (isPortrait ? 0.08 : 0.36), lookBase.y, lookBase.z);

    // 3. Smooth overlapping cross-fade & subtle emergence scale (zero camera zoom)
    const camY = -stationNow * STATION_SPACING;
    const fadeStart = STATION_SPACING * 0.65;
    const fadeEnd = STATION_SPACING * 1.02;
    stations.forEach((s) => {
      const dist = Math.abs(camY - s.y);
      const fade = 1 - smoothstep(fadeStart, fadeEnd, dist);
      const vis = fade > 0.005;
      s.objs.forEach(({ inst, baseOpacity }) => {
        inst.group.visible = vis;
        if (vis) {
          inst.setOpacity(baseOpacity * fade);
          const bs = baseScale.get(inst.group);
          if (bs) inst.group.scale.setScalar(bs * (0.92 + 0.08 * fade));
        }
      });
    });

    protein.setMorph(smoothstep(0.32, 0.94, stationNow));
    gnn.setReveal(smoothstep(1.12, 1.88, stationNow));
    ann.setReveal(smoothstep(1.88, 2.52, stationNow));

    const tiltX = pointer.sy * 0.22 - clamp(pointer.vy * 0.04, -0.14, 0.14);
    const tiltY = pointer.sx * 0.28 + clamp(pointer.vx * 0.04, -0.14, 0.14);

    if (knotA.group.visible) {
      knotA.update(time);
      knotB.update(time);
      knotA.group.rotation.set(
        0.68 + Math.sin(time * 0.09) * 0.10 + tiltX,
        0.55 + Math.cos(time * 0.075) * 0.22 + tiltY,
        -0.22 + Math.sin(time * 0.06) * 0.05
      );
      knotB.group.rotation.set(
        0.52 + Math.cos(time * 0.085) * 0.12 - tiltX * 0.85,
        0.42 + Math.sin(time * 0.07) * 0.24 - tiltY * 0.85,
        0.25
      );
      bob(knotA, 0.0, 0.16);
      bob(knotB, 1.7, 0.12);
    }
    if (protein.group.visible) {
      protein.update(time);
      protein.group.rotation.set(
        0.18 + Math.sin(time * 0.085) * 0.08 + tiltX * 0.45,
        0.35 + Math.sin(time * 0.065) * 0.30 + tiltY * 0.65,
        Math.sin(time * 0.07) * 0.04
      );
      bob(protein, 3.1, 0.15);
    }
    if (gnn.group.visible) {
      gnn.update(time, dt);
      gnn.group.rotation.set(tiltX * 0.48, Math.sin(time * 0.06) * 0.22 + tiltY * 0.52, 0);
      bob(gnn, 4.2, 0.14);
      gnn.updatePointer(camera, { x: pointer.sx, y: pointer.sy }, pointer.active);
    }
    if (ann.group.visible) {
      ann.update(time, dt);
      ann.group.rotation.set(
        0.14 + Math.sin(time * 0.065) * 0.06 + tiltX * 0.42,
        -0.28 + Math.cos(time * 0.055) * 0.18 + tiltY * 0.50,
        Math.sin(time * 0.05) * 0.04
      );
      bob(ann, 5.4, 0.14);
      ann.updatePointer(camera, { x: pointer.sx, y: pointer.sy }, pointer.active);
    }
    atmosphere.update(time);
    bridges.update(time);
    dust.update(time);
  }

  function renderStatic() {
    time = 7;
    fluid.setPointer(0.5, 0.5, false, 0.016);
    fluid.step(renderer, time, 0.016, 0.25, 0);
    protein.setMorph(1);
    gnn.setReveal(1);
    ann.setReveal(1);
    stations.forEach((s) =>
      s.objs.forEach(({ inst, baseOpacity }) => {
        inst.group.visible = true;
        inst.setOpacity(baseOpacity);
        const bs = baseScale.get(inst.group);
        if (bs) inst.group.scale.setScalar(bs);
      })
    );
    knotA.update(time);
    knotB.update(time);
    protein.update(time);
    gnn.update(time, 1);
    ann.update(time, 1);
    dust.update(time);
    knotA.group.rotation.set(0.68, 0.55, -0.22);
    knotB.group.rotation.set(0.52, 0.42, 0.25);
    protein.group.rotation.set(0.18, 0.35, 0);
    gnn.group.rotation.set(0.08, 0.22, 0);
    ann.group.rotation.set(0.14, -0.28, 0);
    atmosphere.update(time);
    bridges.update(time);
    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.position.set(0, -17.5, 42);
    camera.lookAt(0, -17.5, 0);
    renderer.render(scene, camera);
  }

  const perf = { frames: 0, acc: 0, drops: 0 };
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
    ann.setParticleFraction(Math.min(1, t.annParticles / tier.annParticles));
    resize(true);
    console.info(`[Background3D] quality -> ${t.name}`);
  }

  let last = 0;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    const dt = Number.isFinite(raw) && raw > 0 ? Math.min(0.08, raw) : 0.016;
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

  function onPointerMove(e) {
    const nx = e.clientX / Math.max(1, window.innerWidth);
    const ny = 1 - e.clientY / Math.max(1, window.innerHeight);
    pointer.nx = clamp(nx, 0, 1);
    pointer.ny = clamp(ny, 0, 1);
    pointer.x = pointer.nx * 2 - 1;
    pointer.y = pointer.ny * 2 - 1;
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
    const isLight = isLightTheme();
    light.value = isLight ? 1.0 : 0.0;
    scene.fog = isLight ? null : darkFog;
    fogDensity.value = isLight ? 0.0 : FOG_DENSITY;
    [...sceneModules, dust].forEach((o) => o.setLightMode && o.setLightMode(isLight));
    if (reduced) renderStatic();
  }
  const themeObserver = typeof MutationObserver !== 'undefined' ? new MutationObserver(syncTheme) : null;
  themeObserver &&
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

  resize(true);
  stationNow = stationAt(window.scrollY);
  if (reduced) renderStatic();
  else start();
  requestAnimationFrame(() => canvas.classList.add('is-ready'));

  return {
    setReducedMotion(v) {
      if (reduced === v) return;
      reduced = v;
      stop();
      resize(true);
      if (reduced) renderStatic();
      else {
        stationNow = stationAt(window.scrollY);
        stationVel = 0;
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
      fluid.dispose();
      [...sceneModules, dust].forEach((o) => o.dispose());
      renderer.dispose();
      canvas.remove();
    },
  };
}
