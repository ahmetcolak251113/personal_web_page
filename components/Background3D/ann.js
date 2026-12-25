/**
 * Deep Artificial Neural Network (ANN) 3D Scene — Station 3.
 *
 * Monumental multi-layer architecture (`[7, 11, 14, 9, 5]` neurons across 5 tilted planes):
 *   • Crystalline tensor layer perimeter frames
 *   • Smooth arched synaptic tensor edges + skip-residual arcs across non-adjacent layers
 *   • Bidirectional forward-pass (cyan -> teal) and gradient-echo (indigo) synaptic particles
 *   • GPU cursor repulsion & scroll-triggered layer ignition via `uReveal`
 */
import * as THREE from 'three';
import { PALETTE_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMMON = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform float uFogDensity;
uniform vec3 uMouse;
uniform float uMouseOn;
uniform float uPx;

float forwardPulse(float layerNorm) {
  float wave = fract(uTime * 0.14);
  float d = abs(wave - layerNorm);
  d = min(d, 1.0 - d);
  return exp(-(d * d) * 18.0);
}

float backPulse(float layerNorm) {
  float wave = fract(-uTime * 0.095 + 0.45);
  float d = abs(wave - layerNorm);
  d = min(d, 1.0 - d);
  return exp(-(d * d) * 22.0) * 0.65;
}

float layerIgnition(float layerNorm) {
  return smoothstep(layerNorm * 0.38, layerNorm * 0.38 + 0.42, uReveal);
}

vec3 displace(vec3 p, float phase, out float glow) {
  vec3 d = p - uMouse;
  float dist = length(d);
  float radial = smoothstep(4.2, 0.0, dist);
  glow = radial * uMouseOn;
  vec3 flow = vec3(
    sin(uTime * 0.22 + phase + p.y * 0.4),
    cos(uTime * 0.18 + phase * 1.2 + p.x * 0.35),
    sin(uTime * 0.16 + phase * 0.8)
  ) * 0.11;
  vec3 push = (d / (dist + 0.65)) * (radial * radial * 1.35) * uMouseOn;
  return p + flow + push;
}
`;

const FRAME_VERT = /* glsl */ `
${COMMON}
attribute float aLayer;
varying float vLayer;
varying float vIg;
varying float vDepth;
void main() {
  vLayer = aLayer;
  vIg = layerIgnition(aLayer);
  float g;
  vec3 p = displace(position, aLayer * 3.14, g);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAME_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vLayer;
varying float vIg;
varying float vDepth;
float forwardPulse(float layerNorm) {
  float wave = fract(uTime * 0.14);
  float d = abs(wave - layerNorm);
  d = min(d, 1.0 - d);
  return exp(-(d * d) * 18.0);
}
void main() {
  float pulse = forwardPulse(vLayer);
  vec3 col = palette(vLayer * 0.85, uLight);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * vIg * fog * (0.20 + pulse * 0.32) * mix(1.0, 0.78, uLight);
  gl_FragColor = vec4(col, a);
}`;

const NEURON_VERT = /* glsl */ `
${COMMON}
attribute float aLayer;
attribute float aPhase;
attribute float aSize;
varying float vLayer;
varying float vGlow;
varying float vPulse;
varying float vIg;
varying float vDepth;
void main() {
  vLayer = aLayer;
  vIg = layerIgnition(aLayer);
  vPulse = forwardPulse(aLayer) + backPulse(aLayer) * 0.7;
  float glow;
  vec3 p = displace(position, aPhase, glow);
  vGlow = glow;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aSize * (1.0 + vGlow * 0.65 + vPulse * 0.45) * 230.0 / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const NEURON_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vLayer;
varying float vGlow;
varying float vPulse;
varying float vIg;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float ring = exp(-pow((d - 0.58) * 6.0, 2.0)) * (0.28 + vPulse * 0.55);
  float core = smoothstep(0.36, 0.10, d);
  vec3 base = palette(vLayer * 0.85, uLight);
  vec3 hi = mix(vec3(0.96, 0.99, 1.0), base * 0.72, uLight);
  vec3 col = base * (halo + ring * 0.85) * (0.85 + vPulse * 0.75 + vGlow * 0.7) + hi * core * (0.9 + vPulse * 0.4);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = (halo * 0.62 + ring * 0.45 + core * 0.88) * uOpacity * vIg * fog * mix(1.0, 0.82, uLight);
  gl_FragColor = vec4(col, a);
}`;

const SYNAPSE_VERT = /* glsl */ `
${COMMON}
attribute float aLayer;
attribute float aPhase;
attribute float aResidual;
varying float vLayer;
varying float vGlow;
varying float vPulse;
varying float vResidual;
varying float vIg;
varying float vDepth;
void main() {
  vLayer = aLayer;
  vResidual = aResidual;
  vIg = layerIgnition(aLayer);
  vPulse = forwardPulse(aLayer) + backPulse(aLayer);
  float glow;
  vec3 p = displace(position, aPhase, glow);
  vGlow = glow;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const SYNAPSE_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vLayer;
varying float vGlow;
varying float vPulse;
varying float vResidual;
varying float vIg;
varying float vDepth;
void main() {
  vec3 col = palette(vLayer * 0.85 + vResidual * 0.35, uLight);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float strength = mix(0.22, 0.34, vResidual) + vGlow * 0.34 + vPulse * 0.38;
  float a = uOpacity * vIg * fog * strength * mix(1.0, 0.68, uLight);
  gl_FragColor = vec4(col * (0.85 + vPulse * 0.55 + vGlow * 0.7), a);
}`;

const SIGNAL_VERT = /* glsl */ `
${COMMON}
attribute vec3 aA;
attribute vec3 aB;
attribute float aPhA;
attribute float aPhB;
attribute float aLA;
attribute float aLB;
attribute float aSpeed;
attribute float aOff;
attribute float aDir;
varying float vHue;
varying float vFade;
varying float vDepth;
void main() {
  float gA; float gB;
  vec3 a = displace(aA, aPhA, gA);
  vec3 b = displace(aB, aPhB, gB);
  float t = fract(uTime * aSpeed + aOff);
  float u = mix(t, 1.0 - t, aDir);
  float e = u * u * (3.0 - 2.0 * u);
  vec3 mid = (a + b) * 0.5 + vec3(0.0, sin(aPhA + aPhB) * 0.32, cos(aPhA) * 0.25);
  vec3 p = (1.0 - e) * (1.0 - e) * a + 2.0 * (1.0 - e) * e * mid + e * e * b;
  vFade = sin(u * 3.14159265) * layerIgnition(mix(aLA, aLB, u));
  vHue = mix(aLA, aLB, u) * 0.85 + aDir * 0.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * (0.62 + vFade * 0.68) * 145.0 / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const SIGNAL_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vHue;
varying float vFade;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float core = smoothstep(0.35, 0.08, d);
  vec3 col = mix(palette(vHue, uLight), vec3(0.96, 0.99, 1.0), 0.45 * (1.0 - uLight * 0.72));
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(col, (halo * 0.65 + core * 0.55) * vFade * uOpacity * fog * mix(1.0, 0.78, uLight));
}`;

export function createANN({
  layers = [7, 11, 14, 9, 5],
  particles = 140,
  opacity = 1,
  px,
  fogDensity = { value: 0.015 },
  light = { value: 0 },
}) {
  const rand = mulberry32(20261225);
  const L = layers.length;
  const xSpan = 8.4;

  const nodes = []; // { pos, layer, layerNorm, phase, size }
  const layerNodeIds = [];
  const framePos = [];
  const frameLayer = [];

  for (let l = 0; l < L; l++) {
    const lNorm = l / Math.max(1, L - 1);
    const xBase = (lNorm - 0.5) * xSpan;
    const n = layers[l];
    const ids = [];
    const planeH = 2.1 + Math.sin(lNorm * Math.PI) * 1.65;
    const planeZ = 1.65 + Math.sin(lNorm * Math.PI) * 1.25;

    // Crystalline perimeter slab frame around each neural layer
    const c = [
      [xBase, -planeH, -planeZ],
      [xBase, planeH, -planeZ],
      [xBase, planeH, planeZ],
      [xBase, -planeH, planeZ],
    ];
    for (let k = 0; k < 4; k++) {
      const a = c[k];
      const b = c[(k + 1) % 4];
      framePos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      frameLayer.push(lNorm, lNorm);
    }

    for (let j = 0; j < n; j++) {
      const rowNorm = n > 1 ? (j / (n - 1)) * 2 - 1 : 0;
      const angle = j * 2.39996 + l * 0.65; // golden angle arrangement within tilted layer slab
      const rScale = Math.sqrt((j + 0.5) / n);
      const y = rowNorm * planeH * 0.82 + Math.sin(angle) * 0.22;
      const z = Math.cos(angle) * planeZ * 0.85 * rScale;
      ids.push(nodes.length);
      nodes.push({
        pos: new THREE.Vector3(xBase + (rand() - 0.5) * 0.18, y, z),
        layer: l,
        layerNorm: lNorm,
        phase: rand() * Math.PI * 2,
        size: l === 0 || l === L - 1 ? 0.82 : 0.58 + rand() * 0.35,
      });
    }
    layerNodeIds.push(ids);
  }

  // Feed-forward sparse synaptic wiring + residual skip connections
  const edges = []; // [a, b, isResidual]
  for (let l = 0; l < L - 1; l++) {
    const src = layerNodeIds[l];
    const dst = layerNodeIds[l + 1];
    src.forEach((a, idxA) => {
      // Connect each neuron cleanly to 3 nearby-index / geometric targets in next layer
      const sorted = dst
        .map((b) => [b, Math.hypot(nodes[a].pos.y - nodes[b].pos.y, nodes[a].pos.z - nodes[b].pos.z)])
        .sort((x, y) => x[1] - y[1]);
      for (let k = 0; k < Math.min(3, sorted.length); k++) {
        edges.push([a, sorted[k][0], 0]);
      }
      // Guarantee every neuron in dst receives connections
      const bFallback = dst[idxA % dst.length];
      if (!sorted.slice(0, 3).some(([b]) => b === bFallback)) edges.push([a, bFallback, 0]);
    });
  }
  // Residual Transformer/ResNet skip connections (Layer 0->2, 1->3, 2->4)
  for (let l = 0; l < L - 2; l++) {
    const src = layerNodeIds[l];
    const dst = layerNodeIds[l + 2];
    for (let k = 0; k < Math.min(3, src.length, dst.length); k++) {
      edges.push([src[k * 2 % src.length], dst[(k * 2 + 1) % dst.length], 1]);
    }
  }

  const group = new THREE.Group();
  const overlayOpts = {
    transparent: true,
    depthWrite: false,
    blending: light.value > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending,
  };
  const uniforms = {
    uTime: { value: 0 },
    uReveal: { value: 1 },
    uLight: light,
    uFogDensity: fogDensity,
    uMouse: { value: new THREE.Vector3(999, 999, 999) },
    uMouseOn: { value: 0 },
    uPx: px,
    uOpacity: { value: opacity },
  };

  // 1. Crystalline layer frames
  const frameGeo = new THREE.BufferGeometry();
  frameGeo.setAttribute('position', new THREE.Float32BufferAttribute(framePos, 3));
  frameGeo.setAttribute('aLayer', new THREE.Float32BufferAttribute(frameLayer, 1));
  const frameLines = new THREE.LineSegments(
    frameGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: FRAME_VERT, fragmentShader: FRAME_FRAG, ...overlayOpts })
  );
  frameLines.frustumCulled = false;
  group.add(frameLines);

  // 2. Neuron points
  const N = nodes.length;
  const nPos = new Float32Array(N * 3);
  const nLayer = new Float32Array(N);
  const nPhase = new Float32Array(N);
  const nSize = new Float32Array(N);
  nodes.forEach((nd, i) => {
    nPos.set([nd.pos.x, nd.pos.y, nd.pos.z], i * 3);
    nLayer[i] = nd.layerNorm;
    nPhase[i] = nd.phase;
    nSize[i] = nd.size;
  });
  const neuronGeo = new THREE.BufferGeometry();
  neuronGeo.setAttribute('position', new THREE.BufferAttribute(nPos, 3));
  neuronGeo.setAttribute('aLayer', new THREE.BufferAttribute(nLayer, 1));
  neuronGeo.setAttribute('aPhase', new THREE.BufferAttribute(nPhase, 1));
  neuronGeo.setAttribute('aSize', new THREE.BufferAttribute(nSize, 1));
  const neuronPoints = new THREE.Points(
    neuronGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: NEURON_VERT, fragmentShader: NEURON_FRAG, ...overlayOpts })
  );
  neuronPoints.frustumCulled = false;
  group.add(neuronPoints);

  // 3. Synaptic curved tensor edges (6 segments per curved edge on GPU)
  const ARC_SEGS = 5;
  const ePos = [];
  const eLayer = [];
  const ePhase = [];
  const eRes = [];
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const evalQuad = (a, b, m, t, out) => {
    const it = 1 - t;
    return out.set(
      it * it * a.x + 2 * it * t * m.x + t * t * b.x,
      it * it * a.y + 2 * it * t * m.y + t * t * b.y,
      it * it * a.z + 2 * it * t * m.z + t * t * b.z
    );
  };

  edges.forEach(([ai, bi, res]) => {
    const a = nodes[ai];
    const b = nodes[bi];
    mid.addVectors(a.pos, b.pos).multiplyScalar(0.5);
    if (res) mid.y += (a.layer % 2 === 0 ? 1 : -1) * 0.95;
    else {
      mid.y += Math.sin(a.phase + b.phase) * 0.24;
      mid.z += Math.cos(a.phase) * 0.22;
    }
    evalQuad(a.pos, b.pos, mid, 0, tmpA);
    for (let s = 0; s < ARC_SEGS; s++) {
      const tNext = (s + 1) / ARC_SEGS;
      evalQuad(a.pos, b.pos, mid, tNext, tmpB);
      ePos.push(tmpA.x, tmpA.y, tmpA.z, tmpB.x, tmpB.y, tmpB.z);
      eLayer.push(a.layerNorm, b.layerNorm);
      ePhase.push(a.phase, b.phase);
      eRes.push(res, res);
      tmpA.copy(tmpB);
    }
  });

  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ePos, 3));
  edgeGeo.setAttribute('aLayer', new THREE.Float32BufferAttribute(eLayer, 1));
  edgeGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(ePhase, 1));
  edgeGeo.setAttribute('aResidual', new THREE.Float32BufferAttribute(eRes, 1));
  const edgeLines = new THREE.LineSegments(
    edgeGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: SYNAPSE_VERT, fragmentShader: SYNAPSE_FRAG, ...overlayOpts })
  );
  edgeLines.frustumCulled = false;
  group.add(edgeLines);

  // 4. Signal gradient particles gliding along synaptic arcs
  const sA = new Float32Array(particles * 3);
  const sB = new Float32Array(particles * 3);
  const sPhA = new Float32Array(particles);
  const sPhB = new Float32Array(particles);
  const sLA = new Float32Array(particles);
  const sLB = new Float32Array(particles);
  const sSpeed = new Float32Array(particles);
  const sOff = new Float32Array(particles);
  const sDir = new Float32Array(particles);

  for (let k = 0; k < particles; k++) {
    const [ai, bi] = edges[k % edges.length];
    const a = nodes[ai];
    const b = nodes[bi];
    sA.set([a.pos.x, a.pos.y, a.pos.z], k * 3);
    sB.set([b.pos.x, b.pos.y, b.pos.z], k * 3);
    sPhA[k] = a.phase;
    sPhB[k] = b.phase;
    sLA[k] = a.layerNorm;
    sLB[k] = b.layerNorm;
    sSpeed[k] = 0.10 + rand() * 0.12;
    sOff[k] = rand();
    sDir[k] = rand() < 0.72 ? 0.0 : 1.0; // forward pass + backprop gradient echoes
  }

  const sigGeo = new THREE.BufferGeometry();
  sigGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(particles * 3), 3));
  sigGeo.setAttribute('aA', new THREE.BufferAttribute(sA, 3));
  sigGeo.setAttribute('aB', new THREE.BufferAttribute(sB, 3));
  sigGeo.setAttribute('aPhA', new THREE.BufferAttribute(sPhA, 1));
  sigGeo.setAttribute('aPhB', new THREE.BufferAttribute(sPhB, 1));
  sigGeo.setAttribute('aLA', new THREE.BufferAttribute(sLA, 1));
  sigGeo.setAttribute('aLB', new THREE.BufferAttribute(sLB, 1));
  sigGeo.setAttribute('aSpeed', new THREE.BufferAttribute(sSpeed, 1));
  sigGeo.setAttribute('aOff', new THREE.BufferAttribute(sOff, 1));
  sigGeo.setAttribute('aDir', new THREE.BufferAttribute(sDir, 1));

  const sigPoints = new THREE.Points(
    sigGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: SIGNAL_VERT, fragmentShader: SIGNAL_FRAG, ...overlayOpts })
  );
  sigPoints.frustumCulled = false;
  group.add(sigPoints);

  // Pointer projection with idle cache guard
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane();
  const hit = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const targetMouse = new THREE.Vector3(999, 999, 999);
  const ndc = new THREE.Vector2();
  let targetOn = 0;
  let lastPtrX = 999;
  let lastPtrY = 999;

  function updatePointer(camera, pointerNdc, active) {
    targetOn = active ? 1 : 0;
    if (!active && Math.abs(pointerNdc.x - lastPtrX) < 0.002 && Math.abs(pointerNdc.y - lastPtrY) < 0.002) {
      return;
    }
    lastPtrX = pointerNdc.x;
    lastPtrY = pointerNdc.y;
    group.updateWorldMatrix(true, false);
    camera.getWorldDirection(camDir);
    origin.setFromMatrixPosition(group.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(camDir.negate(), origin);
    ndc.set(pointerNdc.x, pointerNdc.y);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit)) {
      group.worldToLocal(hit);
      if (uniforms.uMouseOn.value < 0.02) uniforms.uMouse.value.copy(hit);
      targetMouse.copy(hit);
    }
  }

  function update(time, dt) {
    uniforms.uTime.value = time;
    uniforms.uMouse.value.lerp(targetMouse, Math.min(1, dt * 8.0));
    uniforms.uMouseOn.value += (targetOn - uniforms.uMouseOn.value) * Math.min(1, dt * 4.5);
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
  }

  function setReveal(v) {
    uniforms.uReveal.value = Math.max(0, Math.min(1, v));
  }

  function setParticleFraction(f) {
    sigGeo.setDrawRange(0, Math.max(0, Math.floor(particles * f)));
  }

  function setLightMode(lightOn) {
    const b = lightOn ? THREE.NormalBlending : THREE.AdditiveBlending;
    [frameLines, neuronPoints, edgeLines, sigPoints].forEach((obj) => {
      if (obj.material.blending !== b) {
        obj.material.blending = b;
        obj.material.needsUpdate = true;
      }
    });
  }

  function dispose() {
    [frameGeo, neuronGeo, edgeGeo, sigGeo].forEach((g) => g.dispose());
    group.traverse((m) => m.material && m.material.dispose());
  }

  return { group, update, updatePointer, setOpacity, setReveal, setParticleFraction, setLightMode, dispose };
}
