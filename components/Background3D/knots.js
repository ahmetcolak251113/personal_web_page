/**
 * Mathematical knots: trefoil (3_1) and figure-eight (4_1).
 *
 * Upgraded with:
 *   • Liquid-chrome / thin-film iridescent dispersion shell (`thinFilm`) + subtle
 *     GPU surface-tension ripple wave along the closed knot manifold.
 *   • GPU-evaluated light beads (`BEAD_VERT`), zero per-frame CPU buffer uploads.
 *   • Native spectral Cyan -> Indigo -> Teal palettes in dark mode and deep
 *     cobalt/indigo ink in light mode via shared `uLight`.
 */
import * as THREE from 'three';
import { PALETTE_GLSL, IRIDESCENT_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';

const TAU = Math.PI * 2;

export const trefoil = (t, v) =>
  v.set(Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t));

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
    this.arcLengthDivisions = 480;
  }
  getPoint(t, target = new THREE.Vector3()) {
    this.fn(t * TAU, target);
    return target.multiplyScalar(this.scale);
  }
}

const LATTICE_VERT = /* glsl */ `
attribute float aU;
uniform float uTime;
varying float vU;
varying float vDepth;
void main() {
  vU = aU;
  float ripple = 1.0 + 0.012 * sin(aU * 37.6991 - uTime * 1.15);
  vec4 mv = modelViewMatrix * vec4(position * ripple, 1.0);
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
uniform float uLight;
uniform float uFogDensity;
varying float vU;
varying float vDepth;
void main() {
  float pulse = pow(0.5 + 0.5 * sin((vU * uWraps - uTime * 0.04) * 6.28318), 10.0);
  vec3 col = palette(vU + uHue, uLight);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (0.048 + pulse * 0.14) * mix(1.0, 0.72, uLight);
  gl_FragColor = vec4(col * (mix(0.86, 0.92, uLight) + pulse * 0.45), a);
}`;

const TUBE_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  vU = uv.x;
  float wave = sin(uv.x * 37.6991 - uTime * 1.15) * 0.015 + cos(uv.y * 12.5663 + uTime * 0.78) * 0.009;
  vec3 displaced = position + normal * wave;
  vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = -mv.xyz;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const SHELL_FRAG = /* glsl */ `
${PALETTE_GLSL}
${IRIDESCENT_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uHue;
uniform float uWraps;
uniform float uLight;
uniform float uFogDensity;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vView);
  float ndv = abs(dot(N, V));
  float fres = pow(1.0 - ndv, 2.2);
  float glassBody = pow(ndv, 0.65) * 0.055;

  vec3 H1 = normalize(normalize(vec3(0.42, 0.80, 0.66)) + V);
  vec3 H2 = normalize(normalize(vec3(-0.62, -0.32, 0.58)) + V);
  float spec1 = pow(max(abs(dot(N, H1)), 0.0), 72.0) * 0.88;
  float spec2 = pow(max(abs(dot(N, H2)), 0.0), 28.0) * 0.42;

  float pulse = pow(0.5 + 0.5 * sin((vU * uWraps - uTime * 0.045) * 6.28318), 9.0);
  vec3 base = palette(vU + uHue, uLight);
  vec3 film = thinFilm(ndv, vU * 1.85 - uTime * 0.035 + uHue, uLight);
  vec3 chrome = mix(vec3(0.96, 0.99, 1.0), film, mix(0.45, 0.65, uLight));
  vec3 crystal = mix(mix(base, film, fres * 0.62), chrome, fres * 0.48 + spec1 * 0.82 + spec2 * 0.46);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (glassBody + fres * 0.68 + spec1 * 0.48 + spec2 * 0.24 + pulse * 0.16) * mix(1.0, 0.58, uLight);
  gl_FragColor = vec4(crystal * (0.94 + pulse * 0.54 * (1.0 - uLight * 0.42)), a);
}`;

