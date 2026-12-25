/**
 * Background3D — shared configuration (4-Chamber Fluid Observatory).
 *
 * Chambers:
 *   0  Hero          -> Liquid Chrome / Thin-Film Knots (Trefoil & Figure-Eight)
 *   1  Research      -> Bioluminescent Liquid-Glass Protein Manifold
 *   2  Publications  -> Fluid-Advected GNN Topology & Message Passing
 *   3  Projects/Tech -> Deep Multi-Layer ANN & Residual Tensor Lattice
 */

export const COLORS = {
  silver: 0xf4f4f5,
  titanium: 0xa1a1aa,
  graphite: 0x3f3f46,
  ivory: 0xfafaf9,
};

/** World-space distance between consecutive chambers along Y. */
export const STATION_SPACING = 14.5;

/** Fixed FOV across full scroll (zero dolly zoom). */
export const BASE_FOV = 50;
export const FOV_BOOST = 0;

/** Camera depth on desktop / portrait screens. */
export const CAMERA_Z = 18;
export const CAMERA_Z_PORTRAIT = 23;

/** Architectural chamber halo opacity (disabled by default for clean gallery look). */
export const CHAMBER_RING_OPACITY = 0.0;

/** Pure pitch-obsidian depth fog for luxury black studio look. */
export const FOG_COLOR = 0x020203;
export const FOG_DENSITY = 0.013;

export const TIERS = [
  {
    name: 'high',
    dpr: 2,
    antialias: true,
    fluidRes: 256,
    knotSegments: 240,
    knotRadial: 14,
    proteinSamples: 600,
    gnnNodes: 90,
    gnnParticles: 140,
    annLayers: [7, 11, 14, 9, 5],
    annParticles: 160,
    dust: 780,
    beads: 26,
  },
  {
    name: 'medium',
    dpr: 1.5,
    antialias: true,
    fluidRes: 192,
    knotSegments: 170,
    knotRadial: 10,
    proteinSamples: 440,
    gnnNodes: 62,
    gnnParticles: 92,
    annLayers: [6, 9, 11, 7, 4],
    annParticles: 108,
    dust: 460,
    beads: 18,
  },
  {
    name: 'low',
    dpr: 1,
    antialias: false,
    fluidRes: 128,
    knotSegments: 120,
    knotRadial: 8,
    proteinSamples: 300,
    gnnNodes: 40,
    gnnParticles: 56,
    annLayers: [5, 7, 8, 6, 4],
    annParticles: 64,
    dust: 240,
    beads: 12,
  },
];

export function pickInitialTier() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const mem = nav.deviceMemory || 4;
  const cores = nav.hardwareConcurrency || 4;

  if ((small || coarse) && (mem <= 2 || cores <= 4)) return 2;
  if (small || coarse || mem <= 4 || cores <= 4) return 1;
  return 0;
}
