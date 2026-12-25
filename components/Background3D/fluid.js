/**
 * Real-time GPU Ping-Pong Curl Fluid Simulation + Caustic Refraction Backdrop.
 *
 * Combines:
 *   • Lusion / BlueYard pointer-driven viscous fluid wake & ripple waves
 *   • KOTA / Active Theory continuous domain-warped liquid bioluminescent gradients
 *   • Water caustics refraction & chromatic dispersion lines reacting to cursor motion
 *
 * Uses universal `UnsignedByteType` ping-pong render targets (works reliably across
 * WebGL2 desktop GPUs, iOS/Android mobile GPUs, and SwiftShader headless Chrome/Edge).
 */
import * as THREE from 'three';

const FULL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const SIM_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPrev;
uniform float uTime;
uniform float uDt;
uniform float uAspect;
uniform vec2 uPointer;      // normalized 0..1 screen coords
uniform vec2 uPointerVel;   // signed screen-space delta/sec
uniform float uPointerOn;
uniform float uScrollVel;   // smoothed vertical scroll momentum
varying vec2 vUv;

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)),
        dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
        dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec2 curlFlow(vec2 p, float t) {
  float eps = 0.025;
  float n1 = noise(p + vec2(0.0, eps) + t * 0.06);
  float n2 = noise(p - vec2(0.0, eps) + t * 0.06);
  float n3 = noise(p + vec2(eps, 0.0) - t * 0.05);
  float n4 = noise(p - vec2(eps, 0.0) - t * 0.05);
  return vec2((n1 - n2) / (2.0 * eps), -(n3 - n4) / (2.0 * eps));
}

