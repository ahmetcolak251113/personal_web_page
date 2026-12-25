/**
 * GPU-animated inter-chamber silk light currents, gliding starlight motes, and
 * architectural chamber halo arcs across:
 *   Chamber 0 (Knots)  ~  Chamber 1 (Protein)  ~  Chamber 2 (GNN)  ~  Chamber 3 (ANN)
 *
 * Refactored for ZERO per-frame CPU Bezier math and ZERO dynamic GPU buffer uploads:
 *   • Static Bezier anchor positions + harmonic wave attributes are baked in `setLayout()`
 *   • Harmonic wave drift, soft portrait-safe X-clamp, and Bezier particle glide
 *     evaluate 100% inside the GPU vertex shaders (`FILAMENT_VERT`, `MOTE_VERT`)
 */
import * as THREE from 'three';
import { LUXURY_PALETTE_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';
import { CHAMBER_RING_OPACITY } from './config.js';

const TAU = Math.PI * 2;
const CURVE_COUNT = 30;
const SEGS = 64;
const VERTS_PER_CURVE = SEGS * 2;
const TOTAL_LINE_VERTS = CURVE_COUNT * VERTS_PER_CURVE;
const MOTE_COUNT = 72;

const FILAMENT_VERT = /* glsl */ `
attribute float aU;
attribute float aHue;
attribute float aWeight;
attribute float aPhase;
attribute float aFreq;
attribute float aSubIdx;
uniform float uTime;
uniform float uMinX;
uniform float uLatAmp;
uniform float uDepthAmp;
varying float vU;
varying float vHue;
varying float vWeight;
varying float vDepth;

float softMinX(float x, float minX) {
  float k = 0.85;
  float diff = x - minX;
  return minX + 0.5 * (diff + sqrt(diff * diff + k * k));
}

void main() {
  vU = aU;
  vHue = aHue;
  vWeight = aWeight;
  float midEnv = sin(aU * 3.14159265);
  float wavePhase = aU * 6.2831853 * aFreq - uTime * 0.08 + aPhase;
  vec3 p = position;
  p.x = softMinX(p.x + sin(wavePhase) * uLatAmp * midEnv, uMinX);
  p.y += cos(wavePhase * 0.72 + aSubIdx) * 0.26 * midEnv;
  p.z += cos(wavePhase + aSubIdx * 0.9) * uDepthAmp * midEnv;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FILAMENT_FRAG = /* glsl */ `
${LUXURY_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vU;
varying float vHue;
varying float vWeight;
varying float vDepth;
void main() {
  float endFade = smoothstep(0.0, 0.22, vU) * smoothstep(1.0, 0.78, vU);
  float crest = pow(0.5 + 0.5 * sin((vU * 1.65 - uTime * 0.095 + vHue * 2.0) * 6.28318), 6.0);
  vec3 baseCol = luxuryPalette(vHue + vU * 0.28, uLight);
  vec3 hi = mix(vec3(0.95, 0.98, 1.0), baseCol * 0.72, uLight);
  vec3 col = mix(baseCol, hi, 0.28 + crest * 0.42);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * endFade * vWeight * fog * (0.08 + crest * 0.15) * mix(1.0, 0.55, uLight);
  gl_FragColor = vec4(col * (0.92 + crest * 0.46), a);
}`;

const MOTE_VERT = /* glsl */ `
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aP2;
attribute vec3 aP3;
attribute float aHue;
attribute float aSize;
attribute float aSpeed;
attribute float aOff;
attribute float aPhase;
attribute float aFreq;
attribute float aSubIdx;
uniform float uPx;
uniform float uTime;
uniform float uMinX;
uniform float uLatAmp;
uniform float uDepthAmp;
varying float vU;
varying float vHue;
varying float vTwinkle;
varying float vDepth;

float softMinX(float x, float minX) {
  float k = 0.85;
  float diff = x - minX;
  return minX + 0.5 * (diff + sqrt(diff * diff + k * k));
}

void main() {
  float uRaw = fract(uTime * aSpeed + aOff);
  float u = uRaw * uRaw * (3.0 - 2.0 * uRaw);
  float m = 1.0 - u;
  vec3 p = (m * m * m) * aP0
         + (3.0 * m * m * u) * aP1
         + (3.0 * m * u * u) * aP2
         + (u * u * u) * aP3;

  float midEnv = sin(u * 3.14159265);
  float wavePhase = u * 6.2831853 * aFreq - uTime * 0.08 + aPhase;
  p.x = softMinX(p.x + sin(wavePhase) * uLatAmp * midEnv, uMinX);
  p.y += cos(wavePhase * 0.72 + aSubIdx) * 0.26 * midEnv;
  p.z += cos(wavePhase + aSubIdx * 0.9) * uDepthAmp * midEnv;

  vU = u;
  vHue = aHue;
  vTwinkle = 0.58 + 0.42 * sin(uTime * 0.46 + aPhase * 2.1);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aSize * 140.0 / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const MOTE_FRAG = /* glsl */ `
${LUXURY_PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vU;
varying float vHue;
varying float vTwinkle;
varying float vDepth;
void main() {
  float endFade = smoothstep(0.0, 0.22, vU) * smoothstep(1.0, 0.78, vU);
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float core = smoothstep(0.32, 0.06, d);
  vec3 tint = luxuryPalette(vHue + vU * 0.25, uLight);
  vec3 hi = mix(vec3(0.95, 0.98, 1.0), tint * 0.70, uLight);
  vec3 col = tint * halo * 0.90 + hi * core * 0.70;
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = (halo * 0.40 + core * 0.36) * endFade * vTwinkle * fog * uOpacity * mix(0.48, 0.40, uLight);
  gl_FragColor = vec4(col, a);
}`;

function softMinX(x, minX) {
  const k = 0.85;
  const diff = x - minX;
  return minX + 0.5 * (diff + Math.sqrt(diff * diff + k * k));
}

function cubicBezierInto(p0, p1, p2, p3, t, out) {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const b0 = uu * u;
  const b1 = 3 * uu * t;
  const b2 = 3 * u * tt;
  const b3 = tt * t;
  return out.set(
    b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
    b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z
  );
}

export function createBridges({ px, fogDensity = { value: 0.017 }, light = { value: 0 } }) {
  const group = new THREE.Group();
  const isLight = light.value > 0.5;
  const blend = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uLight: light,
    uFogDensity: fogDensity,
    uMinX: { value: 0.45 },
    uLatAmp: { value: 1.05 },
    uDepthAmp: { value: 1.25 },
  };

  const linePos = new Float32Array(TOTAL_LINE_VERTS * 3);
  const lineU = new Float32Array(TOTAL_LINE_VERTS);
  const lineHue = new Float32Array(TOTAL_LINE_VERTS);
  const lineWeight = new Float32Array(TOTAL_LINE_VERTS);
  const linePhase = new Float32Array(TOTAL_LINE_VERTS);
  const lineFreq = new Float32Array(TOTAL_LINE_VERTS);
  const lineSubIdx = new Float32Array(TOTAL_LINE_VERTS);

  const strands = Array.from({ length: CURVE_COUNT }, (_, c) => {
    const family = c < 9 ? 0 : c < 18 ? 1 : c < 26 ? 2 : 3;
    const localIdx = family === 0 ? c : family === 1 ? c - 9 : family === 2 ? c - 18 : c - 26;
    const braidGroup = localIdx % 3;
    const subIdx = Math.floor(localIdx / 3);
    const hue =
      family === 0
        ? 0.04 + braidGroup * 0.14 + subIdx * 0.04
        : family === 1
          ? 0.36 + braidGroup * 0.16 + subIdx * 0.05
          : family === 2
            ? 0.62 + braidGroup * 0.14 + subIdx * 0.04
            : 0.14 + localIdx * 0.21;
    const weight =
      family === 3
        ? 0.56 + (localIdx % 2) * 0.18
        : subIdx === 0
          ? 0.92
          : subIdx === 1
            ? 0.64
            : 0.44;
    return {
      family,
      braidGroup,
      subIdx,
      hue,
      weight,
      phase: c * 1.37 + braidGroup * 0.85,
      freq: 1.0 + (c % 3) * 0.45,
    };
  });

  for (let c = 0; c < CURVE_COUNT; c++) {
    const { hue, weight, phase, freq, subIdx } = strands[c];
    const base = c * VERTS_PER_CURVE;
    for (let s = 0; s < SEGS; s++) {
      const ua = s / SEGS;
      const ub = (s + 1) / SEGS;
      const i0 = base + s * 2;
      const i1 = i0 + 1;
      lineU[i0] = ua;
      lineU[i1] = ub;
      lineHue[i0] = hue;
      lineHue[i1] = hue;
      lineWeight[i0] = weight;
      lineWeight[i1] = weight;
      linePhase[i0] = phase;
      linePhase[i1] = phase;
      lineFreq[i0] = freq;
      lineFreq[i1] = freq;
      lineSubIdx[i0] = subIdx;
      lineSubIdx[i1] = subIdx;
    }
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('aU', new THREE.BufferAttribute(lineU, 1));
  lineGeo.setAttribute('aHue', new THREE.BufferAttribute(lineHue, 1));
  lineGeo.setAttribute('aWeight', new THREE.BufferAttribute(lineWeight, 1));
  lineGeo.setAttribute('aPhase', new THREE.BufferAttribute(linePhase, 1));
  lineGeo.setAttribute('aFreq', new THREE.BufferAttribute(lineFreq, 1));
  lineGeo.setAttribute('aSubIdx', new THREE.BufferAttribute(lineSubIdx, 1));

  const lines = new THREE.LineSegments(
    lineGeo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: FILAMENT_VERT,
      fragmentShader: FILAMENT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: blend,
    })
  );
  lines.frustumCulled = false;
  group.add(lines);

  // GPU Bezier gliding motes
  const mPos = new Float32Array(MOTE_COUNT * 3);
  const mP0 = new Float32Array(MOTE_COUNT * 3);
  const mP1 = new Float32Array(MOTE_COUNT * 3);
  const mP2 = new Float32Array(MOTE_COUNT * 3);
  const mP3 = new Float32Array(MOTE_COUNT * 3);
  const mHue = new Float32Array(MOTE_COUNT);
  const mSize = new Float32Array(MOTE_COUNT);
  const mSpeed = new Float32Array(MOTE_COUNT);
  const mOff = new Float32Array(MOTE_COUNT);
  const mPhase = new Float32Array(MOTE_COUNT);
  const mFreq = new Float32Array(MOTE_COUNT);
  const mSubIdx = new Float32Array(MOTE_COUNT);
  const moteCurve = new Uint8Array(MOTE_COUNT);

  for (let k = 0; k < MOTE_COUNT; k++) {
    const ci = k % CURVE_COUNT;
    const st = strands[ci];
    moteCurve[k] = ci;
    mHue[k] = st.hue;
    mSize[k] = 0.44 + (k % 4) * 0.14;
    mSpeed[k] = 0.034 + (k % 6) * 0.01;
    mOff[k] = (k * 0.318) % 1;
    mPhase[k] = st.phase;
    mFreq[k] = st.freq;
    mSubIdx[k] = st.subIdx;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  moteGeo.setAttribute('aP0', new THREE.BufferAttribute(mP0, 3));
  moteGeo.setAttribute('aP1', new THREE.BufferAttribute(mP1, 3));
  moteGeo.setAttribute('aP2', new THREE.BufferAttribute(mP2, 3));
  moteGeo.setAttribute('aP3', new THREE.BufferAttribute(mP3, 3));
  moteGeo.setAttribute('aHue', new THREE.BufferAttribute(mHue, 1));
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(mSize, 1));
  moteGeo.setAttribute('aSpeed', new THREE.BufferAttribute(mSpeed, 1));
  moteGeo.setAttribute('aOff', new THREE.BufferAttribute(mOff, 1));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(mPhase, 1));
  moteGeo.setAttribute('aFreq', new THREE.BufferAttribute(mFreq, 1));
  moteGeo.setAttribute('aSubIdx', new THREE.BufferAttribute(mSubIdx, 1));

  const motes = new THREE.Points(
    moteGeo,
    new THREE.ShaderMaterial({
      uniforms: {
        uPx: px,
        uTime: uniforms.uTime,
        uOpacity: uniforms.uOpacity,
        uLight: light,
        uFogDensity: fogDensity,
        uMinX: uniforms.uMinX,
        uLatAmp: uniforms.uLatAmp,
        uDepthAmp: uniforms.uDepthAmp,
      },
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: blend,
    })
  );
  motes.frustumCulled = false;
  group.add(motes);

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  /** Re-bake static anchor control points ONLY on layout/resize. */
  function setLayout(anchors, bounds = {}) {
    const [ch0, ch1, ch2, ch3 = ch2] = anchors.chambers;
    const minX = bounds.minX ?? 0.45;
    const isPortrait = !!bounds.isPortrait;
    uniforms.uMinX.value = minX;
    uniforms.uLatAmp.value = isPortrait ? 0.34 : 1.05;
    uniforms.uDepthAmp.value = isPortrait ? 1.15 : 1.25;

    const spanX = isPortrait ? 0.55 : 3.35;
    const spanZ = isPortrait ? 2.8 : 3.6;

    const cPts = Array.from({ length: CURVE_COUNT }, () => ({
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      p2: new THREE.Vector3(),
      p3: new THREE.Vector3(),
    }));

    for (let idx = 0; idx < CURVE_COUNT; idx++) {
      const st = strands[idx];
      const ph = st.phase;
      const orbitA = (st.braidGroup - 1) * (isPortrait ? 0.55 : 2.35) + (st.subIdx - 1) * 0.34;
      const orbitB = (1 - st.braidGroup) * (isPortrait ? 0.52 : 2.25) + (st.subIdx - 1) * 0.32;

      if (st.family === 0) {
        const spanY = Math.max(4, Math.abs(ch0.y - ch1.y));
        p0.set(softMinX(ch0.x + orbitA * 0.85, minX), ch0.y - 0.65 - st.braidGroup * 1.15, ch0.z + Math.sin(ph) * 1.35);
        p1.set(softMinX(ch0.x + spanX * (0.45 + 0.38 * Math.cos(ph)), minX), ch0.y - spanY * 0.34 + st.subIdx * 0.45, ch0.z + spanZ * Math.sin(ph + 0.9));
        p2.set(softMinX(ch1.x - spanX * 0.32 * Math.cos(ph) + orbitB * 0.72, minX), ch1.y + spanY * 0.34 - st.subIdx * 0.45, ch1.z - spanZ * Math.cos(ph + 0.4));
        p3.set(softMinX(ch1.x + orbitB * 0.95, minX), ch1.y + 0.95 - st.braidGroup * 0.85, ch1.z + Math.cos(ph) * 1.45);
      } else if (st.family === 1) {
        const spanY = Math.max(4, Math.abs(ch1.y - ch2.y));
        p0.set(softMinX(ch1.x + orbitA * 0.92, minX), ch1.y - 0.45 - st.braidGroup * 0.95, ch1.z + Math.cos(ph) * 1.4);
        p1.set(softMinX(ch1.x + spanX * (0.35 - 0.42 * Math.sin(ph)), minX), ch1.y - spanY * 0.35 + st.subIdx * 0.42, ch1.z - spanZ * Math.sin(ph + 0.7));
        p2.set(softMinX(ch2.x + spanX * 0.48 * Math.sin(ph) + orbitB * 0.85, minX), ch2.y + spanY * 0.33 - st.subIdx * 0.42, ch2.z + spanZ * Math.cos(ph + 1.1));
        p3.set(softMinX(ch2.x + orbitB * 1.1, minX), ch2.y + 0.8 - st.braidGroup * 0.9, ch2.z - Math.sin(ph) * 1.5);
      } else if (st.family === 2) {
        const spanY = Math.max(4, Math.abs(ch2.y - ch3.y));
        p0.set(softMinX(ch2.x + orbitA * 0.92, minX), ch2.y - 0.45 - st.braidGroup * 0.95, ch2.z - Math.sin(ph) * 1.4);
        p1.set(softMinX(ch2.x + spanX * (0.32 + 0.42 * Math.cos(ph)), minX), ch2.y - spanY * 0.34 + st.subIdx * 0.42, ch2.z + spanZ * Math.sin(ph + 0.6));
        p2.set(softMinX(ch3.x - spanX * 0.44 * Math.sin(ph) + orbitB * 0.85, minX), ch3.y + spanY * 0.34 - st.subIdx * 0.42, ch3.z - spanZ * Math.cos(ph + 1.0));
        p3.set(softMinX(ch3.x + orbitB * 1.05, minX), ch3.y + 0.85 - st.braidGroup * 0.85, ch3.z + Math.cos(ph) * 1.45);
      } else {
        const li = idx - 26;
        const dir = li % 2 === 0 ? 1 : -1;
        p0.set(softMinX(ch0.x + dir * (isPortrait ? 0.35 : 1.45), minX), ch0.y + 1.4 - li * 0.55, ch0.z - 1.2 + dir * 1.1);
        p1.set(softMinX(ch1.x + dir * (isPortrait ? 0.65 : 2.95), minX), ch0.y * 0.35 + ch1.y * 0.65, ch1.z + dir * 3.4);
        p2.set(softMinX(ch2.x - dir * (isPortrait ? 0.15 : 1.45), minX), ch2.y * 0.55 + ch3.y * 0.45, ch2.z - dir * 3.2);
        p3.set(softMinX(ch3.x + dir * (isPortrait ? 0.45 : 1.85), minX), ch3.y - 1.2 + li * 0.45, ch3.z + 0.8 - dir * 1.2);
      }

      cPts[idx].p0.copy(p0);
      cPts[idx].p1.copy(p1);
      cPts[idx].p2.copy(p2);
      cPts[idx].p3.copy(p3);

      const base = idx * VERTS_PER_CURVE;
      cubicBezierInto(p0, p1, p2, p3, 0, tmpA);
      for (let s = 0; s < SEGS; s++) {
        cubicBezierInto(p0, p1, p2, p3, (s + 1) / SEGS, tmpB);
        const o = (base + s * 2) * 3;
        linePos[o] = tmpA.x;
        linePos[o + 1] = tmpA.y;
        linePos[o + 2] = tmpA.z;
        linePos[o + 3] = tmpB.x;
        linePos[o + 4] = tmpB.y;
        linePos[o + 5] = tmpB.z;
        tmpA.copy(tmpB);
      }
    }
    lineGeo.attributes.position.needsUpdate = true;

    for (let k = 0; k < MOTE_COUNT; k++) {
      const cp = cPts[moteCurve[k]];
      mP0.set([cp.p0.x, cp.p0.y, cp.p0.z], k * 3);
      mP1.set([cp.p1.x, cp.p1.y, cp.p1.z], k * 3);
      mP2.set([cp.p2.x, cp.p2.y, cp.p2.z], k * 3);
      mP3.set([cp.p3.x, cp.p3.y, cp.p3.z], k * 3);
    }
    moteGeo.attributes.aP0.needsUpdate = true;
    moteGeo.attributes.aP1.needsUpdate = true;
    moteGeo.attributes.aP2.needsUpdate = true;
    moteGeo.attributes.aP3.needsUpdate = true;
  }

  function update(time) {
    uniforms.uTime.value = time;
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
  }

  function setLightMode(lightOn) {
    const b = lightOn ? THREE.NormalBlending : THREE.AdditiveBlending;
    [lines.material, motes.material].forEach((m) => {
      if (m.blending !== b) {
        m.blending = b;
        m.needsUpdate = true;
      }
    });
  }

  function dispose() {
    lineGeo.dispose();
    moteGeo.dispose();
    group.traverse((m) => m.material && m.material.dispose());
  }

  return { group, setLayout, update, setOpacity, setLightMode, dispose };
}

