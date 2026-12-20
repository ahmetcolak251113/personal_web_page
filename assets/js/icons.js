/**
 * Small procedurally generated SVG icons (knot, helix, graph, …).
 * Generating them from maths keeps the icons consistent with the 3D scene.
 */

const SVGNS = 'http://www.w3.org/2000/svg';

function trefoilPath(scale = 1, steps = 160) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = (Math.sin(t) + 2 * Math.sin(2 * t)) * scale;
    const y = (Math.cos(t) - 2 * Math.cos(2 * t)) * scale;
    d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
  }
  return d + 'Z';
}

function figureEightPath(scale = 1, steps = 200) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = (2 + Math.cos(2 * t)) * Math.cos(3 * t) * scale;
    const y = (2 + Math.cos(2 * t)) * Math.sin(3 * t) * scale;
    d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
  }
  return d + 'Z';
}

function path(svg, d, attrs = {}) {
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('d', d);
  Object.entries(attrs).forEach(([k, v]) => p.setAttribute(k, v));
  svg.appendChild(p);
  return p;
}

function knotIcon(svg) {
  path(svg, trefoilPath(17), { stroke: 'currentColor', 'stroke-width': 7, opacity: 0.18 });
  path(svg, trefoilPath(17), { stroke: 'currentColor', 'stroke-width': 2.2 });
}

function helixIcon(svg) {
  const a = [];
  const b = [];
  for (let i = 0; i <= 60; i++) {
    const x = -50 + (i / 60) * 100;
    const ph = (i / 60) * Math.PI * 3;
    a.push([x, Math.sin(ph) * 26]);
    b.push([x, -Math.sin(ph) * 26]);
  }
  const toD = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  for (let i = 4; i < 60; i += 6) {
    path(svg, `M${a[i][0]} ${a[i][1].toFixed(1)}L${b[i][0]} ${b[i][1].toFixed(1)}`, {
      stroke: 'currentColor',
      'stroke-width': 1.2,
      opacity: 0.45,
    });
  }
  path(svg, toD(a), { stroke: 'currentColor', 'stroke-width': 2.4 });
  path(svg, toD(b), { stroke: 'currentColor', 'stroke-width': 2.4, opacity: 0.6 });
}

function graphIcon(svg) {
  const pts = [[0, 0]];
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2 + 0.3;
    pts.push([Math.cos(t) * 40, Math.sin(t) * 40]);
  }
  const edges = [[0, 1], [0, 3], [0, 5], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 1]];
  edges.forEach(([i, j]) =>
    path(svg, `M${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}L${pts[j][0].toFixed(1)} ${pts[j][1].toFixed(1)}`, {
      stroke: 'currentColor',
      'stroke-width': 1.6,
      opacity: 0.55,
    })
  );
  pts.forEach(([x, y], i) => {
    const c = document.createElementNS(SVGNS, 'circle');
    c.setAttribute('cx', x.toFixed(1));
    c.setAttribute('cy', y.toFixed(1));
    c.setAttribute('r', i === 0 ? 7 : 4.6);
    c.setAttribute('fill', 'currentColor');
    svg.appendChild(c);
  });
}

function spectrumIcon(svg) {
  const bars = [10, 22, 15, 34, 26, 44, 20, 30];
  bars.forEach((h, i) => {
    const r = document.createElementNS(SVGNS, 'rect');
    r.setAttribute('x', -48 + i * 12.5);
    r.setAttribute('y', -h / 2);
    r.setAttribute('width', 6);
    r.setAttribute('height', h);
    r.setAttribute('rx', 3);
    r.setAttribute('fill', 'currentColor');
    r.setAttribute('opacity', 0.35 + (h / 44) * 0.65);
    svg.appendChild(r);
  });
}

function dominationIcon(svg) {
  graphIcon(svg);
  const ring = document.createElementNS(SVGNS, 'circle');
  ring.setAttribute('r', 14);
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'currentColor');
  ring.setAttribute('stroke-width', 1.4);
  ring.setAttribute('stroke-dasharray', '3 3');
  svg.appendChild(ring);
}

const ICONS = { knot: knotIcon, helix: helixIcon, graph: graphIcon, spectrum: spectrumIcon, domination: dominationIcon };

/** Fill every `<svg data-icon="…">` and the brand mark. */
export function drawIcons(root = document) {
  root.querySelectorAll('svg[data-icon]').forEach((svg) => {
    if (svg.dataset.drawn) return;
    (ICONS[svg.dataset.icon] || knotIcon)(svg);
    svg.dataset.drawn = '1';
  });
  const brand = root.querySelector('.brand-knot');
  if (brand) brand.setAttribute('d', trefoilPath(0.95, 120));
}

/** Returns a standalone icon element (used by rendered cards). */
export function iconElement(name, className = '') {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '-60 -60 120 120');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (className) svg.setAttribute('class', className);
  (ICONS[name] || knotIcon)(svg);
  return svg;
}

export { trefoilPath, figureEightPath };
