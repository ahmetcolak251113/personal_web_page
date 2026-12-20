/**
 * Background3D — shared configuration.
 *
 * Everything that is "tunable" lives here: colour palette, quality tiers and
 * the vertical spacing between the three "stations" (knots / protein / GNN)
 * that the camera travels through while the page is scrolled.
 */

/** Monochrome pure-white / frosted silver-pearl palette. Hex values are used by the JS side only;
 *  the GLSL palette in shaders.js mirrors these monochrome tones. */
export const COLORS = {
  white: 0xfafcff,
  frost: 0xd1d6e0,
  silver: 0x9ea6b3,
  smoke: 0x737a8a,
};

/** World-space distance between two consecutive stations on the Y axis. */
export const STATION_SPACING = 14.5;

/** Locked camera field-of-view (degrees) — zero scroll zoom. */
export const BASE_FOV = 50;
export const FOV_BOOST = 0;

/** Base camera distance on desktop / portrait screens. */
export const CAMERA_Z = 18;
export const CAMERA_Z_PORTRAIT = 23;

/** Whisper-thin architectural halo arc opacity (0.08–0.11). */
export const CHAMBER_RING_OPACITY = 0.095;

/** Pure black room fog (active in dark mode; disabled/transparent-safe in light mode). */
export const FOG_COLOR = 0x000000;
export const FOG_DENSITY = 0.017;

/**
 * Quality tiers. The renderer starts in the tier returned by
 * `pickInitialTier()` and the adaptive monitor in index.js may step down
 * (never up) when the frame time is too high.
 */
export const TIERS = [
  {
    name: 'high',
    dpr: 2,
    antialias: true,
    knotSegments: 260,
    knotRadial: 12,
    proteinSamples: 640,
    gnnNodes: 96,
    gnnParticles: 150,
    dust: 900,
    beads: 28,
  },
  {
    name: 'medium',
    dpr: 1.5,
    antialias: true,
    knotSegments: 180,
    knotRadial: 10,
    proteinSamples: 460,
    gnnNodes: 64,
    gnnParticles: 96,
    dust: 520,
    beads: 18,
  },
  {
    name: 'low',
    dpr: 1,
    antialias: false,
    knotSegments: 120,
    knotRadial: 8,
    proteinSamples: 320,
    gnnNodes: 40,
    gnnParticles: 56,
    dust: 260,
    beads: 10,
  },
];

/** Choose a sensible starting tier from cheap hardware hints. */
export function pickInitialTier() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const mem = nav.deviceMemory || 4;
  const cores = nav.hardwareConcurrency || 4;

  if ((small || coarse) && (mem <= 2 || cores <= 4)) return 2; // low
  if (small || coarse || mem <= 4 || cores <= 4) return 1; // medium
  return 0; // high
}
