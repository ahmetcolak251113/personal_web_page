/**
 * Mathematical knots: trefoil (3_1) and figure-eight (4_1).
 *
 * Each knot is rendered with four refined additive layers:
 *   1. a subtle geodesic wireframe lattice around the tube
 *   2. a sculpted optical-Fresnel glass shell with key specular sheen
 *   3. a luminous inner optical-waveguide filament
 *   4. jewel-like light beads travelling along arc-length parameterized curves
 */
import * as THREE from 'three';
import { PALETTE_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';

const TAU = Math.PI * 2;

/** Parametric trefoil knot, t ∈ [0, 2π]. */
export const trefoil = (t, v) =>
  v.set(Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t));

/** Parametric figure-eight knot, t ∈ [0, 2π]. */
export const figureEight = (t, v) =>
  v.set(
    (2 + Math.cos(2 * t)) * Math.cos(3 * t),
    (2 + Math.cos(2 * t)) * Math.sin(3 * t),
    Math.sin(4 * t)
  );

class KnotCurve extends THREE.Curve {
  constructor(fn, scale) {
    super();
    this.fn = fn;
    this.scale = scale;
    this.arcLengthDivisions = 600;
  }
  getPoint(t, target = new THREE.Vector3()) {
    this.fn(t * TAU, target);
    return target.multiplyScalar(this.scale);
  }
}

const LATTICE_VERT = /* glsl */ `
attribute float aU;
varying float vU;
varying float vDepth;
void main() {
  vU = aU;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const LATTICE_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uHue;
uniform float uWraps;
uniform float uVelocity;
uniform float uFogDensity;
varying float vU;
varying float vDepth;
void main() {
  float pulse = pow(0.5 + 0.5 * sin((vU * uWraps - uTime * 0.04) * 6.28318), 10.0);
  vec3 col = mix(palette(vU + uHue), vec3(0.92, 0.94, 0.97), 0.32);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (0.036 + pulse * 0.11);
  gl_FragColor = vec4(col * (0.72 + pulse * 0.48), a);
}`;

const TUBE_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  vU = uv.x;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = -mv.xyz;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const SHELL_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uHue;
uniform float uWraps;
uniform float uVelocity;
uniform float uFogDensity;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vView);
  float ndv = abs(dot(N, V));
  float fres = pow(1.0 - ndv, 2.35);
  float glassBody = pow(ndv, 0.55) * 0.036;

  // Dual museum gallery studio specular lights (crisp key + cool rim)
  vec3 H1 = normalize(normalize(vec3(0.42, 0.80, 0.66)) + V);
  vec3 H2 = normalize(normalize(vec3(-0.62, -0.32, 0.58)) + V);
  float spec1 = pow(max(abs(dot(N, H1)), 0.0), 64.0) * 0.72;
  float spec2 = pow(max(abs(dot(N, H2)), 0.0), 24.0) * 0.34;

  float pulse = pow(0.5 + 0.5 * sin((vU * uWraps - uTime * 0.04) * 6.28318), 9.0);
  vec3 col = palette(vU + uHue);
  vec3 crystal = mix(col, vec3(0.98, 0.99, 1.00), fres * 0.52 + spec1 * 0.85 + spec2 * 0.45);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (glassBody + fres * 0.60 + spec1 * 0.46 + spec2 * 0.22 + pulse * 0.14);
  gl_FragColor = vec4(crystal * (0.86 + pulse * 0.62), a);
}`;

const CORE_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uHue;
uniform float uWraps;
uniform float uVelocity;
uniform float uFogDensity;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vView);
  float coreFacing = pow(max(abs(dot(N, V)), 0.0), 0.75);
  float pulse = pow(0.5 + 0.5 * sin((vU * uWraps - uTime * 0.04) * 6.28318), 8.0);
  vec3 col = palette(vU + uHue);
  vec3 glow = mix(col, vec3(0.98, 0.99, 1.00), 0.44 + 0.40 * pulse);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(glow, uOpacity * fog * (0.34 + pulse * 0.36) * (0.45 + 0.55 * coreFacing));
}`;

const BEAD_VERT = /* glsl */ `
attribute float aScale;
attribute float aHue;
uniform float uPx;
uniform float uVelocity;
varying float vHue;
varying float vDepth;
void main() {
  vHue = aHue;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aScale * 155.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const BEAD_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uHue;
uniform float uFogDensity;
varying float vHue;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float core = smoothstep(0.34, 0.08, d);
  vec3 tint = mix(palette(vHue + uHue), vec3(0.86, 0.88, 0.92), 0.45);
  vec3 col = tint * halo * 0.85 + vec3(0.98, 0.99, 1.00) * core * 0.8;
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(col, (halo * 0.50 + core * 0.58) * uOpacity * fog);
}`;

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

/**
 * @param {object} o
 * @param {(t:number, v:THREE.Vector3)=>THREE.Vector3} o.fn parametric curve
 * @param {number} o.scale curve scale (world units)
 * @param {number} o.segments tubular segments
 * @param {number} o.radial radial segments
 * @param {number} o.hue palette offset (0..1)
 * @param {number} o.opacity master opacity
 * @param {number} o.beads number of light beads
 * @param {{value:number}} o.px shared pixel-ratio uniform
 */