const CORE_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uHue;
uniform float uWraps;
uniform float uLight;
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
  vec3 base = palette(vU + uHue, uLight);
  vec3 glow = mix(base, vec3(0.96, 0.99, 1.0), (0.36 + 0.40 * pulse) * (1.0 - uLight * 0.65));
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (0.34 + pulse * 0.36) * (0.45 + 0.55 * coreFacing) * mix(1.0, 0.55, uLight);
  gl_FragColor = vec4(glow, a);
}`;

const BEAD_VERT = /* glsl */ `
attribute float aScale;
attribute float aHue;
attribute float aSpeed;
attribute float aPhase;
uniform float uPx;
uniform float uTime;
uniform float uKnotScale;
uniform float uKind;
varying float vHue;
varying float vDepth;
void main() {
  vHue = aHue;
  float t = mod(uTime * aSpeed + aPhase, 1.0) * 6.2831853;
  vec3 posTrefoil = vec3(sin(t) + 2.0 * sin(2.0 * t), cos(t) - 2.0 * cos(2.0 * t), -sin(3.0 * t));
  vec3 posFig8 = vec3((2.0 + cos(2.0 * t)) * cos(3.0 * t), (2.0 + cos(2.0 * t)) * sin(3.0 * t), sin(4.0 * t));
  vec3 p = mix(posTrefoil, posFig8, uKind) * uKnotScale;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aScale * 155.0 / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const BEAD_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uHue;
uniform float uLight;
uniform float uFogDensity;
varying float vHue;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float core = smoothstep(0.34, 0.08, d);
  vec3 tint = palette(vHue + uHue, uLight);
  vec3 hi = mix(vec3(0.96, 0.99, 1.0), tint * 0.72, uLight);
  vec3 col = tint * halo * 0.85 + hi * core * 0.85;
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(col, (halo * 0.48 + core * 0.60) * uOpacity * fog * mix(1.0, 0.78, uLight));
}`;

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
    fogDensity = { value: 0.017 },
    light = { value: 0 },
  } = o;
  const radius = 0.28 * scale;
  const curve = new KnotCurve(fn, scale);
  const group = new THREE.Group();
  const isLight = light.value > 0.5;
  const blend = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: opacity },
    uHue: { value: hue },
    uWraps: { value: 2 },
    uLight: light,
    uFogDensity: fogDensity,
  };

  // --- crystal facet lattice ---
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
  group.add(
    new THREE.LineSegments(
      lattice,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: LATTICE_VERT,
        fragmentShader: LATTICE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: blend,
      })
    )
  );

  // --- optical Fresnel shell ---
  group.add(
    new THREE.Mesh(
      tube,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: TUBE_VERT,
        fragmentShader: SHELL_FRAG,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: blend,
      })
    )
  );

  // --- inner waveguide filament ---
  const coreGeo = new THREE.TubeGeometry(curve, segments, radius * 0.16, 6, true);
  group.add(
    new THREE.Mesh(
      coreGeo,
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: TUBE_VERT,
        fragmentShader: CORE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: blend,
      })
    )
  );

  // --- GPU-evaluated light beads ---
  const beadPositions = new Float32Array(beads * 3);
  const beadScale = new Float32Array(beads);
  const beadHue = new Float32Array(beads);
  const beadSpeed = new Float32Array(beads);
  const beadPhase = new Float32Array(beads);
  for (let k = 0; k < beads; k++) {
    beadSpeed[k] = 0.006 + (k % 5) * 0.002;
    beadPhase[k] = k / Math.max(1, beads);
    beadScale[k] = 0.72 + (k % 4) * 0.18;
    beadHue[k] = k / Math.max(1, beads);
  }
  const beadGeo = new THREE.BufferGeometry();
  beadGeo.setAttribute('position', new THREE.BufferAttribute(beadPositions, 3));
  beadGeo.setAttribute('aScale', new THREE.BufferAttribute(beadScale, 1));
  beadGeo.setAttribute('aHue', new THREE.BufferAttribute(beadHue, 1));
  beadGeo.setAttribute('aSpeed', new THREE.BufferAttribute(beadSpeed, 1));
  beadGeo.setAttribute('aPhase', new THREE.BufferAttribute(beadPhase, 1));

  const beadPoints = new THREE.Points(
    beadGeo,
    new THREE.ShaderMaterial({
      uniforms: {
        uPx: px,
        uTime: uniforms.uTime,
        uOpacity: uniforms.uOpacity,
        uHue: uniforms.uHue,
        uLight: light,
        uFogDensity: fogDensity,
        uKnotScale: { value: scale },
        uKind: { value: fn === figureEight ? 1.0 : 0.0 },
      },
      vertexShader: BEAD_VERT,
      fragmentShader: BEAD_FRAG,
      transparent: true,
      depthWrite: false,
      blending: blend,
    })
  );
  beadPoints.frustumCulled = false;
  group.add(beadPoints);

  function update(time) {
    uniforms.uTime.value = time;
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
  }

  function setLightMode(lightOn) {
    const b = lightOn ? THREE.NormalBlending : THREE.AdditiveBlending;
    group.traverse((m) => {
      if (m.material && m.material.blending !== b) {
        m.material.blending = b;
        m.material.needsUpdate = true;
      }
    });
  }

  function dispose() {
    [lattice, tube, coreGeo, beadGeo].forEach((g) => g.dispose());
    group.traverse((m) => m.material && m.material.dispose());
  }

  return { group, update, setOpacity, setLightMode, dispose };
}
