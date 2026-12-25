/**
 * Graph-neural-network visual: multi-hop glowing message-passing clusters,
 * synchronized BFS activation waves, and smooth GPU pointer repulsion.
 *
 * All vertex animation runs on the GPU via a shared `displace()` kernel.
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
uniform float uVelocity;
uniform float uReveal;
uniform float uFogDensity;
uniform vec3 uMouse;
uniform float uMouseOn;
uniform float uPx;

float waveAt(float clusterNorm, float hopNorm) {
  float cycle = fract(uTime * 0.075 - clusterNorm);
  float d = abs(cycle - hopNorm);
  d = min(d, 1.0 - d);
  return exp(-(d * d) * 28.0);
}

float clusterIgnition(float clusterNorm) {
  return smoothstep(clusterNorm * 0.48, clusterNorm * 0.48 + 0.52, uReveal);
}

// Smooth C-infinity magnetic pointer displacement (vanishes smoothly at dist=0)
vec3 displace(vec3 p, float phase, out float glow) {
  vec3 d = p - uMouse;
  float dist = length(d);
  float radial = smoothstep(4.6, 0.0, dist);
  glow = radial * uMouseOn;
  vec3 breathe = vec3(
    sin(uTime * 0.16 + phase),
    cos(uTime * 0.14 + phase * 1.3),
    sin(uTime * 0.12 + phase * 0.7)
  ) * 0.16;
  vec3 push = (d / (dist + 0.65)) * (radial * radial * 1.65) * uMouseOn;
  return p + breathe + push;
}
`;

const NODE_VERT = /* glsl */ `
${COMMON}
attribute float aPhase;
attribute float aSize;
attribute float aHue;
attribute float aCluster;
attribute float aHop;
varying float vHue;
varying float vGlow;
varying float vWave;
varying float vHub;
varying float vTw;
varying float vIg;
varying float vDepth;
void main() {
  float glow;
  vec3 p = displace(position, aPhase, glow);
  vGlow = glow;
  vHue = aHue;
  vWave = waveAt(aCluster, aHop * 0.24 + 0.08);
  vHub = 1.0 - step(0.1, aHop);
  vIg = clusterIgnition(aCluster);
  vTw = 0.78 + 0.22 * sin(uTime * 0.40 + aPhase * 3.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  float boost = 1.0 + glow * 0.68 + vWave * 0.48 + vHub * 0.25;
  gl_PointSize = uPx * aSize * boost * 205.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const NODE_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vHue;
varying float vGlow;
varying float vWave;
varying float vHub;
varying float vTw;
varying float vIg;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float ring = exp(-pow((d - 0.56) * 5.0, 2.0)) * (0.24 * vHub + 0.42 * vWave);
  float core = smoothstep(0.38, 0.14, d);
  vec3 col = palette(vHue, uLight);
  vec3 hi = mix(vec3(0.95, 0.98, 1.0), col * 0.72, uLight);
  float energy = (0.74 + vGlow * 0.85 + vWave * 0.82) * mix(0.45, 1.0, vIg);
  vec3 c = col * energy * (halo + ring * 0.75) + hi * core * (0.80 + vWave * 0.36) * mix(0.5, 1.0, vIg);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(c, (halo * 0.68 + ring * 0.44 + core * 0.86) * uOpacity * vTw * fog * mix(1.0, 0.82, uLight));
}`;

const EDGE_VERT = /* glsl */ `
${COMMON}
attribute float aPhase;
attribute float aHue;
attribute float aCluster;
attribute float aHop;
varying float vHue;
varying float vGlow;
varying float vWave;
varying float vIg;
varying float vDepth;
void main() {
  float glow;
  vec3 p = displace(position, aPhase, glow);
  vGlow = glow;
  vHue = aHue;
  vWave = waveAt(aCluster, aHop * 0.24 + 0.16);
  vIg = clusterIgnition(aCluster);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const EDGE_FRAG = /* glsl */ `
${PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vHue;
varying float vGlow;
varying float vWave;
varying float vIg;
varying float vDepth;
void main() {
  vec3 col = palette(vHue, uLight);
  float e = (0.82 + vGlow * 0.95 + vWave * 0.92) * mix(0.48, 1.0, vIg) * mix(1.0, 0.92, uLight);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (0.24 + vGlow * 0.36 + vWave * 0.32) * mix(0.52, 1.0, vIg) * mix(1.0, 0.68, uLight);
  gl_FragColor = vec4(col * e, a);
}`;

const HUB_VERT = /* glsl */ `
${COMMON}
attribute float aPhase;
attribute float aHue;
attribute float aCluster;
varying float vHue;
varying float vWave;
varying float vGlow;
varying float vIg;
varying float vDepth;
void main() {
  float glow;
  vec3 p = displace(position, aPhase, glow);
  vGlow = glow;
  vHue = aHue;
  vWave = waveAt(aCluster, 0.08);
  vIg = clusterIgnition(aCluster);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * (2.5 + vWave * 0.78) * 250.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const HUB_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uTime;
uniform float uLight;
uniform float uFogDensity;
varying float vHue;
varying float vWave;
varying float vGlow;
varying float vIg;
varying float vDepth;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv) * 2.0;
  float aura = softDisc(gl_PointCoord);
  float ring1 = exp(-pow((d - 0.48) * 10.0, 2.0));
  float ring2 = exp(-pow((d - 0.78) * 12.0, 2.0));
  float sweep = 0.72 + 0.28 * sin(atan(uv.y, uv.x) * 2.0 - uTime * 0.26);
  vec3 base = palette(vHue, uLight);
  vec3 col = mix(base, vec3(0.95, 0.98, 1.0), (0.28 + vWave * 0.28) * (1.0 - uLight * 0.72));
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * vIg * fog * (aura * 0.16 + (ring1 * 0.20 + ring2 * 0.10) * sweep) * (0.72 + vWave * 0.55 + vGlow * 0.45) * mix(1.0, 0.65, uLight);
  gl_FragColor = vec4(col * (1.0 + vWave * 0.42), a);
}`;

const MSG_VERT = /* glsl */ `
${COMMON}
attribute vec3 aA;
attribute vec3 aB;
attribute float aPhA;
attribute float aPhB;
attribute float aSpeed;
attribute float aOff;
attribute float aHue;
attribute float aCluster;
attribute float aHop;
varying float vHue;
varying float vFade;
varying float vWave;
varying float vIg;
varying float vDepth;
void main() {
  float gA; float gB;
  vec3 a = displace(aA, aPhA, gA);
  vec3 b = displace(aB, aPhB, gB);
  float cycle = fract(uTime * 0.075 - aCluster);
  float hopStart = aHop * 0.24 + 0.04;
  float t = fract((cycle - hopStart) / 0.26 + aOff * 0.22);
  float e = t * t * (3.0 - 2.0 * t);
  vec3 p = mix(a, b, e);
  vFade = sin(t * 3.14159265);
  vWave = waveAt(aCluster, hopStart + t * 0.24);
  vHue = aHue;
  vIg = clusterIgnition(aCluster);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * (0.58 + vFade * 0.62 + vWave * 0.44) * 152.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const MSG_FRAG = /* glsl */ `
${PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uLight;
uniform float uFogDensity;
varying float vHue;
varying float vFade;
varying float vWave;
varying float vIg;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float core = smoothstep(0.35, 0.08, d);
  vec3 base = palette(vHue, uLight);
  vec3 col = mix(base, vec3(0.96, 0.99, 1.0), (0.45 + vWave * 0.25) * (1.0 - uLight * 0.70));
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(col, (halo * 0.68 + core * 0.58) * vFade * uOpacity * vIg * fog * (0.62 + vWave * 0.54) * mix(1.0, 0.78, uLight));
}`;

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

/**
 * @param {object} o
 * @param {number} o.nodes node count
 * @param {number} o.particles message particles
 * @param {number} o.opacity
 * @param {{value:number}} o.px shared pixel-ratio uniform
 */
export function createGNN({
  nodes: N,
  particles: P,
  opacity = 1,
  px,
  velocity = { value: 0 },
  fogDensity = { value: 0.017 },
  light = { value: 0 },
}) {
  const rand = mulberry32(20260218);
  const gauss = () =>
    Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());

  // --- node layout: 5 organically tilted 3D message-passing clusters ---
  const C = 5;
  const centers = [];
  for (let c = 0; c < C; c++) {
    const th = (c / C) * Math.PI * 2 + 0.35;
    centers.push(
      new THREE.Vector3(
        Math.cos(th) * 4.55,
        Math.sin(th) * 3.35,
        Math.sin(th * 2.0 + 0.5) * 1.9 + (rand() - 0.5) * 1.4
      )
    );
  }
  const pos = [];
  const cluster = [];
  for (let i = 0; i < N; i++) {
    const c = i % C;
    cluster.push(c);
    pos.push(
      new THREE.Vector3(
        centers[c].x + gauss() * 1.35,
        centers[c].y + gauss() * 1.15,
        centers[c].z + gauss() * 1.15
      )
    );
  }

  // --- edges: intra-cluster k-NN + cross-cluster bridge edges ---
  const edgeSet = new Set();
  const edges = [];
  const adj = Array.from({ length: N }, () => []);
  const addEdge = (a, b) => {
    if (a === b) return;
    const key = a < b ? a * N + b : b * N + a;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push([a, b]);
    adj[a].push(b);
    adj[b].push(a);
  };

  for (let i = 0; i < N; i++) {
    const d = pos
      .map((p, j) => [j, p.distanceToSquared(pos[i]) * (cluster[j] === cluster[i] ? 1.0 : 2.2)])
      .filter(([j]) => j !== i)
      .sort((x, y) => x[1] - y[1]);
    for (let k = 0; k < 3; k++) addEdge(i, d[k][0]);
  }
  // Guarantee clean inter-cluster bridges between adjacent clusters + long-range shortcuts
  for (let c = 0; c < C; c++) {
    const nextC = (c + 1) % C;
    const cNodes = [];
    const nNodes = [];
    for (let i = 0; i < N; i++) {
      if (cluster[i] === c) cNodes.push(i);
      else if (cluster[i] === nextC) nNodes.push(i);
    }
    const pairs = [];
    for (const a of cNodes) {
      for (const b of nNodes) pairs.push([a, b, pos[a].distanceToSquared(pos[b])]);
    }
    pairs.sort((x, y) => x[2] - y[2]);
    for (let b = 0; b < Math.min(3, pairs.length); b++) addEdge(pairs[b][0], pairs[b][1]);
  }
  for (let k = 0; k < Math.floor(N * 0.1); k++) {
    const a = Math.floor(rand() * N);
    const b = Math.floor(rand() * N);
    if (cluster[a] !== cluster[b] && pos[a].distanceToSquared(pos[b]) < 42) addEdge(a, b);
  }

  const degree = adj.map((nb) => nb.length);

  // --- Multi-hop BFS per cluster from its highest-degree hub ---
  const hop = new Array(N).fill(3);
  const clusterHubs = [];
  const directedMsgEdges = [];

  for (let c = 0; c < C; c++) {
    let best = -1;
    let bestDeg = -1;
    for (let i = 0; i < N; i++) {
      if (cluster[i] === c && degree[i] > bestDeg) {
        bestDeg = degree[i];
        best = i;
      }
    }
    clusterHubs.push(best);
    if (best < 0) continue;

    const visited = new Set([best]);
    const q = [[best, 0]];
    hop[best] = 0;
    while (q.length) {
      const [u, h] = q.shift();
      if (h >= 3) continue;
      for (const v of adj[u]) {
        if (cluster[v] !== c) continue;
        if (!visited.has(v)) {
          visited.add(v);
          hop[v] = h + 1;
          directedMsgEdges.push([u, v, c, h]);
          q.push([v, h + 1]);
        }
      }
    }
  }

  const hueOf = (i) => (cluster[i] / C) * 0.88 + 0.03;
  const clusterNorm = (c) => c / C;
  const phase = Array.from({ length: N }, () => rand() * Math.PI * 2);

  const uniforms = {
    uTime: { value: 0 },
    uVelocity: velocity,
    uReveal: { value: 1 },
    uLight: light,
    uFogDensity: fogDensity,
    uMouse: { value: new THREE.Vector3(999, 999, 999) },
    uMouseOn: { value: 0 },
    uPx: px,
    uOpacity: { value: opacity },
  };
  const group = new THREE.Group();
  const overlayOpts = {
    transparent: true,
    depthWrite: false,
    blending: light.value > 0.5 ? THREE.NormalBlending : THREE.AdditiveBlending,
  };

  // --- cluster hub constellation lightmap halos ---
  const validHubs = clusterHubs.filter((i) => i >= 0);
  const hPos = new Float32Array(validHubs.length * 3);
  const hPhase = new Float32Array(validHubs.length);
  const hHue = new Float32Array(validHubs.length);
  const hCluster = new Float32Array(validHubs.length);
  validHubs.forEach((idx, k) => {
    hPos.set([pos[idx].x, pos[idx].y, pos[idx].z], k * 3);
    hPhase[k] = phase[idx];
    hHue[k] = hueOf(idx);
    hCluster[k] = clusterNorm(cluster[idx]);
  });
  const hubGeo = new THREE.BufferGeometry();
  hubGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  hubGeo.setAttribute('aPhase', new THREE.BufferAttribute(hPhase, 1));
  hubGeo.setAttribute('aHue', new THREE.BufferAttribute(hHue, 1));
  hubGeo.setAttribute('aCluster', new THREE.BufferAttribute(hCluster, 1));
  const hubHalos = new THREE.Points(
    hubGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: HUB_VERT, fragmentShader: HUB_FRAG, ...overlayOpts })
  );
  hubHalos.frustumCulled = false;
  group.add(hubHalos);

  // --- nodes ---
  const np = new Float32Array(N * 3);
  const nPhase = new Float32Array(N);
  const nSize = new Float32Array(N);
  const nHue = new Float32Array(N);
  const nCluster = new Float32Array(N);
  const nHop = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    np.set([pos[i].x, pos[i].y, pos[i].z], i * 3);
    nPhase[i] = phase[i];
    nSize[i] = (hop[i] === 0 ? 0.92 : 0.48) + Math.min(degree[i], 8) * 0.085;
    nHue[i] = hueOf(i);
    nCluster[i] = clusterNorm(cluster[i]);
    nHop[i] = hop[i];
  }
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(np, 3));
  nodeGeo.setAttribute('aPhase', new THREE.BufferAttribute(nPhase, 1));
  nodeGeo.setAttribute('aSize', new THREE.BufferAttribute(nSize, 1));
  nodeGeo.setAttribute('aHue', new THREE.BufferAttribute(nHue, 1));
  nodeGeo.setAttribute('aCluster', new THREE.BufferAttribute(nCluster, 1));
  nodeGeo.setAttribute('aHop', new THREE.BufferAttribute(nHop, 1));
  const nodePoints = new THREE.Points(
    nodeGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: NODE_VERT, fragmentShader: NODE_FRAG, ...overlayOpts })
  );
  nodePoints.frustumCulled = false;
  group.add(nodePoints);

  // --- edges ---
  const E = edges.length;
  const ep = new Float32Array(E * 6);
  const ePhase = new Float32Array(E * 2);
  const eHue = new Float32Array(E * 2);
  const eCluster = new Float32Array(E * 2);
  const eHop = new Float32Array(E * 2);
  edges.forEach(([a, b], e) => {
    ep.set([pos[a].x, pos[a].y, pos[a].z, pos[b].x, pos[b].y, pos[b].z], e * 6);
    ePhase[e * 2] = phase[a];
    ePhase[e * 2 + 1] = phase[b];
    eHue[e * 2] = hueOf(a);
    eHue[e * 2 + 1] = hueOf(b);
    eCluster[e * 2] = clusterNorm(cluster[a]);
    eCluster[e * 2 + 1] = clusterNorm(cluster[b]);
    const hEdge = Math.min(hop[a], hop[b]);
    eHop[e * 2] = hEdge;
    eHop[e * 2 + 1] = hEdge;
  });
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  edgeGeo.setAttribute('aPhase', new THREE.BufferAttribute(ePhase, 1));
  edgeGeo.setAttribute('aHue', new THREE.BufferAttribute(eHue, 1));
  edgeGeo.setAttribute('aCluster', new THREE.BufferAttribute(eCluster, 1));
  edgeGeo.setAttribute('aHop', new THREE.BufferAttribute(eHop, 1));
  const edgeLines = new THREE.LineSegments(
    edgeGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: EDGE_VERT, fragmentShader: EDGE_FRAG, ...overlayOpts })
  );
  edgeLines.frustumCulled = false;
  group.add(edgeLines);

  // --- multi-hop message-passing particles ---
  const mA = new Float32Array(P * 3);
  const mB = new Float32Array(P * 3);
  const mPhA = new Float32Array(P);
  const mPhB = new Float32Array(P);
  const mSpeed = new Float32Array(P);
  const mOff = new Float32Array(P);
  const mHue = new Float32Array(P);
  const mCluster = new Float32Array(P);
  const mHop = new Float32Array(P);

  for (let k = 0; k < P; k++) {
    let a, b, c, h;
    if (directedMsgEdges.length > 0 && k < P * 0.8) {
      const pick = directedMsgEdges[k % directedMsgEdges.length];
      [a, b, c, h] = pick;
    } else {
      const edge = edges[Math.floor(rand() * E)];
      [a, b] = rand() < 0.5 ? edge : [edge[1], edge[0]];
      c = cluster[a];
      h = Math.min(2, hop[a]);
    }
    mA.set([pos[a].x, pos[a].y, pos[a].z], k * 3);
    mB.set([pos[b].x, pos[b].y, pos[b].z], k * 3);
    mPhA[k] = phase[a];
    mPhB[k] = phase[b];
    mSpeed[k] = 0.065 + rand() * 0.075;
    mOff[k] = rand();
    mHue[k] = hueOf(a);
    mCluster[k] = clusterNorm(c);
    mHop[k] = h;
  }

  const msgGeo = new THREE.BufferGeometry();
  msgGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P * 3), 3));
  msgGeo.setAttribute('aA', new THREE.BufferAttribute(mA, 3));
  msgGeo.setAttribute('aB', new THREE.BufferAttribute(mB, 3));
  msgGeo.setAttribute('aPhA', new THREE.BufferAttribute(mPhA, 1));
  msgGeo.setAttribute('aPhB', new THREE.BufferAttribute(mPhB, 1));
  msgGeo.setAttribute('aSpeed', new THREE.BufferAttribute(mSpeed, 1));
  msgGeo.setAttribute('aOff', new THREE.BufferAttribute(mOff, 1));
  msgGeo.setAttribute('aHue', new THREE.BufferAttribute(mHue, 1));
  msgGeo.setAttribute('aCluster', new THREE.BufferAttribute(mCluster, 1));
  msgGeo.setAttribute('aHop', new THREE.BufferAttribute(mHop, 1));
  const msgPoints = new THREE.Points(
    msgGeo,
    new THREE.ShaderMaterial({ uniforms, vertexShader: MSG_VERT, fragmentShader: MSG_FRAG, ...overlayOpts })
  );
  msgPoints.frustumCulled = false;
  group.add(msgPoints);

  // --- pointer → local space (zero per-frame allocations) ---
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
      if (uniforms.uMouseOn.value < 0.02) {
        uniforms.uMouse.value.copy(hit);
      }
      targetMouse.copy(hit);
    }
  }

  const topIndices = pos
    .map((p, i) => ({ i, y: p.y, p }))
    .sort((a, b) => b.y - a.y)
    .reduce((acc, item) => {
      if (acc.every((o) => o.p.distanceTo(item.p) > 1.75)) acc.push(item);
      return acc;
    }, [])
    .slice(0, 4)
    .sort((a, b) => a.p.x - b.p.x)
    .map((o) => o.i);

  const _d = new THREE.Vector3();
  /** Exact local position (matching GPU `displace()` kernel) for the 4 uppermost entry nodes. */
  function getInputAnchors(time, out) {
    const t = time;
    const mx = uniforms.uMouse.value;
    const mon = uniforms.uMouseOn.value;
    for (let k = 0; k < topIndices.length; k++) {
      const idx = topIndices[k];
      const p = pos[idx];
      const ph = phase[idx];
      const bx = Math.sin(t * 0.16 + ph) * 0.16;
      const by = Math.cos(t * 0.14 + ph * 1.3) * 0.16;
      const bz = Math.sin(t * 0.12 + ph * 0.7) * 0.16;
      _d.set(p.x - mx.x, p.y - mx.y, p.z - mx.z);
      const dist = _d.length();
      const s = Math.max(0, Math.min(1, (4.6 - dist) / 4.6));
      const radial = s * s * (3 - 2 * s);
      const push = (radial * radial * 1.65 * mon) / (dist + 0.65);
      out[k].set(p.x + bx + _d.x * push, p.y + by + _d.y * push, p.z + bz + _d.z * push);
    }
    return out;
  }

  function update(time, dt) {
    uniforms.uTime.value = time;
    const damp = Math.min(1, dt * 8.5);
    uniforms.uMouse.value.lerp(targetMouse, damp);
    uniforms.uMouseOn.value += (targetOn - uniforms.uMouseOn.value) * Math.min(1, dt * 4.5);
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
  }

  function setReveal(v) {
    uniforms.uReveal.value = Math.max(0, Math.min(1, v));
  }

  /** Adaptive quality: show only a fraction of the message particles. */
  function setParticleFraction(f) {
    msgGeo.setDrawRange(0, Math.max(0, Math.floor(P * f)));
  }

  function setLightMode(lightOn) {
    const b = lightOn ? THREE.NormalBlending : THREE.AdditiveBlending;
    [hubHalos, nodePoints, edgeLines, msgPoints].forEach((obj) => {
      if (obj.material.blending !== b) {
        obj.material.blending = b;
        obj.material.needsUpdate = true;
      }
    });
  }

  function dispose() {
    [hubGeo, nodeGeo, edgeGeo, msgGeo].forEach((g) => g.dispose());
    group.traverse((m) => m.material && m.material.dispose());
  }

  return { group, update, updatePointer, getInputAnchors, setOpacity, setReveal, setParticleFraction, setLightMode, dispose };
}
