/**
 * Ambient drifting depth motes across the scroll field, reactive to both dark
 * abyssal luminescence and light mineral-ink mode via `uLight`.
 */
import * as THREE from 'three';
import { PALETTE_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';

const VERT = /* glsl */ `
attribute float aPhase;
attribute float aSize;
attribute float aHue;
uniform float uTime;
uniform float uPx;
varying float vHue;
varying float vTw;
varying float vDepth;
varying float vViewZ;
void main() {
  vHue = aHue;
  float tw = 0.5 + 0.5 * sin(uTime * (0.16 + aSize * 0.10) + aPhase);
  vTw = 0.24 + 0.76 * tw;
  vec3 p = position;
  p.x += sin(uTime * 0.023 + aPhase) * 0.55;
  p.y += cos(uTime * 0.019 + aPhase * 1.7) * 0.45;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewZ = -mv.z;
  vDepth = smoothstep(50.0, 9.0, vViewZ);
  gl_PointSize = uPx * aSize * 60.0 / max(1.0, vViewZ);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uFogDensity;
uniform float uLight;
varying float vHue;
varying float vTw;
varying float vDepth;
varying float vViewZ;
void main() {
  float fog = fogExp2Fade(vViewZ, uFogDensity);
  vec3 col = palette(vHue, uLight);
  float a = softDisc(gl_PointCoord) * vTw * vDepth * fog * uOpacity * mix(1.0, 0.72, uLight);
  gl_FragColor = vec4(col, a);
}`;

export function createDust({
  count,
  yMin,
  yMax,
  px,
  fogDensity = { value: 0.017 },
  light = { value: 0 },
  opacity = 0.34,
}) {
  const rand = (a, b) => a + Math.random() * (b - a);
  const position = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  const hue = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    position.set([rand(-34, 34), rand(yMin, yMax), rand(-26, 5)], i * 3);
    phase[i] = rand(0, Math.PI * 2);
    size[i] = rand(0.38, 1.15);
    hue[i] = rand(0, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aHue', new THREE.BufferAttribute(hue, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPx: px,
      uFogDensity: fogDensity,
      uLight: light,
      uOpacity: { value: opacity },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: light.value > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return {
    points,
    update: (t) => (mat.uniforms.uTime.value = t),
    setFraction: (f) => geo.setDrawRange(0, Math.floor(count * f)),
    setLightMode(isLight) {
      const b = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      if (mat.blending !== b) {
        mat.blending = b;
        mat.needsUpdate = true;
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
