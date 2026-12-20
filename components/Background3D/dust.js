/**
 * Ambient "dust": a sparse, subtle volume of slowly drifting, twinkling motes
 * spanning the scroll range for depth and parallax on a pure black canvas.
 */
import * as THREE from 'three';
import { SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';

const VERT = /* glsl */ `
attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;
uniform float uTime;
uniform float uPx;
uniform float uVelocity;
varying vec3 vColor;
varying float vTw;
varying float vDepth;
varying float vViewZ;
void main() {
  vColor = aColor;
  float tw = 0.5 + 0.5 * sin(uTime * (0.16 + aSize * 0.10) + aPhase);
  vTw = 0.24 + 0.76 * tw;
  vec3 p = position;
  p.x += sin(uTime * 0.023 + aPhase) * 0.55;
  p.y += cos(uTime * 0.019 + aPhase * 1.7) * 0.45;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewZ = -mv.z;
  vDepth = smoothstep(50.0, 9.0, vViewZ);
  gl_PointSize = uPx * aSize * 62.0 / max(1.0, vViewZ);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uVelocity;
uniform float uFogDensity;
varying vec3 vColor;
varying float vTw;
varying float vDepth;
varying float vViewZ;
void main() {
  float fog = fogExp2Fade(vViewZ, uFogDensity);
  float a = softDisc(gl_PointCoord) * vTw * vDepth * fog * uOpacity;
  gl_FragColor = vec4(vColor, a);
}`;

export function createDust({
  count,
  yMin,
  yMax,
  px,
  velocity = { value: 0 },
  fogDensity = { value: 0.017 },
  opacity = 0.32,
}) {
  const rand = (a, b) => a + Math.random() * (b - a);
  const position = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  const color = new Float32Array(count * 3);
  const palette = [
    [0.98, 0.99, 1.00], // pure frosted white
    [0.82, 0.84, 0.88], // pearl silver
    [0.62, 0.65, 0.70], // smoked silver
    [0.45, 0.48, 0.54], // smoked translucent gray
  ];
  for (let i = 0; i < count; i++) {
    position.set([rand(-34, 34), rand(yMin, yMax), rand(-26, 5)], i * 3);
    phase[i] = rand(0, Math.PI * 2);
    size[i] = rand(0.38, 1.15);
    const c = palette[Math.floor(Math.random() * palette.length)];
    color.set(c, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const uniforms = {
    uTime: { value: 0 },
    uPx: px,
    uVelocity: velocity,
    uFogDensity: fogDensity,
    uOpacity: { value: opacity },
  };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  points.frustumCulled = false;

  return {
    points,
    update: (t) => (uniforms.uTime.value = t),
    setFraction: (f) => geo.setDrawRange(0, Math.floor(count * f)),
    dispose: () => {
      geo.dispose();
      points.material.dispose();
    },
  };
}
