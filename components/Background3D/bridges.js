/**
 * Organic entangled light currents, drifting volumetric motes, and whisper-thin
 * architectural halo arcs across the three exhibition chambers:
 *   Chamber 0 (Knots)  ~  Chamber 1 (Protein Fold)  ~  Chamber 2 (GNN)
 *
 * Designed after Cartier Watches & Wonders and Entangled Capital:
 *   • Zero rigid pipes, wire cages, or bolted-on endpoint sockets
 *   • Wide sweeping S-curved harmonic Bezier silk currents fading smoothly
 *     (`smoothstep(0.0, 0.22, u) * smoothstep(1.0, 0.78, u)`) at both ends
 *   • Subtle starlight motes gliding weightlessly along those curved currents
 *   • Single whisper-thin architectural halo arcs (`opacity ~0.095`) per chamber
 *   • Pre-allocated buffers (zero per-frame GC) & C∞ portrait-safe softMinX guard
 */
import * as THREE from 'three';
import { LUXURY_PALETTE_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';
import { CHAMBER_RING_OPACITY } from './config.js';

const TAU = Math.PI * 2;

const FILAMENT_VERT = /* glsl */ `
attribute float aU;
attribute float aHue;
attribute float aWeight;
varying float vU;
varying float vHue;
varying float vWeight;
varying float vDepth;
void main() {
  vU = aU;
  vHue = aHue;
  vWeight = aWeight;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FILAMENT_FRAG = /* glsl */ `
${LUXURY_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uVelocity;
uniform float uFogDensity;
varying float vU;
varying float vHue;
varying float vWeight;
varying float vDepth;
void main() {
  // Effortless fade-in & fade-out at both ends — zero hard joints
  float endFade = smoothstep(0.0, 0.22, vU) * smoothstep(1.0, 0.78, vU);
  float crest = pow(0.5 + 0.5 * sin((vU * 1.65 - uTime * 0.10 + vHue * 2.0) * 6.28318), 6.0);
  vec3 baseCol = luxuryPalette(vHue + vU * 0.28);
  vec3 col = mix(baseCol, vec3(0.96, 0.97, 0.99), 0.24 + crest * 0.45);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * endFade * vWeight * fog * (0.16 + crest * 0.24);
  gl_FragColor = vec4(col * (0.90 + crest * 0.54), a);
}`;

const MOTE_VERT = /* glsl */ `
attribute float aU;
attribute float aHue;
attribute float aSize;
attribute float aTwinkle;
uniform float uPx;
uniform float uVelocity;
varying float vU;
varying float vHue;
varying float vTwinkle;
varying float vDepth;
void main() {
  vU = aU;
  vHue = aHue;
  vTwinkle = aTwinkle;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aSize * 140.0 / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const MOTE_FRAG = /* glsl */ `
${LUXURY_PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uVelocity;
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
  vec3 tint = mix(luxuryPalette(vHue + vU * 0.25), vec3(0.92, 0.94, 0.97), 0.35);
  vec3 col = tint * halo * 0.88 + vec3(0.98, 0.99, 1.00) * core * 0.65;
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = (halo * 0.52 + core * 0.44) * endFade * vTwinkle * fog * uOpacity * 0.64;
  gl_FragColor = vec4(col, a);
}`;

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

// C-infinity smooth lower-bound clamp so curves glide organically while strictly clearing left/portrait zone
function softMinX(x, minX) {
  const d = x - minX;
  if (d > 8) return x;
  return minX + 0.55 * Math.log(1 + Math.exp(d / 0.55));
}

function cubicBezierInto(p0, p1, p2, p3, t, out) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = 3 * mt2 * t;
  const c = 3 * mt * t2;
  const d = t2 * t;
  out.set(
    a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    a * p0.z + b * p1.z + c * p2.z + d * p3.z
  );
  return out;
}

/**
 * @param {object} o
 * @param {{value:number}} o.px shared pixel-ratio uniform
 * @param {{value:number}} [o.velocity] shared scroll-velocity uniform (0..1)
 * @param {{value:number}} [o.fogDensity] shared exponential fog density uniform
 */
export function createBridges({ px, velocity = { value: 0 }, fogDensity = { value: 0.017 } }) {
  const group = new THREE.Group();
  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uVelocity: velocity,
    uFogDensity: fogDensity,
  };

  // --- 1. 22 sweeping harmonic silk-light filaments ---
  //   0..8:   Chamber 0 <-> Chamber 1 (knots aura to protein fold aura)
  //   9..17:  Chamber 1 <-> Chamber 2 (protein fold aura to GNN aura)
  //   18..21: Grand continuity filaments sweeping across all 3 chambers
  const CURVE_COUNT = 22;
  const SEGS = 64;
  const VERTS_PER_CURVE = SEGS * 2;
  const TOTAL_LINE_VERTS = CURVE_COUNT * VERTS_PER_CURVE;

  const linePos = new Float32Array(TOTAL_LINE_VERTS * 3);
  const lineU = new Float32Array(TOTAL_LINE_VERTS);
  const lineHue = new Float32Array(TOTAL_LINE_VERTS);
  const lineWeight = new Float32Array(TOTAL_LINE_VERTS);

  // Deterministic per-filament harmonic descriptors (braided families)
  const strands = Array.from({ length: CURVE_COUNT }, (_, c) => {
    const family = c < 9 ? 0 : c < 18 ? 1 : 2;
    const localIdx = family === 0 ? c : family === 1 ? c - 9 : c - 18;
    const braidGroup = localIdx % 3;
    const subIdx = Math.floor(localIdx / 3);
    const hue =
      family === 0
        ? 0.06 + braidGroup * 0.14 + subIdx * 0.04
        : family === 1
          ? 0.36 + braidGroup * 0.16 + subIdx * 0.05
          : 0.14 + localIdx * 0.21;
    const weight =
      family === 2
        ? 0.52 + (localIdx % 2) * 0.18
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
      speed: 0.072 + (c % 5) * 0.012,
      freq: 1.0 + (c % 3) * 0.45,
      spread: (subIdx - 1) * 0.48 + (braidGroup - 1) * 0.95,
    };
  });

  for (let c = 0; c < CURVE_COUNT; c++) {
    const { hue, weight } = strands[c];
    const base = c * VERTS_PER_CURVE;
    for (let s = 0; s < SEGS; s++) {
      const ua = s / SEGS;
      const ub = (s + 1) / SEGS;
      lineU[base + s * 2] = ua;
      lineU[base + s * 2 + 1] = ub;
      lineHue[base + s * 2] = hue;
      lineHue[base + s * 2 + 1] = hue;
      lineWeight[base + s * 2] = weight;
      lineWeight[base + s * 2 + 1] = weight;
    }
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('aU', new THREE.BufferAttribute(lineU, 1));
  lineGeo.setAttribute('aHue', new THREE.BufferAttribute(lineHue, 1));
  lineGeo.setAttribute('aWeight', new THREE.BufferAttribute(lineWeight, 1));

  const lines = new THREE.LineSegments(
    lineGeo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: FILAMENT_VERT,
      fragmentShader: FILAMENT_FRAG,
      ...additive,
    })
  );
  lines.frustumCulled = false;
  group.add(lines);

  // --- 2. Drifting volumetric light motes gliding along the curved currents ---
  const MOTE_COUNT = 60;
  const motePos = new Float32Array(MOTE_COUNT * 3);
  const moteU = new Float32Array(MOTE_COUNT);
  const moteHue = new Float32Array(MOTE_COUNT);
  const moteSize = new Float32Array(MOTE_COUNT);
  const moteTwinkle = new Float32Array(MOTE_COUNT);
  const moteCurve = new Uint8Array(MOTE_COUNT);
  const moteSpeed = new Float32Array(MOTE_COUNT);
  const moteOff = new Float32Array(MOTE_COUNT);

  for (let k = 0; k < MOTE_COUNT; k++) {
    const ci = k % CURVE_COUNT;
    moteCurve[k] = ci;
    moteSpeed[k] = 0.035 + (k % 6) * 0.010;
    moteOff[k] = (k * 0.318) % 1;
    moteHue[k] = strands[ci].hue;
    moteSize[k] = 0.42 + (k % 4) * 0.14;
    moteTwinkle[k] = 1.0;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aU', new THREE.BufferAttribute(moteU, 1));
  moteGeo.setAttribute('aHue', new THREE.BufferAttribute(moteHue, 1));
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSize, 1));
  moteGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(moteTwinkle, 1));

  const motes = new THREE.Points(
    moteGeo,
    new THREE.ShaderMaterial({
      uniforms: {
        uPx: px,
        uOpacity: uniforms.uOpacity,
        uVelocity: velocity,
        uFogDensity: fogDensity,
      },
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      ...additive,
    })
  );
  motes.frustumCulled = false;
  group.add(motes);

  // Scratch vectors (zero GC allocations)
  const c0 = Array.from({ length: CURVE_COUNT }, () => new THREE.Vector3());
  const c1 = Array.from({ length: CURVE_COUNT }, () => new THREE.Vector3());
  const c2 = Array.from({ length: CURVE_COUNT }, () => new THREE.Vector3());
  const c3 = Array.from({ length: CURVE_COUNT }, () => new THREE.Vector3());
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const curveSamples = Array.from({ length: CURVE_COUNT }, () =>
    Array.from({ length: SEGS + 1 }, () => new THREE.Vector3())
  );

  function evaluateCurrent(idx, u, time, minX, isPortrait, out) {
    const st = strands[idx];
    cubicBezierInto(c0[idx], c1[idx], c2[idx], c3[idx], u, out);
    // Smooth harmonic ribbon drift peaking cleanly mid-span and vanishing at both ends
    const midEnv = Math.sin(u * Math.PI);
    const wavePhase = u * TAU * st.freq - time * st.speed + st.phase;
    const latAmp = isPortrait ? 0.34 : 1.05;
    const depthAmp = isPortrait ? 1.15 : 1.25;
    out.x = softMinX(out.x + Math.sin(wavePhase) * latAmp * midEnv, minX);
    out.y += Math.cos(wavePhase * 0.72 + st.subIdx) * 0.28 * midEnv;
    out.z += Math.cos(wavePhase + st.subIdx * 0.9) * depthAmp * midEnv;
    return out;
  }

  function writeCurve(idx, time, minX, isPortrait) {
    const samples = curveSamples[idx];
    for (let s = 0; s <= SEGS; s++) {
      evaluateCurrent(idx, s / SEGS, time, minX, isPortrait, samples[s]);
    }
    const base = idx * VERTS_PER_CURVE;
    for (let s = 0; s < SEGS; s++) {
      const a = samples[s];
      const b = samples[s + 1];
      const o = (base + s * 2) * 3;
      linePos[o] = a.x;
      linePos[o + 1] = a.y;
      linePos[o + 2] = a.z;
      linePos[o + 3] = b.x;
      linePos[o + 4] = b.y;
      linePos[o + 5] = b.z;
    }
  }

  /**
   * @param {number} time
   * @param {{chambers: THREE.Vector3[]}} anchors chamber world centers [c0, c1, c2]
   * @param {{minX?: number, isPortrait?: boolean}} [bounds]
   */
  function update(time, anchors, bounds = {}) {
    uniforms.uTime.value = time;
    const [ch0, ch1, ch2] = anchors.chambers;
    const minX = bounds.minX ?? 0.45;
    const isPortrait = !!bounds.isPortrait;
    const spanX = isPortrait ? 0.55 : 3.35;
    const spanZ = isPortrait ? 2.8 : 3.6;

    for (let idx = 0; idx < CURVE_COUNT; idx++) {
      const st = strands[idx];
      const ph = st.phase;
      const swayA = Math.sin(time * 0.095 + ph);
      const swayB = Math.cos(time * 0.08 + ph * 1.17);
      const orbitA = (st.braidGroup - 1) * (isPortrait ? 0.55 : 2.35) + (st.subIdx - 1) * 0.34;
      const orbitB = (1 - st.braidGroup) * (isPortrait ? 0.52 : 2.25) + (st.subIdx - 1) * 0.32;

      if (st.family === 0) {
        // Chamber 0 orbital surround -> wide sweeping S-ribbon -> Chamber 1 orbital surround
        const spanY = Math.max(4, Math.abs(ch0.y - ch1.y));
        p0.set(
          softMinX(ch0.x + orbitA * 0.85 + swayA * 0.45, minX),
          ch0.y - 0.65 - st.braidGroup * 1.15 + swayB * 0.35,
          ch0.z + Math.sin(ph) * 1.35
        );
        p1.set(
          softMinX(ch0.x + spanX * (0.45 + 0.38 * Math.cos(ph)) + swayA * 0.65, minX),
          ch0.y - spanY * 0.34 + st.subIdx * 0.45,
          ch0.z + spanZ * Math.sin(ph + 0.9)
        );
        p2.set(
          softMinX(ch1.x - spanX * 0.32 * Math.cos(ph) + orbitB * 0.72 - swayB * 0.55, minX),
          ch1.y + spanY * 0.34 - st.subIdx * 0.45,
          ch1.z - spanZ * Math.cos(ph + 0.4)
        );
        p3.set(
          softMinX(ch1.x + orbitB * 0.95 - swayA * 0.42, minX),
          ch1.y + 0.95 - st.braidGroup * 0.85 + swayA * 0.35,
          ch1.z + Math.cos(ph) * 1.45
        );
      } else if (st.family === 1) {
        // Chamber 1 orbital surround -> wide sweeping S-ribbon -> Chamber 2 constellation field
        const spanY = Math.max(4, Math.abs(ch1.y - ch2.y));
        p0.set(
          softMinX(ch1.x + orbitA * 0.92 + swayB * 0.45, minX),
          ch1.y - 0.45 - st.braidGroup * 0.95 + swayA * 0.35,
          ch1.z + Math.cos(ph) * 1.4
        );
        p1.set(
          softMinX(ch1.x + spanX * (0.35 - 0.42 * Math.sin(ph)) + swayB * 0.62, minX),
          ch1.y - spanY * 0.35 + st.subIdx * 0.42,
          ch1.z - spanZ * Math.sin(ph + 0.7)
        );
        p2.set(
          softMinX(ch2.x + spanX * 0.48 * Math.sin(ph) + orbitB * 0.85 + swayA * 0.55, minX),
          ch2.y + spanY * 0.33 - st.subIdx * 0.42,
          ch2.z + spanZ * Math.cos(ph + 1.1)
        );
        p3.set(
          softMinX(ch2.x + orbitB * 1.1 - swayB * 0.42, minX),
          ch2.y + 0.8 - st.braidGroup * 0.9 + swayB * 0.35,
          ch2.z - Math.sin(ph) * 1.5
        );
      } else {
        // Grand gallery continuity filaments weaving softly from Chamber 0 -> 1 -> 2
        const li = idx - 18;
        const dir = li % 2 === 0 ? 1 : -1;
        p0.set(
          softMinX(ch0.x + dir * (isPortrait ? 0.35 : 1.45), minX),
          ch0.y + 1.4 - li * 0.55,
          ch0.z - 1.2 + dir * 1.1
        );
        p1.set(
          softMinX(ch1.x + dir * (isPortrait ? 0.65 : 2.95) + swayA * 0.65, minX),
          ch0.y * 0.35 + ch1.y * 0.65,
          ch1.z + dir * 3.4
        );
        p2.set(
          softMinX(ch1.x - dir * (isPortrait ? 0.15 : 1.35) + swayB * 0.65, minX),
          ch1.y * 0.42 + ch2.y * 0.58,
          ch2.z - dir * 3.1
        );
        p3.set(
          softMinX(ch2.x + dir * (isPortrait ? 0.45 : 1.85), minX),
          ch2.y - 1.2 + li * 0.45,
          ch2.z + 0.8 - dir * 1.2
        );
      }

      c0[idx].copy(p0);
      c1[idx].copy(p1);
      c2[idx].copy(p2);
      c3[idx].copy(p3);
      writeCurve(idx, time, minX, isPortrait);
    }

    lineGeo.attributes.position.needsUpdate = true;

    for (let k = 0; k < MOTE_COUNT; k++) {
      const ci = moteCurve[k];
      const u = (((time * moteSpeed[k] + moteOff[k]) % 1) + 1) % 1;
      const eased = u * u * (3 - 2 * u);
      evaluateCurrent(ci, eased, time, minX, isPortrait, pt);
      motePos[k * 3] = pt.x;
      motePos[k * 3 + 1] = pt.y;
      motePos[k * 3 + 2] = pt.z;
      moteU[k] = eased;
      moteTwinkle[k] = 0.58 + 0.42 * Math.sin(time * 0.48 + k * 1.9);
    }

    moteGeo.attributes.position.needsUpdate = true;
    moteGeo.attributes.aU.needsUpdate = true;
    moteGeo.attributes.aTwinkle.needsUpdate = true;
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
  }

  function dispose() {
    lineGeo.dispose();
    moteGeo.dispose();
    group.traverse((m) => m.material && m.material.dispose());
  }

  return { group, update, setOpacity, dispose };
}

