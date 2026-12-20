/**
 * Publication-grade 3D macromolecular visualization:
 *   • Rossmann-inspired α/β domain (4 organically tilted α-helices flanking a
 *     5-strand right-handed twisted, saddle-curved antiparallel β-sheet with
 *     crisp 3D arrowhead termini)
 *   • Genuine 3D extruded chamfered-elliptical ribbon via continuous Bishop
 *     (parallel-transport) frames, welded smooth normals, dual specular +
 *     Fresnel rim shading, and an animated N→C backbone energy pulse
 *   • Canonical α-helix (i → i+4) & inter-strand β-sheet hydrogen-bond bridges
 *   • Active-pocket side chains (including planar aromatic rings), bound
 *     heterocyclic ligand scaffold, and glowing atomic nodes
 *   • Translucent Fresnel Cryo-EM molecular-surface envelope (Surface Nets)
 *     paired with a subtle electron-density micro-point halo
 */
import * as THREE from 'three';
import { BIO_PALETTE_GLSL, SOFT_POINT_FRAG, FOG_EXP2_ALPHA_GLSL } from './shaders.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ helpers
function basis(axis) {
  const a = axis.clone().normalize();
  const helper = Math.abs(a.y) < 0.88 ? V(0, 1, 0) : V(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(a, helper).normalize();
  const v = new THREE.Vector3().crossVectors(a, u).normalize();
  return { a, u, v };
}

function deterministicRand(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------- domain fold geometry
/**
 * Constructs a continuous N → C macromolecular fold:
 *   β1 (up) → β2 (down) → α1 (back-left, up) → β3 (down) → β4 (up)
 *   → α2 (front-left, down) → β5 (up) → α3 (front-right, down) → α4 (back-right, up)
 *
 * Returns control points plus residue metadata for H-bonds, side chains,
 * bound active-pocket ligand, and molecular surface generation.
 */
function buildProteinFold() {
  const ctrl = [];
  const helices = [];
  const strands = [];
  const sideChainAnchors = [];

  // Tilted local frame of the twisted β-sheet core
  const ex = V(0.93, 0.16, 0.33).normalize();
  const eyRaw = V(-0.14, 0.98, -0.14);
  const ey = eyRaw.clone().addScaledVector(ex, -eyRaw.dot(ex)).normalize();
  const en = new THREE.Vector3().crossVectors(ex, ey).normalize();

  const strandSpacing = 1.32;
  const strandHalfLen = 2.55;

  function sheetSurface(u, v) {
    const twist = 0.21 * u;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);
    const eyT = ey.clone().multiplyScalar(ct).addScaledVector(en, st);
    const enT = en.clone().multiplyScalar(ct).addScaledVector(ey, -st);
    const archN = -0.105 * u * u + 0.22 * (1 - v * v);
    return ex
      .clone()
      .multiplyScalar(u)
      .addScaledVector(eyT, v * strandHalfLen)
      .addScaledVector(enT, archN);
  }

  function sheetFrame(u, v) {
    const eps = 0.03;
    const p = sheetSurface(u, v);
    const du = sheetSurface(u + eps, v).sub(sheetSurface(u - eps, v)).divideScalar(2 * eps);
    const dv = sheetSurface(u, v + eps).sub(sheetSurface(u, v - eps)).divideScalar(2 * eps);
    const n = new THREE.Vector3().crossVectors(du, dv).normalize();
    return { p, du: du.normalize(), dv: dv.normalize(), n };
  }

  function sheetOffset(u, v, dn) {
    const f = sheetFrame(u, v);
    return f.p.clone().addScaledVector(f.n, dn);
  }

  const pushCoil = (pos) => {
    ctrl.push({ p: pos, hint: null, hw: 0.088, ht: 0.088, ss: 'C' });
  };

  function addLoop(points) {
    for (const p of points) pushCoil(p);
  }

  function addStrand(sIdx, dirSign) {
    const u = (sIdx - 2) * strandSpacing;
    const nRes = 11;
    const resPts = [];
    const resNormals = [];
    const resWidths = [];

    const vStart = dirSign > 0 ? -1 : 1;
    const vEnd = -vStart;

    // Straight tangent-aligned lead-in for crisp strand entry
    const f0 = sheetFrame(u, vStart);
    const dir0 = f0.dv.clone().multiplyScalar(dirSign).normalize();
    pushCoil(f0.p.clone().addScaledVector(dir0, -0.44));

    for (let k = 0; k < nRes; k++) {
      const f_param = k / (nRes - 1);
      const v = vStart + (vEnd - vStart) * f_param;
      const fr = sheetFrame(u, v);
      const dir = fr.dv.clone().multiplyScalar(dirSign).normalize();
      const wid = new THREE.Vector3().crossVectors(fr.n, dir).normalize();
      // Gentle β-pleat in body; keep arrowhead tip coplanar for crispness
      const pleat = k < nRes - 3 ? (k % 2 === 0 ? 1 : -1) * 0.055 : 0;
      const p = fr.p.clone().addScaledVector(fr.n, pleat);

      let hw = 0.42;
      let ht = 0.125;
      if (k === 0) {
        hw = 0.24;
        ht = 0.105;
      } else if (k === nRes - 4) {
        hw = 0.46;
        ht = 0.13;
      } else if (k === nRes - 3) {
        hw = 0.86; // crisp 3D arrowhead shoulder
        ht = 0.145;
      } else if (k === nRes - 2) {
        hw = 0.45;
        ht = 0.115;
      } else if (k === nRes - 1) {
        hw = 0.045; // sharp arrowhead apex
        ht = 0.068;
      }

      const idx = ctrl.length;
      ctrl.push({ p, hint: wid, hw, ht, ss: 'E' });
      resPts.push({ p, idx });
      resNormals.push(fr.n.clone());
      resWidths.push(wid.clone());
    }

    // Tangent-aligned exit so arrowhead stays symmetrical
    const f1 = sheetFrame(u, vEnd);
    const dir1 = f1.dv.clone().multiplyScalar(dirSign).normalize();
    pushCoil(f1.p.clone().addScaledVector(dir1, 0.42));

    strands.push({ sIdx, dirSign, resPts, resNormals, resWidths });
  }

  function addHelix(startPos, endPos, residues, phase, radius = 0.72) {
    const axis = endPos.clone().sub(startPos);
    const totalLen = axis.length();
    const { a, u, v } = basis(axis);
    const rise = totalLen / Math.max(1, residues - 1);
    const resPts = [];

    const posAt = (k) => {
      const th = phase + (k * TAU) / 3.6;
      return startPos
        .clone()
        .addScaledVector(a, rise * k)
        .addScaledVector(u, Math.cos(th) * radius)
        .addScaledVector(v, Math.sin(th) * radius);
    };

    // Tangent-aligned coil entry into helix
    const p0 = posAt(0);
    const p1 = posAt(0.5);
    const tIn = p1.clone().sub(p0).normalize();
    pushCoil(p0.clone().addScaledVector(tIn, -0.45));

    for (let k = 0; k < residues; k++) {
      const p = posAt(k);
      let hw = 0.45;
      let ht = 0.115;
      if (k === 0 || k === residues - 1) {
        hw = 0.21;
        ht = 0.098;
      } else if (k === 1 || k === residues - 2) {
        hw = 0.37;
        ht = 0.11;
      }
      const idx = ctrl.length;
      ctrl.push({ p, hint: a.clone(), hw, ht, ss: 'H' });
      resPts.push({ p, idx, radial: p.clone().sub(startPos.clone().addScaledVector(a, rise * k)).normalize() });
    }

    const pLast = posAt(residues - 1);
    const pPrev = posAt(residues - 1.5);
    const tOut = pLast.clone().sub(pPrev).normalize();
    pushCoil(pLast.clone().addScaledVector(tOut, 0.45));

    helices.push({ axis: a, startPos: startPos.clone(), rise, resPts });
  }

  // --- Construct continuous N → C architecture ---
  // 1. β1 (up)
  addStrand(0, +1);
  // Hairpin β1 → β2
  addLoop([sheetOffset(-1.98, +1.22, +0.26)]);
  // 2. β2 (down)
  addStrand(1, -1);
  // Loop β2 → α1 (back-left)
  addLoop([
    sheetOffset(-1.62, -1.28, -0.68),
    sheetOffset(-2.45, -1.30, -1.78),
  ]);
  // 3. α1 (back-left, up)
  addHelix(sheetOffset(-2.25, -0.92, -2.15), sheetOffset(-1.18, +0.92, -2.15), 15, 0.4, 0.72);
  // Loop α1 → β3
  addLoop([
    sheetOffset(-0.62, +1.34, -1.65),
    sheetOffset(-0.15, +1.30, -0.62),
  ]);
  // 4. β3 (down)
  addStrand(2, -1);
  // Hairpin β3 → β4
  addLoop([sheetOffset(+0.66, -1.24, -0.22)]);
  // 5. β4 (up)
  addStrand(3, +1);
  // Catalytic lid loop β4 → α2 (front-left) arching cleanly above the cleft
  addLoop([
    sheetOffset(+0.62, +1.42, +0.92),
    sheetOffset(-0.72, +1.52, +2.05),
    sheetOffset(-1.72, +1.30, +2.32),
  ]);
  // 6. α2 (front-left, down)
  addHelix(sheetOffset(-1.85, +0.90, +2.28), sheetOffset(-0.78, -0.92, +2.28), 15, 2.2, 0.72);
  // Loop α2 → β5 passing beneath the active cleft
  addLoop([
    sheetOffset(+0.32, -1.42, +1.92),
    sheetOffset(+1.88, -1.36, +0.92),
  ]);
  // 7. β5 (up)
  addStrand(4, +1);
  // Smooth arch β5 → α3 (front-right)
  addLoop([
    sheetOffset(+2.52, +1.36, +0.62),
    sheetOffset(+1.88, +1.48, +1.62),
    sheetOffset(+1.22, +1.32, +2.22),
  ]);
  // 8. α3 (front-right, down)
  addHelix(sheetOffset(+0.98, +0.90, +2.28), sheetOffset(+2.18, -0.90, +2.28), 15, 4.0, 0.72);
  // Wrap-around loop α3 → α4 (right flank front-to-back)
  addLoop([
    sheetOffset(+2.78, -1.28, +1.45),
    sheetOffset(+3.08, -1.28, -0.35),
    sheetOffset(+2.72, -1.20, -1.68),
  ]);
  // 9. α4 (back-right, up)
  addHelix(sheetOffset(+2.25, -0.86, -2.15), sheetOffset(+1.22, +0.92, -2.15), 14, 1.3, 0.7);

  // Fill missing hints for coil points via smooth neighbor interpolation
  for (let i = 0; i < ctrl.length; i++) {
    if (ctrl[i].hint) continue;
    let a = i - 1;
    while (a >= 0 && !ctrl[a].hint) a--;
    let b = i + 1;
    while (b < ctrl.length && !ctrl[b].hint) b++;
    const ha = a >= 0 ? ctrl[a].hint : ctrl[b].hint;
    const hb = b < ctrl.length ? ctrl[b].hint : ha;
    const t = a >= 0 && b < ctrl.length ? (i - a) / (b - a) : 0;
    ctrl[i].hint = ha.clone().lerp(hb, t).normalize();
  }

  // Center fold cleanly at (0, 0, 0)
  const center = new THREE.Vector3();
  for (const c of ctrl) center.add(c.p);
  center.divideScalar(ctrl.length);
  for (const c of ctrl) c.p.sub(center);

  const pocketCenter = sheetOffset(+0.10, +0.04, +1.28).sub(center);
  const pocketFaceNormal = sheetFrame(+0.10, +0.04).n;

  // Pick curated pocket-lining + outward side-chain anchors
  // Pocket aromatic residues (pointing into the active cleft)
  const pocketAromatics = [
    { pos: strands[1].resPts[5].p, u: strands[1].resPts[5].idx / (ctrl.length - 1), dir: pocketCenter.clone().sub(strands[1].resPts[5].p).normalize() },
    { pos: strands[2].resPts[5].p, u: strands[2].resPts[5].idx / (ctrl.length - 1), dir: pocketCenter.clone().sub(strands[2].resPts[5].p).normalize() },
    { pos: helices[1].resPts[6].p, u: helices[1].resPts[6].idx / (ctrl.length - 1), dir: pocketCenter.clone().sub(helices[1].resPts[6].p).normalize() },
    { pos: helices[2].resPts[6].p, u: helices[2].resPts[6].idx / (ctrl.length - 1), dir: pocketCenter.clone().sub(helices[2].resPts[6].p).normalize() },
  ];

  // Outward & cleft side-chain sticks
  helices.forEach((h, hIdx) => {
    for (let k = 2; k < h.resPts.length - 2; k += 4) {
      const r = h.resPts[k];
      sideChainAnchors.push({
        pos: r.p,
        dir: r.radial.clone(),
        u: r.idx / (ctrl.length - 1),
        forked: (hIdx + k) % 2 === 0,
      });
    }
  });
  strands.forEach((s, sIdx) => {
    for (let k = 2; k <= 7; k += 3) {
      const r = s.resPts[k];
      const sign = sIdx % 2 === 0 ? 1 : -1;
      sideChainAnchors.push({
        pos: r.p,
        dir: s.resNormals[k].clone().multiplyScalar(sign),
        u: r.idx / (ctrl.length - 1),
        forked: k === 5,
      });
    }
  });

  return {
    ctrl,
    helices,
    strands,
    pocketCenter,
    pocketFaceNormal,
    ex,
    ey,
    pocketAromatics,
    sideChainAnchors,
  };
}

// ------------------------------------------- 3D extruded ribbon (Bishop frame)
function buildExtrudedRibbon(ctrl, samples, radialSegs) {
  const M = ctrl.length;
  const curve = new THREE.CatmullRomCurve3(
    ctrl.map((c) => c.p),
    false,
    'centripetal'
  );

  const N = samples;
  const K = radialSegs;

  const pos = new Array(N);
  const tan = new Array(N);
  const ub = new Array(N);
  const vb = new Array(N);

  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    pos[i] = curve.getPoint(t);
    tan[i] = curve.getTangent(t).normalize();
  }

  // Parallel-transport (Bishop) frame along backbone
  {
    const helper = Math.abs(tan[0].y) < 0.88 ? V(0, 1, 0) : V(1, 0, 0);
    ub[0] = new THREE.Vector3().crossVectors(tan[0], helper).normalize();
    vb[0] = new THREE.Vector3().crossVectors(tan[0], ub[0]).normalize();
    const q = new THREE.Quaternion();
    for (let i = 1; i < N; i++) {
      q.setFromUnitVectors(tan[i - 1], tan[i]);
      const u = ub[i - 1].clone().applyQuaternion(q);
      u.addScaledVector(tan[i], -u.dot(tan[i])).normalize();
      ub[i] = u;
      vb[i] = new THREE.Vector3().crossVectors(tan[i], u).normalize();
    }
  }

  // Per-sample cross-section parameters & target Bishop angle
  const hwArr = new Float32Array(N);
  const htArr = new Float32Array(N);
  const ssMix = new Float32Array(N); // 0=coil, 0.5=helix, 1=strand
  const alphaArr = new Float32Array(N);
  const betaArr = new Float32Array(N);
  const isSS = new Uint8Array(N);
  const rawPhi = new Float32Array(N);

  const ssWeight = (ss) => (ss === 'H' ? 0.5 : ss === 'E' ? 1.0 : 0.0);
  const wProj = new THREE.Vector3();
  const hLerp = new THREE.Vector3();

  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const f = t * (M - 1);
    const i0 = Math.min(M - 1, Math.floor(f));
    const i1 = Math.min(M - 1, i0 + 1);
    const frac = f - i0;
    const c0 = ctrl[i0];
    const c1 = ctrl[i1];

    // Smooth Hermite interpolation across secondary-structure transitions
    const s = c0.ss !== c1.ss ? smoothstep(0, 1, frac) : frac;
    hwArr[i] = c0.hw + (c1.hw - c0.hw) * s;
    htArr[i] = c0.ht + (c1.ht - c0.ht) * s;
    ssMix[i] = ssWeight(c0.ss) + (ssWeight(c1.ss) - ssWeight(c0.ss)) * s;

    const helixFrac = (c0.ss === 'H' ? 1 - s : 0) + (c1.ss === 'H' ? s : 0);
    const strandFrac = (c0.ss === 'E' ? 1 - s : 0) + (c1.ss === 'E' ? s : 0);
    alphaArr[i] = 1.0 - helixFrac * 0.32 - strandFrac * 0.44; // 0.68 helix, 0.56 strand, 1.0 coil
    betaArr[i] = 1.0 - helixFrac * 0.16 - strandFrac * 0.28;  // 0.84 helix, 0.72 strand, 1.0 coil

    const activeSS = c0.ss !== 'C' || c1.ss !== 'C';
    isSS[i] = activeSS ? 1 : 0;

    if (activeSS) {
      hLerp.copy(c0.hint).lerp(c1.hint, s);
      wProj.copy(hLerp).addScaledVector(tan[i], -hLerp.dot(tan[i]));
      if (wProj.lengthSq() > 1e-6) {
        wProj.normalize();
        rawPhi[i] = Math.atan2(wProj.dot(vb[i]), wProj.dot(ub[i]));
      } else {
        isSS[i] = 0;
      }
    }
  }

  // Unwrap Bishop angle φ cleanly across SS blocks & smoothstep across coil gaps
  // Exploits 180° cross-section symmetry (x,y) <-> (-x,-y) to guarantee minimal twist (<= 90°)
  const phiArr = new Float32Array(N);
  let lastAngle = null;
  let i = 0;
  while (i < N) {
    if (!isSS[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < N && isSS[j]) j++;
    // Block [i .. j-1]
    if (lastAngle === null) {
      phiArr[i] = rawPhi[i];
    } else {
      // Choose multiple of π closest to lastAngle
      const diff = rawPhi[i] - lastAngle;
      const kPi = Math.round(diff / Math.PI);
      phiArr[i] = rawPhi[i] - kPi * Math.PI;
    }
    for (let k = i + 1; k < j; k++) {
      let d = rawPhi[k] - phiArr[k - 1];
      while (d > Math.PI * 0.5) d -= Math.PI;
      while (d < -Math.PI * 0.5) d += Math.PI;
      phiArr[k] = phiArr[k - 1] + d;
    }
    lastAngle = phiArr[j - 1];
    i = j;
  }

  // Fill coil gaps smoothly between consecutive SS endpoints
  i = 0;
  while (i < N) {
    if (isSS[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < N && !isSS[j]) j++;
    const aStart = i > 0 ? phiArr[i - 1] : j < N ? phiArr[j] : 0;
    const aEnd = j < N ? phiArr[j] : aStart;
    const span = j - i + 1;
    for (let k = i; k < j; k++) {
      const f = smoothstep(0, 1, (k - i + 1) / span);
      phiArr[k] = aStart + (aEnd - aStart) * f;
    }
    i = j;
  }

  // Extrude 3D chamfered cross-section vertices
  const ringStride = K + 1;
  const tubeVertCount = N * ringStride;
  const totalVerts = tubeVertCount + 2; // +2 for N & C end-cap centers
  const positions = new Float32Array(totalVerts * 3);
  const aU = new Float32Array(totalVerts);
  const aTheta = new Float32Array(totalVerts);
  const aSS = new Float32Array(totalVerts);
  const aEdge = new Float32Array(totalVerts);

  const W = new THREE.Vector3();
  const Nrm = new THREE.Vector3();
  const vp = new THREE.Vector3();

  for (let r = 0; r < N; r++) {
    const phi = phiArr[r];
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    W.copy(ub[r]).multiplyScalar(cp).addScaledVector(vb[r], sp).normalize();
    Nrm.crossVectors(tan[r], W).normalize();

    const hw = hwArr[r];
    const ht = htArr[r];
    const al = alphaArr[r];
    const be = betaArr[r];
    const uVal = r / (N - 1);

    for (let j = 0; j <= K; j++) {
      const th = (j / K) * TAU;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const cx = hw * Math.sign(c) * Math.pow(Math.abs(c), al);
      const cy = ht * Math.sign(s) * Math.pow(Math.abs(s), be);

      vp.copy(pos[r]).addScaledVector(W, cx).addScaledVector(Nrm, cy);
      const vIdx = r * ringStride + j;
      positions[vIdx * 3] = vp.x;
      positions[vIdx * 3 + 1] = vp.y;
      positions[vIdx * 3 + 2] = vp.z;
      aU[vIdx] = uVal;
      aTheta[vIdx] = j / K;
      aSS[vIdx] = ssMix[r];
      aEdge[vIdx] = Math.abs(c);
    }
  }

  // N-cap & C-cap center vertices
  const nCapIdx = tubeVertCount;
  const cCapIdx = tubeVertCount + 1;
  positions.set([pos[0].x, pos[0].y, pos[0].z], nCapIdx * 3);
  aU[nCapIdx] = 0;
  aTheta[nCapIdx] = 0;
  aSS[nCapIdx] = ssMix[0];
  aEdge[nCapIdx] = 0;
  positions.set([pos[N - 1].x, pos[N - 1].y, pos[N - 1].z], cCapIdx * 3);
  aU[cCapIdx] = 1;
  aTheta[cCapIdx] = 0;
  aSS[cCapIdx] = ssMix[N - 1];
  aEdge[cCapIdx] = 0;

  // Outward-facing indices for THREE.FrontSide
  const indices = [];
  for (let r = 0; r < N - 1; r++) {
    for (let j = 0; j < K; j++) {
      const a0 = r * ringStride + j;
      const a1 = r * ringStride + j + 1;
      const b0 = (r + 1) * ringStride + j;
      const b1 = (r + 1) * ringStride + j + 1;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }
  // N-terminus cap (outward normal = -T)
  for (let j = 0; j < K; j++) {
    indices.push(nCapIdx, j + 1, j);
  }
  // C-terminus cap (outward normal = +T)
  const lastRing = (N - 1) * ringStride;
  for (let j = 0; j < K; j++) {
    indices.push(cCapIdx, lastRing + j, lastRing + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  geo.setAttribute('aTheta', new THREE.BufferAttribute(aTheta, 1));
  geo.setAttribute('aSS', new THREE.BufferAttribute(aSS, 1));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(aEdge, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam normals (j = 0 and j = K) for seamless cylindrical shading
  const nAttr = geo.attributes.normal;
  for (let r = 0; r < N; r++) {
    const i0 = r * ringStride;
    const iK = r * ringStride + K;
    const nx = nAttr.getX(i0) + nAttr.getX(iK);
    const ny = nAttr.getY(i0) + nAttr.getY(iK);
    const nz = nAttr.getZ(i0) + nAttr.getZ(iK);
    const len = Math.hypot(nx, ny, nz) || 1;
    nAttr.setXYZ(i0, nx / len, ny / len, nz / len);
    nAttr.setXYZ(iK, nx / len, ny / len, nz / len);
  }
  nAttr.needsUpdate = true;

  return { geo, curve };
}

// ----------------------------------------- hydrogen bonds (i->i+4 & β-sheet)
function buildHydrogenBonds(fold) {
  const pos = [];
  const aU = [];
  const aFrac = [];
  const totalCtrl = fold.ctrl.length - 1;

  const addHBond = (pA, pB, uAvg, trim = 0.16) => {
    const a = pA.clone().lerp(pB, trim);
    const b = pB.clone().lerp(pA, trim);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    aU.push(uAvg, uAvg);
    aFrac.push(0, 1);
  };

  // 1. α-helix canonical i → i+4 backbone H-bonds
  for (const h of fold.helices) {
    const pts = h.resPts;
    for (let k = 0; k < pts.length - 4; k++) {
      const a = pts[k];
      const b = pts[k + 4];
      const pA = a.p.clone().addScaledVector(a.radial, -0.14);
      const pB = b.p.clone().addScaledVector(b.radial, -0.14);
      addHBond(pA, pB, (a.idx + b.idx) / (2 * totalCtrl), 0.12);
    }
  }

  // 2. Inter-strand antiparallel β-sheet H-bond ladders
  for (let s = 0; s < fold.strands.length - 1; s++) {
    const sA = fold.strands[s];
    const sB = fold.strands[s + 1];
    const n = Math.min(sA.resPts.length, sB.resPts.length);
    for (let k = 1; k < n - 2; k += 2) {
      const opp = n - 1 - k;
      const a = sA.resPts[k];
      const b = sB.resPts[opp];
      const pA = a.p.clone().addScaledVector(sA.resNormals[k], 0.08);
      const pB = b.p.clone().addScaledVector(sB.resNormals[opp], 0.08);
      addHBond(pA, pB, (a.idx + b.idx) / (2 * totalCtrl), 0.16);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  geo.setAttribute('aFrac', new THREE.Float32BufferAttribute(aFrac, 1));
  return geo;
}

// -------------------------------- side chains, aromatic rings & pocket ligand
function buildPocketAndSideChains(fold) {
  const stickPos = [];
  const stickU = [];
  const stickKind = []; // 0 = protein side-chain, 1 = ligand bond

  const atomPos = [];
  const atomU = [];
  const atomSize = [];
  const atomPhase = [];
  const atomKind = []; // 0 = Cα, 1 = sidechain/aromatic, 2 = active ligand heteroatom

  const pushStick = (a, b, u, kind) => {
    stickPos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    stickU.push(u, u);
    stickKind.push(kind, kind);
  };

  const pushAtom = (p, u, size, kind, idx) => {
    atomPos.push(p.x, p.y, p.z);
    atomU.push(u);
    atomSize.push(size);
    atomPhase.push((idx * 1.6180339) % TAU);
    atomKind.push(kind);
  };

  let atomIdx = 0;

  // Cα highlight glints along secondary structures
  fold.ctrl.forEach((c, i) => {
    if (c.ss !== 'C' && i % 2 === 0) {
      pushAtom(c.p, i / (fold.ctrl.length - 1), 0.52, 0, atomIdx++);
    }
  });

  // Planar 6-membered aromatic rings (Phe / Tyr style) facing the active cleft
  fold.pocketAromatics.forEach((ar, rIdx) => {
    const dir = ar.dir.clone().normalize();
    const cb = ar.pos.clone().addScaledVector(dir, 0.38);
    const cg = cb.clone().addScaledVector(dir, 0.36);
    pushStick(ar.pos, cb, ar.u, 0);
    pushStick(cb, cg, ar.u, 0);

    // Ring plane tilted organically relative to dir
    const helper = Math.abs(dir.y) < 0.85 ? V(0, 1, 0) : V(1, 0, 0);
    const tang = new THREE.Vector3().crossVectors(dir, helper).normalize();
    const ringNormal = new THREE.Vector3().crossVectors(dir, tang).normalize();
    const planeU = dir.clone();
    const planeV = tang.clone().multiplyScalar(0.85).addScaledVector(ringNormal, rIdx % 2 ? 0.52 : -0.52).normalize();

    const ringR = 0.24;
    const ringCenter = cg.clone().addScaledVector(planeU, ringR);
    const verts = [];
    for (let k = 0; k < 6; k++) {
      const th = (k / 6) * TAU;
      const v = ringCenter
        .clone()
        .addScaledVector(planeU, -Math.cos(th) * ringR)
        .addScaledVector(planeV, Math.sin(th) * ringR);
      verts.push(v);
    }
    for (let k = 0; k < 6; k++) {
      pushStick(verts[k], verts[(k + 1) % 6], ar.u, 0);
      if (k % 2 === 0) pushAtom(verts[k], ar.u, 0.65, 1, atomIdx++);
    }
    // Para-OH group on alternating Tyr-like rings
    if (rIdx % 2 === 1) {
      const oh = ringCenter.clone().addScaledVector(planeU, ringR + 0.24);
      pushStick(verts[3], oh, ar.u, 0);
      pushAtom(oh, ar.u, 0.92, 2, atomIdx++);
    }
  });

  // Protruding polar/aliphatic side-chain sticks
  fold.sideChainAnchors.forEach((sc, sIdx) => {
    const d = sc.dir.clone().normalize();
    const cb = sc.pos.clone().addScaledVector(d, 0.34);
    const cg = cb.clone().addScaledVector(d, 0.32);
    pushStick(sc.pos, cb, sc.u, 0);
    pushStick(cb, cg, sc.u, 0);
    if (sc.forked) {
      const { u, v } = basis(d);
      const branch = sIdx % 2 === 0 ? u : v;
      const t1 = cg.clone().addScaledVector(d, 0.2).addScaledVector(branch, 0.19);
      const t2 = cg.clone().addScaledVector(d, 0.2).addScaledVector(branch, -0.19);
      pushStick(cg, t1, sc.u, 0);
      pushStick(cg, t2, sc.u, 0);
      pushAtom(t1, sc.u, 0.72, 1, atomIdx++);
      pushAtom(t2, sc.u, 0.72, 1, atomIdx++);
    } else {
      pushAtom(cg, sc.u, 0.68, 1, atomIdx++);
    }
  });

  // Bound heterocyclic cofactor / ligand nestled inside the active pocket
  const pc = fold.pocketCenter;
  const lu = fold.ex.clone().multiplyScalar(0.86).addScaledVector(fold.ey, 0.5).normalize();
  const lv = new THREE.Vector3().crossVectors(fold.pocketFaceNormal, lu).normalize();
  const ln = new THREE.Vector3().crossVectors(lu, lv).normalize();
  const lp = (x, y, z = 0) =>
    pc.clone().addScaledVector(lu, x).addScaledVector(lv, y).addScaledVector(ln, z);

  const ligAtoms = [
    lp(-0.42, -0.16, 0.05), // 0: fused ring
    lp(-0.14, -0.34, 0.02), // 1
    lp(+0.16, -0.16, -0.02), // 2
    lp(+0.16, +0.18, 0.01), // 3
    lp(-0.14, +0.34, 0.05), // 4
    lp(-0.42, +0.16, 0.06), // 5
    lp(+0.46, -0.24, -0.06), // 6: 5-membered ring
    lp(+0.62, +0.02, -0.03), // 7
    lp(+0.44, +0.26, 0.02), // 8
    lp(-0.72, +0.28, 0.14), // 9: phosphate/polar tail
    lp(-0.96, +0.04, 0.24), // 10
    lp(-0.68, -0.38, 0.10), // 11
  ];
  const ligBonds = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0],
    [2, 6], [6, 7], [7, 8], [8, 3],
    [5, 9], [9, 10], [0, 11],
  ];
  for (const [a, b] of ligBonds) {
    pushStick(ligAtoms[a], ligAtoms[b], 0.85, 1);
  }
  ligAtoms.forEach((p, idx) => {
    const hetero = idx === 1 || idx === 4 || idx === 7 || idx >= 9;
    pushAtom(p, 0.88, hetero ? 1.35 : 0.95, 2, atomIdx++);
  });

  const stickGeo = new THREE.BufferGeometry();
  stickGeo.setAttribute('position', new THREE.Float32BufferAttribute(stickPos, 3));
  stickGeo.setAttribute('aU', new THREE.Float32BufferAttribute(stickU, 1));
  stickGeo.setAttribute('aKind', new THREE.Float32BufferAttribute(stickKind, 1));

  const atomGeo = new THREE.BufferGeometry();
  atomGeo.setAttribute('position', new THREE.Float32BufferAttribute(atomPos, 3));
  atomGeo.setAttribute('aU', new THREE.Float32BufferAttribute(atomU, 1));
  atomGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(atomSize, 1));
  atomGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(atomPhase, 1));
  atomGeo.setAttribute('aKind', new THREE.Float32BufferAttribute(atomKind, 1));

  return { stickGeo, atomGeo, ligAtoms };
}

// ------------------------- Cryo-EM molecular surface envelope (Surface Nets)
function buildMolecularSurface(fold, ligAtoms, densityCount) {
  // Collect coarse density centers along the backbone & pocket ligand
  const blobs = [];
  for (let i = 0; i < fold.ctrl.length; i += 2) {
    blobs.push({ p: fold.ctrl[i].p, r: fold.ctrl[i].ss === 'C' ? 1.15 : 1.48 });
  }
  for (const p of ligAtoms) {
    blobs.push({ p, r: 1.05 });
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const b of blobs) {
    if (b.p.x < minX) minX = b.p.x;
    if (b.p.y < minY) minY = b.p.y;
    if (b.p.z < minZ) minZ = b.p.z;
    if (b.p.x > maxX) maxX = b.p.x;
    if (b.p.y > maxY) maxY = b.p.y;
    if (b.p.z > maxZ) maxZ = b.p.z;
  }
  const pad = 2.1;
  minX -= pad; minY -= pad; minZ -= pad;
  maxX += pad; maxY += pad; maxZ += pad;

  const step = 0.42;
  const nx = Math.max(8, Math.ceil((maxX - minX) / step) + 1);
  const ny = Math.max(8, Math.ceil((maxY - minY) / step) + 1);
  const nz = Math.max(8, Math.ceil((maxZ - minZ) / step) + 1);
  const field = new Float32Array(nx * ny * nz);
  const gIdx = (x, y, z) => (z * ny + y) * nx + x;

  for (const b of blobs) {
    const reach = b.r * 2.1;
    const inv2s2 = 1.0 / (0.68 * b.r * b.r);
    const ix0 = Math.max(0, Math.floor((b.p.x - reach - minX) / step));
    const ix1 = Math.min(nx - 1, Math.ceil((b.p.x + reach - minX) / step));
    const iy0 = Math.max(0, Math.floor((b.p.y - reach - minY) / step));
    const iy1 = Math.min(ny - 1, Math.ceil((b.p.y + reach - minY) / step));
    const iz0 = Math.max(0, Math.floor((b.p.z - reach - minZ) / step));
    const iz1 = Math.min(nz - 1, Math.ceil((b.p.z + reach - minZ) / step));

    for (let z = iz0; z <= iz1; z++) {
      const dz = minZ + z * step - b.p.z;
      const dz2 = dz * dz;
      for (let y = iy0; y <= iy1; y++) {
        const dy = minY + y * step - b.p.y;
        const dyz2 = dz2 + dy * dy;
        for (let x = ix0; x <= ix1; x++) {
          const dx = minX + x * step - b.p.x;
          const d2 = dyz2 + dx * dx;
          field[gIdx(x, y, z)] += Math.exp(-d2 * inv2s2);
        }
      }
    }
  }

  const iso = 0.42;
  const cxN = nx - 1;
  const cyN = ny - 1;
  const czN = nz - 1;
  const cellVert = new Int32Array(cxN * cyN * czN).fill(-1);
  const cIdx = (x, y, z) => (z * cyN + y) * cxN + x;
  const verts = [];

  const cornerOff = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ];
  const cubeEdges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  const vals = new Float32Array(8);
  for (let z = 0; z < czN; z++) {
    for (let y = 0; y < cyN; y++) {
      for (let x = 0; x < cxN; x++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const o = cornerOff[c];
          const v = field[gIdx(x + o[0], y + o[1], z + o[2])];
          vals[c] = v;
          if (v >= iso) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [e0, e1] of cubeEdges) {
          const v0 = vals[e0];
          const v1 = vals[e1];
          if ((v0 >= iso) === (v1 >= iso)) continue;
          const t = (iso - v0) / (v1 - v0 || 1e-6);
          const a = cornerOff[e0];
          const b = cornerOff[e1];
          sx += a[0] + t * (b[0] - a[0]);
          sy += a[1] + t * (b[1] - a[1]);
          sz += a[2] + t * (b[2] - a[2]);
          cnt++;
        }
        if (cnt > 0) {
          const vi = verts.length / 3;
          cellVert[cIdx(x, y, z)] = vi;
          verts.push(
            minX + (x + sx / cnt) * step,
            minY + (y + sy / cnt) * step,
            minZ + (z + sz / cnt) * step
          );
        }
      }
    }
  }

  // Emit oriented quads for each grid edge crossing iso
  const indices = [];
  const pushQuad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, b, c, a, c, d);
    else indices.push(a, d, c, a, c, b);
  };

  for (let z = 1; z < czN; z++) {
    for (let y = 1; y < cyN; y++) {
      for (let x = 1; x < cxN; x++) {
        const v0 = field[gIdx(x, y, z)] >= iso;
        // X-edge
        if (x < cxN && v0 !== (field[gIdx(x + 1, y, z)] >= iso)) {
          pushQuad(
            cellVert[cIdx(x, y - 1, z - 1)],
            cellVert[cIdx(x, y, z - 1)],
            cellVert[cIdx(x, y, z)],
            cellVert[cIdx(x, y - 1, z)],
            v0
          );
        }
        // Y-edge
        if (y < cyN && v0 !== (field[gIdx(x, y + 1, z)] >= iso)) {
          pushQuad(
            cellVert[cIdx(x - 1, y, z - 1)],
            cellVert[cIdx(x - 1, y, z)],
            cellVert[cIdx(x, y, z)],
            cellVert[cIdx(x, y, z - 1)],
            v0
          );
        }
        // Z-edge
        if (z < czN && v0 !== (field[gIdx(x, y, z + 1)] >= iso)) {
          pushQuad(
            cellVert[cIdx(x - 1, y - 1, z)],
            cellVert[cIdx(x, y - 1, z)],
            cellVert[cIdx(x, y, z)],
            cellVert[cIdx(x - 1, y, z)],
            v0
          );
        }
      }
    }
  }

  // Build vertex adjacency for volume-preserving Taubin smoothing
  const vCount = verts.length / 3;
  const nbrs = Array.from({ length: vCount }, () => []);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (!nbrs[a].includes(b)) nbrs[a].push(b);
    if (!nbrs[a].includes(c)) nbrs[a].push(c);
    if (!nbrs[b].includes(a)) nbrs[b].push(a);
    if (!nbrs[b].includes(c)) nbrs[b].push(c);
    if (!nbrs[c].includes(a)) nbrs[c].push(a);
    if (!nbrs[c].includes(b)) nbrs[c].push(b);
  }

  let curr = new Float32Array(verts);
  let next = new Float32Array(verts.length);
  const taubinStep = (lambda) => {
    for (let i = 0; i < vCount; i++) {
      const nb = nbrs[i];
      if (!nb.length) {
        next[i * 3] = curr[i * 3];
        next[i * 3 + 1] = curr[i * 3 + 1];
        next[i * 3 + 2] = curr[i * 3 + 2];
        continue;
      }
      let ax = 0, ay = 0, az = 0;
      for (const j of nb) {
        ax += curr[j * 3];
        ay += curr[j * 3 + 1];
        az += curr[j * 3 + 2];
      }
      const inv = 1 / nb.length;
      next[i * 3] = curr[i * 3] + lambda * (ax * inv - curr[i * 3]);
      next[i * 3 + 1] = curr[i * 3 + 1] + lambda * (ay * inv - curr[i * 3 + 1]);
      next[i * 3 + 2] = curr[i * 3 + 2] + lambda * (az * inv - curr[i * 3 + 2]);
    }
    [curr, next] = [next, curr];
  };
  taubinStep(0.5);
  taubinStep(-0.52);
  taubinStep(0.5);
  taubinStep(-0.52);
  taubinStep(0.5);
  taubinStep(-0.52);

  // Assign smooth N->C color coordinate u per surface vertex from closest control point
  const surfU = new Float32Array(vCount);
  const M = fold.ctrl.length;
  for (let i = 0; i < vCount; i++) {
    const vx = curr[i * 3], vy = curr[i * 3 + 1], vz = curr[i * 3 + 2];
    let bestD = Infinity, bestIdx = 0;
    for (let m = 0; m < M; m += 2) {
      const cp = fold.ctrl[m].p;
      const d = (vx - cp.x) ** 2 + (vy - cp.y) ** 2 + (vz - cp.z) ** 2;
      if (d < bestD) {
        bestD = d;
        bestIdx = m;
      }
    }
    surfU[i] = bestIdx / Math.max(1, M - 1);
  }

  const surfGeo = new THREE.BufferGeometry();
  surfGeo.setAttribute('position', new THREE.BufferAttribute(curr, 3));
  surfGeo.setAttribute('aU', new THREE.BufferAttribute(surfU, 1));
  surfGeo.setIndex(indices);
  surfGeo.computeVertexNormals();

  // Electron-density micro-point cloud sampled over the smoothed molecular envelope
  const rand = deterministicRand(1370359);
  const nAttr = surfGeo.attributes.normal;
  const pCount = Math.min(densityCount, Math.max(120, vCount));
  const dPos = new Float32Array(pCount * 3);
  const dU = new Float32Array(pCount);
  const dPhase = new Float32Array(pCount);
  const dSize = new Float32Array(pCount);

  for (let k = 0; k < pCount; k++) {
    const vi = Math.floor(((k + rand() * 0.85) / pCount) * vCount) % vCount;
    const jitter = 0.04 + rand() * 0.22;
    dPos[k * 3] = curr[vi * 3] + nAttr.getX(vi) * jitter;
    dPos[k * 3 + 1] = curr[vi * 3 + 1] + nAttr.getY(vi) * jitter;
    dPos[k * 3 + 2] = curr[vi * 3 + 2] + nAttr.getZ(vi) * jitter;
    dU[k] = surfU[vi];
    dPhase[k] = rand() * TAU;
    dSize[k] = 0.55 + rand() * 0.85;
  }

  const densityGeo = new THREE.BufferGeometry();
  densityGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  densityGeo.setAttribute('aU', new THREE.BufferAttribute(dU, 1));
  densityGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));
  densityGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));

  return { surfGeo, densityGeo };
}