void main() {
  vec2 texel = vec2(1.0 / 256.0);
  vec4 cur = texture2D(uPrev, vUv);
  vec2 vel = (cur.ba - 0.5) * 2.0;

  // Ambient autonomous abyssal curl + vertical scroll hydrodynamic shear
  vec2 aspectUv = vec2(vUv.x * uAspect, vUv.y);
  vec2 amb = curlFlow(aspectUv * 1.55, uTime) * 0.19 + vec2(0.0, clamp(uScrollVel, -0.5, 0.5) * 0.22);
  vec2 advVel = vel * 0.90 + amb;

  // Semi-Lagrangian backtrace + soft Laplacian blur for viscous liquid mercury feel
  vec2 backUv = clamp(vUv - advVel * uDt * 0.22, vec2(0.002), vec2(0.998));
  vec4 c0 = texture2D(uPrev, backUv);
  vec4 cL = texture2D(uPrev, backUv - vec2(texel.x, 0.0));
  vec4 cR = texture2D(uPrev, backUv + vec2(texel.x, 0.0));
  vec4 cD = texture2D(uPrev, backUv - vec2(0.0, texel.y));
  vec4 cU = texture2D(uPrev, backUv + vec2(0.0, texel.y));
  vec4 adv = mix(c0, 0.25 * (cL + cR + cD + cU), 0.36);

  float dyeA = adv.r * 0.964;
  float dyeB = adv.g * 0.964;
  vec2 nextVel = ((adv.ba - 0.5) * 2.0) * 0.938;

  // Whisper-subtle drifting dark silk waves across obsidian black
  float seedWave = noise(aspectUv * 1.95 + vec2(uTime * 0.045, -uTime * 0.036));
  float ringZone = smoothstep(0.32, 0.80, abs(seedWave));
  dyeA = max(dyeA, ringZone * 0.11);
  dyeB = max(dyeB, smoothstep(0.28, 0.78, abs(noise(aspectUv * 1.65 - uTime * 0.042))) * 0.11);

  // Interactive cursor fluid wake (asymptotic soft silk ribbon -> zero flat circles)
  if (uPointerOn > 0.01) {
    vec2 diff = (vUv - uPointer);
    diff.x *= uAspect;
    float d2 = dot(diff, diff);
    float speed = clamp(length(uPointerVel) * 0.28, 0.04, 0.78);
    float splat = exp(-d2 * 165.0) * (0.14 + speed * 0.28) * uPointerOn;
    float ringRipple = exp(-d2 * 78.0) * (0.5 + 0.5 * sin(sqrt(d2) * 38.0 - uTime * 5.8)) * 0.045 * uPointerOn;

    float addA = splat * (0.65 + 0.35 * sin(uTime * 1.0)) + ringRipple;
    float addB = splat * (0.65 + 0.35 * cos(uTime * 0.85)) + ringRipple * 0.85;
    dyeA = clamp(dyeA + addA * (1.0 - dyeA), 0.0, 0.85);
    dyeB = clamp(dyeB + addB * (1.0 - dyeB), 0.0, 0.85);

    vec2 push = clamp(uPointerVel * 0.30, vec2(-0.85), vec2(0.85));
    vec2 radial = d2 > 1e-5 ? normalize(diff) * 0.08 : vec2(0.0);
    nextVel = clamp(nextVel + (push + radial * 0.20) * exp(-d2 * 100.0) * uPointerOn, vec2(-1.0), vec2(1.0));
  }

  gl_FragColor = vec4(
    clamp(dyeA, 0.0, 1.0),
    clamp(dyeB, 0.0, 1.0),
    clamp(nextVel.x * 0.5 + 0.5, 0.0, 1.0),
    clamp(nextVel.y * 0.5 + 0.5, 0.0, 1.0)
  );
}`;

const DISPLAY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uFluid;
uniform float uTime;
uniform float uScroll;   // 0..1 continuous page scroll progress
uniform float uAspect;
uniform float uLight;    // 0 = deep dark abyss, 1 = crisp mineral paper
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

float causticPattern(vec2 p, float t) {
  vec2 uv1 = p * 2.8 + vec2(t * 0.07, -t * 0.05);
  vec2 uv2 = p * 3.4 - vec2(t * 0.06, t * 0.08);
  float w1 = abs(sin(uv1.x + sin(uv1.y * 1.4 + t * 0.35)));
  float w2 = abs(cos(uv2.y + cos(uv2.x * 1.3 - t * 0.30)));
  float web = 1.0 - min(w1, w2);
  return pow(clamp(web, 0.0, 1.0), 7.5);
}

void main() {
  vec2 eps = vec2(1.0 / 256.0);
  vec4 fC = texture2D(uFluid, vUv);
  float fR = texture2D(uFluid, vUv + vec2(eps.x, 0.0)).r;
  float fL = texture2D(uFluid, vUv - vec2(eps.x, 0.0)).r;
  float fU = texture2D(uFluid, vUv + vec2(0.0, eps.y)).g;
  float fD = texture2D(uFluid, vUv - vec2(0.0, eps.y)).g;

  // Fluid surface refraction normal -> bends liquid gradient & caustics like real glass/water
  vec2 grad = vec2(fR - fL, fU - fD) * 2.4;
  vec2 vel = (fC.ba - 0.5) * 2.0;
  vec2 warpedUv = vec2(vUv.x * uAspect, vUv.y - uScroll * 0.65) + grad * 0.12 + vel * 0.035;

  // Two-pass KOTA/ActiveTheory domain-warped liquid morphing field
  float q1 = fbm(warpedUv * 1.45 + vec2(uTime * 0.025, -uTime * 0.018));
  float q2 = fbm(warpedUv * 1.75 + vec2(q1 * 1.35 - uTime * 0.022, q1 * 0.95 + uTime * 0.026));
  float flow = fbm(warpedUv * 1.35 + vec2(q2 * 1.5, -q1 * 1.2));

  float dye = smoothstep(0.05, 0.85, fC.r * 0.58 + fC.g * 0.48);
  float caustics = causticPattern(warpedUv + grad * 0.28, uTime) * (0.18 + dye * 0.62);

  // Dark palette: PURE PITCH OBSIDIAN BLACK -> smoked charcoal -> brushed titanium silver caustics
  vec3 dBase = vec3(0.008, 0.008, 0.011);
  vec3 dSilk = vec3(0.022, 0.023, 0.027);
  vec3 dTitanium = vec3(0.068, 0.071, 0.080);
  vec3 dWarm = vec3(0.058, 0.055, 0.052);
  vec3 dGraphite = vec3(0.042, 0.044, 0.049);

  vec3 darkCol = mix(dBase, dSilk, smoothstep(0.24, 0.80, flow));
  darkCol = mix(darkCol, dWarm, smoothstep(0.46, 0.90, q2) * (0.45 + uScroll * 0.25));
  darkCol = mix(darkCol, dTitanium, smoothstep(0.44, 0.88, q1) * 0.36 + fC.r * 0.18);
  darkCol = mix(darkCol, dGraphite, fC.g * 0.18);
  // Crisp mercury-silver caustic filaments + pointer wake sheen
  vec3 dCausticCol = mix(vec3(0.86, 0.88, 0.92), vec3(0.96, 0.94, 0.90), q2);
  darkCol += dCausticCol * (caustics * 0.13 + dye * 0.075);

  // Preserve deep ink black behind left editorial typography
  float rightOpen = smoothstep(0.08, 0.72, vUv.x);
  darkCol *= mix(0.62, 1.0, rightOpen);

  // Light palette: Warm alabaster museum stone -> soft linen mist -> graphite caustics
  vec3 lBase = vec3(0.965, 0.964, 0.958);
  vec3 lMist = vec3(0.918, 0.920, 0.916);
  vec3 lStone = vec3(0.898, 0.892, 0.884);
  vec3 lSlate = vec3(0.875, 0.880, 0.888);

  vec3 lightCol = mix(lBase, lMist, smoothstep(0.25, 0.82, flow) * 0.75);
  lightCol = mix(lightCol, lStone, smoothstep(0.44, 0.86, q2) * 0.58);
  lightCol = mix(lightCol, lSlate, fC.g * 0.42);
  lightCol -= vec3(0.055, 0.056, 0.062) * (caustics * 0.28 + dye * 0.10);

  vec3 finalCol = mix(darkCol, lightCol, uLight);
  gl_FragColor = vec4(finalCol, 1.0);
}`;

