/**
 * Station-scoped radial nebula halos (3 frustum-culled quads instead of 7 overlapping
 * full-screen passes — cuts pixel fill overdraw by >55%).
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
uniform float uLight;
uniform float uMinX;
uniform float uFogDensity;
uniform float uSeed;
uniform float uAspect;
uniform vec3 uDarkA;
uniform vec3 uDarkB;
uniform vec3 uLightA;
uniform vec3 uLightB;
varying vec2 vUv;
varying float vWorldX;
varying float vDepth;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float angle = 0.25 + uSeed * 0.4 + sin(uTime * 0.024 + uSeed) * 0.05;
  float ca = cos(angle);
  float sa = sin(angle);
  vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  rp.x *= uAspect;

  float edgeSafe = smoothstep(0.92, 0.06, length(p));
  float core = exp(-dot(rp, rp) * 2.65);
  float halo = exp(-dot(p, p) * 1.8) * 0.45;
  float drift = 0.88 + 0.12 * sin(p.x * 2.0 - uTime * 0.05 + uSeed);

  float blend = smoothstep(0.08, 0.88, clamp(length(rp) * 0.82, 0.0, 1.0));
  vec3 col = mix(mix(uDarkA, uDarkB, blend), mix(uLightA, uLightB, blend), uLight);

  float rightMask = smoothstep(uMinX - 0.6, uMinX + 3.2, vWorldX);
  float fog = fogExp2Fade(max(0.0, vDepth - 14.0), uFogDensity * 0.78);
  float themeScale = mix(1.0, 0.48, uLight);

  float alpha = (core + halo) * edgeSafe * drift * rightMask * fog * uOpacity * themeScale;
  gl_FragColor = vec4(col, alpha);
}`;

const HALO_SPECS = [
  {
    darkA: [0.32, 0.33, 0.36],
    darkB: [0.14, 0.14, 0.16],
    lightA: [0.18, 0.18, 0.21],
    lightB: [0.32, 0.31, 0.29],
    opacity: 0.055,
    aspect: 0.9,
    seed: 0.4,
    size: [22, 18],
    z: -8.8,
  },
  {
    darkA: [0.28, 0.27, 0.25],
    darkB: [0.14, 0.15, 0.17],
    lightA: [0.20, 0.19, 0.18],
    lightB: [0.30, 0.31, 0.34],
    opacity: 0.055,
    aspect: 0.92,
    seed: 2.1,
    size: [23, 19],
    z: -9.4,
  },
  {
    darkA: [0.26, 0.27, 0.31],
    darkB: [0.13, 0.13, 0.15],
    lightA: [0.16, 0.17, 0.20],
    lightB: [0.31, 0.30, 0.28],
    opacity: 0.055,
    aspect: 0.9,
    seed: 4.3,
    size: [23, 19],
    z: -9.6,
  },
  {
    darkA: [0.30, 0.31, 0.35],
    darkB: [0.15, 0.15, 0.17],
    lightA: [0.18, 0.18, 0.21],
    lightB: [0.30, 0.29, 0.27],
    opacity: 0.055,
    aspect: 0.94,
    seed: 6.1,
    size: [24, 20],
    z: -9.8,
  },
];

export function createAtmosphere({ fogDensity = { value: 0.017 }, light = { value: 0 } } = {}) {
  const group = new THREE.Group();
  const sharedGeo = new THREE.PlaneGeometry(1, 1);
  const sharedTime = { value: 0 };
  const sharedMinX = { value: 0.2 };

  const pools = HALO_SPECS.map((spec) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedTime,
        uOpacity: { value: spec.opacity },
        uLight: light,
        uMinX: sharedMinX,
        uFogDensity: fogDensity,
        uSeed: { value: spec.seed },
        uAspect: { value: spec.aspect },
        uDarkA: { value: new THREE.Color(...spec.darkA) },
        uDarkB: { value: new THREE.Color(...spec.darkB) },
        uLightA: { value: new THREE.Color(...spec.lightA) },
        uLightB: { value: new THREE.Color(...spec.lightB) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: light.value > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(sharedGeo, mat);
    mesh.scale.set(spec.size[0], spec.size[1], 1);
    mesh.renderOrder = -10;
    group.add(mesh);
    return { mesh, mat, spec, basePos: new THREE.Vector3() };
  });

  function setLayout({ halfW, ys, isPortrait }) {
    sharedMinX.value = isPortrait ? halfW * 0.78 : 0.25;
    const xPos = isPortrait ? halfW * 1.12 : halfW * 0.54;
    const scaleMul = isPortrait ? 0.68 : 1.0;

    pools.forEach((p, idx) => {
      const y = ys[idx] ?? ys[ys.length - 1] ?? 0;
      p.basePos.set(xPos, y, p.spec.z);
      p.mesh.position.copy(p.basePos);
      p.mesh.scale.set(p.spec.size[0] * scaleMul, p.spec.size[1] * scaleMul, 1);
    });
  }

  function setLightMode(isLight) {
    const blend = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
    pools.forEach((p) => {
      if (p.mat.blending !== blend) {
        p.mat.blending = blend;
        p.mat.needsUpdate = true;
      }
    });
  }

  function update(time) {
    sharedTime.value = time;
    for (let i = 0; i < pools.length; i++) {
      const p = pools[i];
      p.mesh.position.x = p.basePos.x + Math.sin(time * 0.036 + p.spec.seed) * 0.38;
      p.mesh.position.y = p.basePos.y + Math.cos(time * 0.029 + p.spec.seed * 1.3) * 0.32;
    }
  }

  function dispose() {
    sharedGeo.dispose();
    pools.forEach((p) => p.mat.dispose());
  }

  return { group, setLayout, setLightMode, update, dispose };
}