// ------------------------------------------------------------------ shaders
const RIBBON_VERT = /* glsl */ `
attribute float aU;
attribute float aTheta;
attribute float aSS;
attribute float aEdge;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vTheta;
varying float vSS;
varying float vEdge;
varying float vDepth;
void main() {
  vU = aU;
  vTheta = aTheta;
  vSS = aSS;
  vEdge = aEdge;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = -mv.xyz;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const RIBBON_FRAG = /* glsl */ `
${BIO_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uMorph;
uniform float uVelocity;
uniform float uFogDensity;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vTheta;
varying float vSS;
varying float vEdge;
varying float vDepth;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vView);
  float ndv = max(dot(N, V), 0.0);

  // Key, cool-fill, and grazing back-rim studio lights
  vec3 L1 = normalize(vec3(0.55, 0.78, 0.68));
  vec3 L2 = normalize(vec3(-0.65, -0.35, 0.45));
  vec3 L3 = normalize(vec3(-0.15, 0.45, -0.88));

  float wrapDiff = clamp((dot(N, L1) + 0.38) / 1.38, 0.0, 1.0);
  float fillDiff = max(dot(N, L2), 0.0) * 0.28;
  float backRim  = pow(max(dot(N, L3), 0.0), 1.6) * 0.32;

  vec3 H1 = normalize(L1 + V);
  float specSharp = pow(max(dot(N, H1), 0.0), 52.0);
  float specSoft  = pow(max(dot(N, H1), 0.0), 12.0);

  // Monochrome frosted pearl-silver palette + subtle secondary-structure contrast
  vec3 base = bioPalette(vU);
  vec3 ssTint = mix(base * 0.76, base * 1.02, smoothstep(0.0, 1.0, vSS));

  // Calm meditative N -> C backbone energy pulse (independent of scroll velocity)
  float wPhase = fract(vU - uTime * 0.038);
  float pulse = exp(-wPhase * 15.0) * smoothstep(0.0, 0.035, wPhase)
              + exp(-(1.0 - wPhase) * 32.0) * 0.50;

  float fres = pow(1.0 - ndv, 2.35);
  float bevel = smoothstep(0.55, 0.98, vEdge);

  vec3 solidCol = ssTint * (0.07 + wrapDiff * 0.68 + fillDiff * 0.85 + backRim * 0.95)
                + mix(base, vec3(0.96, 0.97, 0.99), 0.34) * fres * (1.05 + bevel * 0.25)
                + vec3(0.98, 0.99, 1.00) * (specSharp * 0.92 + specSoft * 0.22)
                + mix(base, vec3(0.98, 0.99, 1.00), 0.58) * pulse * (0.58 + fres * 0.75);

  // Wireframe-to-solid scanline reveal (frosted CAD contour -> Cryo-EM ribbon)
  float fwU = clamp(fwidth(vU * 88.0), 0.002, 0.35);
  float fwV = clamp(fwidth(vTheta * 6.0), 0.002, 0.35);
  float gU = 1.0 - smoothstep(0.0, fwU * 1.55, abs(fract(vU * 88.0 - 0.5) - 0.5));
  float gV = 1.0 - smoothstep(0.0, fwV * 1.55, abs(fract(vTheta * 6.0 - 0.5) - 0.5));
  float edgeLine = smoothstep(0.88, 0.99, vEdge);
  float wire = clamp(max(gU, gV) + edgeLine * 0.45, 0.0, 1.0);

  float front = uMorph * 1.24 - 0.12;
  float solidMask = smoothstep(front + 0.09, front - 0.09, vU);
  float scanBand = exp(-pow((vU - front) * 18.0, 2.0)) * smoothstep(0.0, 0.06, uMorph) * smoothstep(1.0, 0.94, uMorph);

  vec3 wireFrost = mix(vec3(0.92, 0.94, 0.97), base, 0.32);
  vec3 wireCol = wireFrost * (0.24 * fres + wire * (0.94 + pulse * 0.48));
  float wireAlpha = clamp(0.06 + fres * 0.26 + wire * 0.68, 0.0, 1.0);

  vec3 col = mix(wireCol, solidCol, solidMask);
  col += vec3(0.98, 0.99, 1.00) * scanBand * (0.95 + wire * 0.50);

  // Soft shoulder roll-off preserves specular detail without blowing out
  col = col / (1.0 + col * 0.22);
  float solidAlpha = clamp(0.88 + fres * 0.12, 0.0, 1.0);
  float farFog = fogExp2Fade(max(0.0, vDepth - 22.0), uFogDensity * 0.85);
  float alpha = clamp(mix(wireAlpha, solidAlpha, solidMask) + scanBand * 0.28, 0.0, 1.0) * uOpacity * farFog;
  gl_FragColor = vec4(col, alpha);
}`;

const HBOND_VERT = /* glsl */ `
attribute float aU;
attribute float aFrac;
varying float vU;
varying float vFrac;
varying float vDepth;
void main() {
  vU = aU;
  vFrac = aFrac;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const HBOND_FRAG = /* glsl */ `
${BIO_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uMorph;
uniform float uVelocity;
uniform float uFogDensity;
varying float vU;
varying float vFrac;
varying float vDepth;
void main() {
  // Crisp dashed structural biology H-bond segments
  float dash = smoothstep(-0.05, 0.25, cos(vFrac * 4.0 * 6.28318));
  float endFade = smoothstep(0.0, 0.14, vFrac) * smoothstep(1.0, 0.86, vFrac);
  float wPhase = fract(vU - uTime * 0.038);
  float pulse = exp(-wPhase * 12.0) * smoothstep(0.0, 0.04, wPhase);
  float front = uMorph * 1.24 - 0.12;
  float revealed = smoothstep(front + 0.10, front - 0.08, vU);
  vec3 col = mix(bioPalette(vU), vec3(0.94, 0.95, 0.98), 0.65);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = dash * endFade * fog * uOpacity * mix(0.22, 0.54 + pulse * 0.34, revealed);
  gl_FragColor = vec4(col * (1.05 + pulse * 0.65), a);
}`;

const STICK_VERT = /* glsl */ `
attribute float aU;
attribute float aKind;
varying float vU;
varying float vKind;
varying float vDepth;
void main() {
  vU = aU;
  vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const STICK_FRAG = /* glsl */ `
${BIO_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uFogDensity;
varying float vU;
varying float vKind;
varying float vDepth;
void main() {
  float breath = 0.85 + 0.15 * sin(uTime * 0.42 + vU * 8.0);
  vec3 sideCol = mix(bioPalette(vU), vec3(0.84, 0.86, 0.90), 0.35);
  vec3 ligCol  = vec3(0.98, 0.99, 1.00);
  vec3 col = mix(sideCol, ligCol, vKind);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * mix(0.46, 0.80, vKind) * breath;
  gl_FragColor = vec4(col * 1.05, a);
}`;

const ATOM_VERT = /* glsl */ `
attribute float aU;
attribute float aSize;
attribute float aPhase;
attribute float aKind;
uniform float uPx;
uniform float uTime;
varying float vU;
varying float vTw;
varying float vKind;
varying float vDepth;
void main() {
  vU = aU;
  vKind = aKind;
  vTw = 0.72 + 0.28 * sin(uTime * 0.45 + aPhase);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aSize * 140.0 * (0.88 + 0.12 * vTw) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const ATOM_FRAG = /* glsl */ `
${BIO_PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uFogDensity;
varying float vU;
varying float vTw;
varying float vKind;
varying float vDepth;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = softDisc(gl_PointCoord);
  float core = smoothstep(0.46, 0.12, d);
  vec3 base = bioPalette(vU);
  vec3 ligCol = vec3(0.98, 0.99, 1.00);
  vec3 tint = mix(base, ligCol, step(1.5, vKind));
  vec3 col = tint * halo * 0.85 + vec3(0.98, 0.99, 1.00) * core * 0.82;
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = (halo * 0.50 + core * 0.65) * uOpacity * vTw * fog * mix(0.72, 1.0, step(0.5, vKind));
  gl_FragColor = vec4(col, a);
}`;

const SURF_VERT = /* glsl */ `
attribute float aU;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  vU = aU;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = -mv.xyz;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const SURF_FRAG = /* glsl */ `
${BIO_PALETTE_GLSL}
${FOG_EXP2_ALPHA_GLSL}
uniform float uTime;
uniform float uOpacity;
uniform float uMorph;
uniform float uVelocity;
uniform float uFogDensity;
varying vec3 vNormal;
varying vec3 vView;
varying float vU;
varying float vDepth;
void main() {
  float ndv = abs(dot(normalize(vNormal), normalize(vView)));
  float fres = pow(1.0 - ndv, 3.15);
  float wPhase = fract(vU - uTime * 0.038);
  float pulse = exp(-wPhase * 12.0) * smoothstep(0.0, 0.04, wPhase);
  float front = uMorph * 1.24 - 0.12;
  float scanBand = exp(-pow((vU - front) * 14.0, 2.0)) * smoothstep(0.0, 0.06, uMorph) * smoothstep(1.0, 0.94, uMorph);
  vec3 col = mix(bioPalette(vU), vec3(0.92, 0.94, 0.98), 0.36 + scanBand * 0.42);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  float a = uOpacity * fog * (0.006 + fres * (0.14 + pulse * 0.08 + scanBand * 0.18));
  gl_FragColor = vec4(col * 1.05, a);
}`;

const DENSITY_VERT = /* glsl */ `
attribute float aU;
attribute float aPhase;
attribute float aSize;
uniform float uPx;
uniform float uTime;
varying float vU;
varying float vTw;
varying float vDepth;
void main() {
  vU = aU;
  vTw = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 0.36 + aPhase));
  vec3 p = position + normalize(position + vec3(1e-4)) * sin(uTime * 0.18 + aPhase) * 0.055;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_PointSize = uPx * aSize * 50.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const DENSITY_FRAG = /* glsl */ `
${BIO_PALETTE_GLSL}
${SOFT_POINT_FRAG}
${FOG_EXP2_ALPHA_GLSL}
uniform float uOpacity;
uniform float uVelocity;
uniform float uFogDensity;
varying float vU;
varying float vTw;
varying float vDepth;
void main() {
  float a = softDisc(gl_PointCoord);
  vec3 col = mix(bioPalette(vU), vec3(0.86, 0.88, 0.92), 0.35);
  float fog = fogExp2Fade(vDepth, uFogDensity);
  gl_FragColor = vec4(col, a * uOpacity * vTw * fog * 0.19);
}`;

/**
 * @param {object} o
 * @param {number} o.samples spline samples (tier dependent)
 * @param {number} o.opacity
 * @param {{value:number}} o.px shared pixel-ratio uniform
 * @param {{value:number}} [o.velocity] shared scroll-velocity uniform
 */
export function createProtein({
  samples = 640,
  opacity = 1,
  px,
  velocity = { value: 0 },
  fogDensity = { value: 0.017 },
}) {
  const radialSegs = samples >= 560 ? 12 : samples >= 400 ? 10 : 8;
  const densityCount = Math.round(samples * 1.05);

  const fold = buildProteinFold();
  const { geo: ribbonGeo } = buildExtrudedRibbon(fold.ctrl, samples, radialSegs);
  const hbondGeo = buildHydrogenBonds(fold);
  const { stickGeo, atomGeo, ligAtoms } = buildPocketAndSideChains(fold);
  const { surfGeo, densityGeo } = buildMolecularSurface(fold, ligAtoms, densityCount);

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: opacity },
    uMorph: { value: 1 },
    uVelocity: velocity,
    uFogDensity: fogDensity,
  };
  const group = new THREE.Group();

  const additive = {
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  };

  // 1. 3D Extruded macromolecular cartoon ribbon (wireframe scanline -> Cryo-EM solid)
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    side: THREE.FrontSide,
    transparent: true,
    depthTest: true,
    depthWrite: opacity > 0.25,
    blending: THREE.NormalBlending,
    extensions: { derivatives: true },
  });
  const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbon.renderOrder = 1;
  group.add(ribbon);

  // 2. Hydrogen-bond dashed bridges (α-helix i→i+4 + antiparallel β-sheet ladders)
  const hbonds = new THREE.LineSegments(
    hbondGeo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: HBOND_VERT,
      fragmentShader: HBOND_FRAG,
      ...additive,
    })
  );
  hbonds.renderOrder = 2;
  group.add(hbonds);

  // 3. Protruding side-chain sticks, aromatic rings & active-pocket ligand bonds
  const sticks = new THREE.LineSegments(
    stickGeo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: STICK_VERT,
      fragmentShader: STICK_FRAG,
      ...additive,
    })
  );
  sticks.renderOrder = 2;
  group.add(sticks);

  // 4. Glowing atomic nodes (Cα highlights, side-chain tips, ligand heteroatoms)
  const atomPoints = new THREE.Points(
    atomGeo,
    new THREE.ShaderMaterial({
      uniforms: { uPx: px, uTime: uniforms.uTime, uOpacity: uniforms.uOpacity, uFogDensity: fogDensity },
      vertexShader: ATOM_VERT,
      fragmentShader: ATOM_FRAG,
      ...additive,
    })
  );
  atomPoints.frustumCulled = false;
  atomPoints.renderOrder = 3;
  group.add(atomPoints);

  // 5. Translucent Fresnel Cryo-EM molecular-surface envelope
  const surfMesh = new THREE.Mesh(
    surfGeo,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SURF_VERT,
      fragmentShader: SURF_FRAG,
      side: THREE.FrontSide,
      ...additive,
    })
  );
  surfMesh.renderOrder = 4;
  group.add(surfMesh);

  // 6. Electron-density point halo wrapping the molecular envelope
  const densityPoints = new THREE.Points(
    densityGeo,
    new THREE.ShaderMaterial({
      uniforms: {
        uPx: px,
        uTime: uniforms.uTime,
        uOpacity: uniforms.uOpacity,
        uVelocity: velocity,
        uFogDensity: fogDensity,
      },
      vertexShader: DENSITY_VERT,
      fragmentShader: DENSITY_FRAG,
      ...additive,
    })
  );
  densityPoints.frustumCulled = false;
  densityPoints.renderOrder = 5;
  group.add(densityPoints);

  /** Pick well-spaced top (incoming) and bottom (outgoing) local backbone anchors under `euler`. */
  function getAnchors(euler) {
    const rot = new THREE.Matrix4().makeRotationFromEuler(euler);
    const v = new THREE.Vector3();
    const pts = fold.ctrl.map((c, idx) => {
      v.copy(c.p).applyMatrix4(rot);
      return { p: c.p, x: v.x, y: v.y, idx };
    });

    const pickExtremes = (sorted, count, minDist) => {
      const out = [];
      for (const item of sorted) {
        if (out.every((o) => o.p.distanceTo(item.p) > minDist)) out.push(item);
        if (out.length >= count) break;
      }
      out.sort((a, b) => a.x - b.x);
      return out.map((o) => o.p.clone());
    };

    const byTop = [...pts].sort((a, b) => b.y - a.y);
    const byBot = [...pts].sort((a, b) => a.y - b.y);
    return {
      top: pickExtremes(byTop, 3, 1.35),
      bottom: pickExtremes(byBot, 4, 1.35),
    };
  }

  function update(time) {
    uniforms.uTime.value = time;
  }

  function syncDepthWrite() {
    ribbonMat.depthWrite = uniforms.uOpacity.value > 0.25 && uniforms.uMorph.value > 0.35;
  }

  function setOpacity(v) {
    uniforms.uOpacity.value = v;
    syncDepthWrite();
  }

  function setMorph(v) {
    uniforms.uMorph.value = clamp(v, 0, 1);
    syncDepthWrite();
  }

  function dispose() {
    [ribbonGeo, hbondGeo, stickGeo, atomGeo, surfGeo, densityGeo].forEach((g) => g.dispose());
    group.traverse((m) => m.material && m.material.dispose());
  }

  return { group, update, getAnchors, setOpacity, setMorph, dispose };
}