// ============================================================================
// Whisper-Thin Architectural Halo Arc
// ============================================================================

const HALO_VERT = /* glsl */ `
attribute float aArcU;
varying float vArcU;
varying float vDepth;
void main() {
  vArcU = aArcU;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const HALO_FRAG = /* glsl */ `
${LUXURY_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uHue;
uniform float uLight;
uniform float uFogDensity;
varying float vArcU;
varying float vDepth;
void main() {
  float endFade = smoothstep(0.0, 0.14, vArcU) * smoothstep(1.0, 0.86, vArcU);
  float shimmer = 0.72 + 0.28 * sin((vArcU - uTime * 0.03) * 6.28318);
  vec3 base = luxuryPalette(uHue + vArcU * 0.25, uLight);
  vec3 col = mix(base, vec3(0.92, 0.96, 1.0), 0.28 * (1.0 - uLight * 0.75));
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * endFade * shimmer * fog * mix(1.0, 0.72, uLight);
  gl_FragColor = vec4(col, a);
}`;

export function createChamberRings({
  radius = 3.8,
  hue = 0.0,
  tiltX = 1.02,
  tiltZ = 0.22,
  fogDensity = { value: 0.017 },
  light = { value: 0 },
  opacity = CHAMBER_RING_OPACITY,
} = {}) {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.rotation.set(tiltX, 0.18, tiltZ);
  group.add(pivot);

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: opacity },
    uHue: { value: hue },
    uLight: light,
    uFogDensity: fogDensity,
  };

  const STEPS = 96;
  const SPAN = TAU * 0.76;
  const START = 0.22;
  const pos = [];
  const arcU = [];
  for (let i = 0; i < STEPS; i++) {
    const u0 = i / STEPS;
    const u1 = (i + 1) / STEPS;
    const a0 = START + SPAN * u0;
    const a1 = START + SPAN * u1;
    pos.push(Math.cos(a0) * radius, 0, Math.sin(a0) * radius, Math.cos(a1) * radius, 0, Math.sin(a1) * radius);
    arcU.push(u0, u1);
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lineGeo.setAttribute('aArcU', new THREE.Float32BufferAttribute(arcU, 1));

  const lineMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: light.value > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending,
  });

  pivot.add(new THREE.LineSegments(lineGeo, lineMat));

  let spinAngle = 0;

  function update(time, dt = 0.016) {
    uniforms.uTime.value = time;
    spinAngle += dt * 0.016;
    pivot.rotation.y = 0.18 + spinAngle;
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = opacity * v;
  }

  function setLightMode(lightOn) {
    const b = lightOn ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (lineMat.blending !== b) {
      lineMat.blending = b;
      lineMat.needsUpdate = true;
    }
  }

  function dispose() {
    lineGeo.dispose();
    lineMat.dispose();
  }

  return { group, update, setOpacity, setLightMode, dispose };
}