export function createKnot(o) {
  const {
    fn,
    scale,
    segments,
    radial,
    hue = 0,
    opacity = 1,
    beads = 16,
    px,
    velocity = { value: 0 },
    fogDensity = { value: 0.017 },
  } = o;
  const radius = 0.28 * scale;
  const curve = new KnotCurve(fn, scale);
  const group = new THREE.Group();

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: opacity },
    uHue: { value: hue },
    uWraps: { value: 2 },
    uVelocity: velocity,
    uFogDensity: fogDensity,
  };

  // --- subtle crystal facet lattice around the tube ---
  const tube = new THREE.TubeGeometry(curve, segments, radius, radial, true);
  const pos = tube.attributes.position;
  const stride = radial + 1;
  const linePos = [];
  const lineU = [];
  const push = (a, b, u) => {
    linePos.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b));
    lineU.push(u, u);
  };
  for (let i = 0; i <= segments; i += 4) {
    for (let j = 0; j < radial; j++) push(i * stride + j, i * stride + j + 1, i / segments);
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j += 2) push(i * stride + j, (i + 1) * stride + j, i / segments);
  }
  const lattice = new THREE.BufferGeometry();
  lattice.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  lattice.setAttribute('aU', new THREE.Float32BufferAttribute(lineU, 1));
  const latticeMesh = new THREE.LineSegments(
    lattice,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: LATTICE_VERT,
      fragmentShader: LATTICE_FRAG,
      ...additive,
    })
  );
  group.add(latticeMesh);

  // --- glassy optical Fresnel shell ---
  const shell = new THREE.Mesh(
    tube,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: TUBE_VERT,
      fragmentShader: SHELL_FRAG,
      side: THREE.DoubleSide,
      ...additive,
    })
  );
  group.add(shell);

  // --- luminous inner optical filament ---
  const coreGeo = new THREE.TubeGeometry(curve, segments, radius * 0.16, 6, true);
  const core = new THREE.Mesh(
    coreGeo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: TUBE_VERT,
      fragmentShader: CORE_FRAG,
      ...additive,
    })
  );
  group.add(core);

  // --- jewel-like beads travelling along the curve ---
  const TABLE = 720;
  const table = new Array(TABLE);
  for (let i = 0; i < TABLE; i++) table[i] = curve.getPointAt(i / TABLE);

  const beadPositions = new Float32Array(beads * 3);
  const beadScale = new Float32Array(beads);
  const beadHue = new Float32Array(beads);
  const beadSpeed = new Float32Array(beads);

  for (let k = 0; k < beads; k++) {
    beadSpeed[k] = 0.006 + (k % 5) * 0.002;
    beadScale[k] = 0.72 + (k % 4) * 0.18;
    beadHue[k] = k / Math.max(1, beads);
  }

  const beadGeo = new THREE.BufferGeometry();
  beadGeo.setAttribute('position', new THREE.BufferAttribute(beadPositions, 3));
  beadGeo.setAttribute('aScale', new THREE.BufferAttribute(beadScale, 1));
  beadGeo.setAttribute('aHue', new THREE.BufferAttribute(beadHue, 1));

  const beadMat = new THREE.ShaderMaterial({
    uniforms: {
      uPx: px,
      uOpacity: uniforms.uOpacity,
      uHue: uniforms.uHue,
      uVelocity: velocity,
      uFogDensity: fogDensity,
    },
    vertexShader: BEAD_VERT,
    fragmentShader: BEAD_FRAG,
    ...additive,
  });
  const beadPoints = new THREE.Points(beadGeo, beadMat);
  beadPoints.frustumCulled = false;
  group.add(beadPoints);

  function update(time) {
    uniforms.uTime.value = time;
    for (let k = 0; k < beads; k++) {
      const u = (((time * beadSpeed[k] + k / beads) % 1) + 1) % 1;
      const idx = Math.floor(u * TABLE) % TABLE;
      const p = table[idx];
      if (!p) continue;
      beadPositions[k * 3] = p.x;
      beadPositions[k * 3 + 1] = p.y;
      beadPositions[k * 3 + 2] = p.z;
    }
    beadGeo.attributes.position.needsUpdate = true;
  }

  /** Pick up to `count` distinct local curve points that sit lowest under `euler`. */
  function getBottomAnchors(euler, count = 2) {
    const rot = new THREE.Matrix4().makeRotationFromEuler(euler);
    const v = new THREE.Vector3();
    const candidates = [];
    for (let i = 0; i < TABLE; i += 4) {
      v.copy(table[i]).applyMatrix4(rot);
      candidates.push({ i, y: v.y, x: v.x });
    }
    candidates.sort((a, b) => a.y - b.y);
    const picked = [];
    for (const c of candidates) {
      const tooClose = picked.some((p) => {
        const du = Math.abs(p.i - c.i) / TABLE;
        return Math.min(du, 1 - du) < 0.22;
      });
      if (!tooClose) picked.push(c);
      if (picked.length >= count) break;
    }
    picked.sort((a, b) => a.x - b.x);
    return picked.map((p) => table[p.i].clone());
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
  }

  function dispose() {
    [lattice, tube, coreGeo, beadGeo].forEach((g) => g.dispose());
    group.traverse((m) => m.material && m.material.dispose());
  }

  update(0);
  return { group, update, getBottomAnchors, setOpacity, dispose };
}
