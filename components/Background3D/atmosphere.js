/**
 * Cartier-inspired 3D volumetric museum room lighting & atmospheric haze pools.
 *
 * Renders soft, large-scale 3D radial/anisotropic room-light washes behind the
 * right-side exhibition chambers (frosted white -> pearl silver -> smoked gray),
 * melting cleanly to alpha = 0 before quad boundaries and masked in world-X so
 * the left reading column & #about portrait stay pure.
 */
import * as THREE from 'three';
import { FOG_EXP2_ALPHA_GLSL } from './shaders.js';

const VERT = /* glsl */ `
varying vec2 vUv;
varying float vWorldX;
varying float vDepth;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldX = wp.x;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uThemeScale;
uniform float uMinX;
uniform float uFogDensity;
uniform float uVelocity;
uniform float uSeed;
uniform float uAspect;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vUv;
varying float vWorldX;
varying float vDepth;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float angle = 0.28 + uSeed * 0.42 + sin(uTime * 0.028 + uSeed) * 0.06;
  float ca = cos(angle);
  float sa = sin(angle);
  vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  rp.x *= uAspect;

  float r = length(p);
  // Strict zero-alpha falloff strictly inside the quad perimeter (zero box artifacts)
  float edgeSafe = smoothstep(0.92, 0.06, r);
  float core = exp(-dot(rp, rp) * 2.75);
  float halo = exp(-dot(p, p) * 1.85) * 0.52;

  // Calm meditative volumetric caustic shimmer
  float drift = 0.87 + 0.13 * sin(p.x * 2.2 - uTime * 0.056 + uSeed) * cos(p.y * 1.9 + uTime * 0.045 - uSeed * 0.6);
  float blend = smoothstep(0.08, 0.88, clamp(length(rp) * 0.82, 0.0, 1.0));
  vec3 col = mix(uColorA, uColorB, blend);

  // World-space portrait & left reading zone guard
  float rightMask = smoothstep(uMinX - 0.6, uMinX + 3.2, vWorldX);
  float fog = fogExp2Fade(max(0.0, vDepth - 14.0), uFogDensity * 0.78);

  float alpha = (core + halo) * edgeSafe * drift * rightMask * fog
              * uOpacity * uThemeScale;
  gl_FragColor = vec4(col, alpha);
}`;

const POOL_SPECS = [
  // Chamber 0: Pure frosted white & pearl-silver gallery room light
  {
    colorA: [0.92, 0.94, 0.97],
    colorB: [0.58, 0.61, 0.67],
    opacity: 0.095,
    aspect: 0.88,
    seed: 0.3,
    size: [22, 18],
    z: -8.5,
  },
  // Transition 0 -> 1: Whisper-soft translucent pearl-smoke wash behind #about
  {
    colorA: [0.76, 0.78, 0.83],
    colorB: [0.46, 0.49, 0.55],
    opacity: 0.065,
    aspect: 0.76,
    seed: 1.4,
    size: [20, 18],
    z: -10.0,
  },
  // Chamber 1: Translucent silver-white mist around the Rossmann fold
  {
    colorA: [0.85, 0.87, 0.91],
    colorB: [0.52, 0.55, 0.61],
    opacity: 0.115,
    aspect: 0.92,
    seed: 2.5,
    size: [24, 19],
    z: -9.5,
  },
  // Transition 1 -> 2: Smoked silver atmospheric bridge wash
  {
    colorA: [0.70, 0.73, 0.78],
    colorB: [0.45, 0.48, 0.54],
    opacity: 0.075,
    aspect: 0.78,
    seed: 3.6,
    size: [20, 18],
    z: -10.2,
  },
  // Chamber 2: Frosted pearl-silver constellation aura behind GNN
  {
    colorA: [0.86, 0.88, 0.92],
    colorB: [0.54, 0.57, 0.63],
    opacity: 0.115,
    aspect: 0.90,
    seed: 4.7,
    size: [24, 19],
    z: -9.8,
  },
  // Soft oblique museum light curtain sweeping upper-right Chamber 0 -> 1
  {
    colorA: [0.96, 0.97, 1.00],
    colorB: [0.62, 0.65, 0.70],
    opacity: 0.052,
    aspect: 1.55,
    seed: 5.9,
    size: [24, 14],
    z: -6.8,
    rotZ: -0.46,
  },
  // Soft oblique light curtain sweeping Chamber 1 -> 2
  {
    colorA: [0.88, 0.90, 0.94],
    colorB: [0.52, 0.55, 0.61],
    opacity: 0.048,
    aspect: 1.52,
    seed: 7.1,
    size: [24, 14],
    z: -7.2,
    rotZ: 0.42,
  },
];

export function createAtmosphere({ velocity = { value: 0 }, fogDensity = { value: 0.017 } } = {}) {
  const group = new THREE.Group();
  const sharedGeo = new THREE.PlaneGeometry(1, 1);
  const sharedTime = { value: 0 };
  const sharedTheme = { value: 1.0 };
  const sharedMinX = { value: 0.2 };

  const pools = POOL_SPECS.map((spec) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedTime,
        uOpacity: { value: spec.opacity },
        uThemeScale: sharedTheme,
        uMinX: sharedMinX,
        uFogDensity: fogDensity,
        uVelocity: velocity,
        uSeed: { value: spec.seed },
        uAspect: { value: spec.aspect },
        uColorA: { value: new THREE.Color(...spec.colorA) },
        uColorB: { value: new THREE.Color(...spec.colorB) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(sharedGeo, mat);
    mesh.scale.set(spec.size[0], spec.size[1], 1);
    if (spec.rotZ) mesh.rotation.z = spec.rotZ;
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    group.add(mesh);
    return { mesh, mat, spec, basePos: new THREE.Vector3() };
  });

  function setLayout({ halfW, ys, isPortrait }) {
    sharedMinX.value = isPortrait ? halfW * 0.78 : 0.25;
    const xMain = isPortrait ? halfW * 1.12 : halfW * 0.56;
    const xBridge = isPortrait ? halfW * 1.18 : halfW * 0.60;
    const scaleMul = isPortrait ? 0.68 : 1.0;

    const yPositions = [
      ys[0] + 0.4,
      (ys[0] + ys[1]) * 0.5,
      ys[1] - 0.1,
      (ys[1] + ys[2]) * 0.5,
      ys[2] - 0.2,
      ys[0] * 0.72 + ys[1] * 0.28,
      ys[1] * 0.45 + ys[2] * 0.55,
    ];
    const xPositions = [xMain, xBridge, xMain, xBridge, xMain, xBridge + (isPortrait ? 0.4 : 1.2), xBridge];

    pools.forEach((p, idx) => {
      p.basePos.set(xPositions[idx], yPositions[idx], p.spec.z);
      p.mesh.position.copy(p.basePos);
      p.mesh.scale.set(p.spec.size[0] * scaleMul, p.spec.size[1] * scaleMul, 1);
    });
  }

  function setLightMode(isLight) {
    sharedTheme.value = isLight ? 0.30 : 1.0;
  }

  function update(time) {
    sharedTime.value = time;
    for (let i = 0; i < pools.length; i++) {
      const p = pools[i];
      p.mesh.position.x = p.basePos.x + Math.sin(time * 0.038 + p.spec.seed) * 0.42;
      p.mesh.position.y = p.basePos.y + Math.cos(time * 0.031 + p.spec.seed * 1.3) * 0.36;
    }
  }

  function dispose() {
    sharedGeo.dispose();
    pools.forEach((p) => p.mat.dispose());
  }

  return { group, setLayout, setLightMode, update, dispose };
}