export function createFluidSystem({ res = 256, light = { value: 0 } } = {}) {
  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const rtOpts = {
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
  };
  let rtA = new THREE.WebGLRenderTarget(res, res, rtOpts);
  let rtB = new THREE.WebGLRenderTarget(res, res, rtOpts);

  const simUniforms = {
    uPrev: { value: rtA.texture },
    uTime: { value: 0 },
    uDt: { value: 0.016 },
    uAspect: { value: 1.6 },
    uPointer: { value: new THREE.Vector2(0.5, 0.5) },
    uPointerVel: { value: new THREE.Vector2(0, 0) },
    uPointerOn: { value: 0 },
    uScrollVel: { value: 0 },
  };
  const simMat = new THREE.ShaderMaterial({
    uniforms: simUniforms,
    vertexShader: FULL_VERT,
    fragmentShader: SIM_FRAG,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  simScene.add(new THREE.Mesh(quadGeo, simMat));

  const displayUniforms = {
    uFluid: { value: rtB.texture },
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uAspect: { value: 1.6 },
    uLight: light,
  };
  const displayMat = new THREE.ShaderMaterial({
    uniforms: displayUniforms,
    vertexShader: FULL_VERT,
    fragmentShader: DISPLAY_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const displayMesh = new THREE.Mesh(quadGeo, displayMat);
  displayMesh.frustumCulled = false;
  displayMesh.renderOrder = -50;

  let prevX = 0.5;
  let prevY = 0.5;
  let hasPrev = false;

  function setPointer(normX, normY, active, dt) {
    // normX, normY in [0..1] bottom-left UV coords
    if (active) {
      if (!hasPrev) {
        prevX = normX;
        prevY = normY;
        hasPrev = true;
      }
      const invDt = 1 / Math.max(0.008, dt);
      simUniforms.uPointerVel.value.set((normX - prevX) * invDt, (normY - prevY) * invDt);
      simUniforms.uPointer.value.set(normX, normY);
      simUniforms.uPointerOn.value = 1;
      prevX = normX;
      prevY = normY;
    } else {
      hasPrev = false;
      simUniforms.uPointerOn.value *= 0.85;
      simUniforms.uPointerVel.value.multiplyScalar(0.8);
    }
  }

  function resize(w, h) {
    const aspect = w / Math.max(1, h);
    simUniforms.uAspect.value = aspect;
    displayUniforms.uAspect.value = aspect;
  }

  function step(renderer, time, dt, scrollNorm, scrollVel = 0) {
    simUniforms.uTime.value = time;
    simUniforms.uDt.value = dt;
    simUniforms.uPrev.value = rtA.texture;
    simUniforms.uScrollVel.value = scrollVel;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rtB);
    renderer.render(simScene, simCam);
    renderer.setRenderTarget(prevTarget);

    // Swap ping-pong buffers
    const tmp = rtA;
    rtA = rtB;
    rtB = tmp;

    displayUniforms.uFluid.value = rtA.texture;
    displayUniforms.uTime.value = time;
    displayUniforms.uScroll.value = scrollNorm;
  }

  function getTexture() {
    return rtA.texture;
  }

  function dispose() {
    rtA.dispose();
    rtB.dispose();
    quadGeo.dispose();
    simMat.dispose();
    displayMat.dispose();
  }

  return {
    displayMesh,
    setPointer,
    resize,
    step,
    getTexture,
    dispose,
  };
}