// ============================================================================
// Whisper-Thin Architectural Halo Arc (Cartier Luxury Minimalism)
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
uniform float uVelocity;
uniform float uFogDensity;
varying float vArcU;
varying float vDepth;
void main() {
  // Smooth fade at open arc tips — zero dots, zero ticks, zero HUD clutter
  float endFade = smoothstep(0.0, 0.14, vArcU) * smoothstep(1.0, 0.86, vArcU);
  float shimmer = 0.72 + 0.28 * sin((vArcU - uTime * 0.03) * 6.28318);
  vec3 col = mix(luxuryPalette(uHue + vArcU * 0.25), vec3(0.90, 0.92, 0.96), 0.35);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * endFade * shimmer * fog;
  gl_FragColor = vec4(col, a);
}`;

/**
 * Single ultra-refined architectural halo arc framing an exhibition chamber.
 * Whisper-thin opacity (`CHAMBER_RING_OPACITY = 0.095`), zero ticks or dots.
 */
export function createChamberRings({
  radius = 3.8,
  hue = 0.0,
  tiltX = 1.02,
  tiltZ = 0.22,
  velocity = { value: 0 },
  fogDensity = { value: 0.017 },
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
    uVelocity: velocity,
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
    pos.push(
      Math.cos(a0) * radius, 0, Math.sin(a0) * radius,
      Math.cos(a1) * radius, 0, Math.sin(a1) * radius
    );
    arcU.push(u0, u1);
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lineGeo.setAttribute('aArcU', new THREE.Float32BufferAttribute(arcU, 1));

  const lineMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    ...additive,
  });

  const halo = new THREE.LineSegments(lineGeo, lineMat);
  pivot.add(halo);

  let spinAngle = 0;

  function update(time, dt = 0.016) {
    uniforms.uTime.value = time;
    spinAngle += dt * 0.016;
    pivot.rotation.y = 0.18 + spinAngle;
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = opacity * v;
  }

  function dispose() {
    lineGeo.dispose();
    lineMat.dispose();
  }

  return { group, update, setOpacity, dispose };
}
