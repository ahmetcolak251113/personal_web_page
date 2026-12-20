/**
 * Background3D — reusable GLSL snippets.
 */

/** Pure frosted white -> pearl silver -> smoked gray cyclic palette (matches COLORS in config.js). */
export const PALETTE_GLSL = /* glsl */ `
vec3 palette(float t) {
  vec3 c1 = vec3(0.98, 0.99, 1.00); // pure frosted white
  vec3 c2 = vec3(0.82, 0.84, 0.88); // pearl silver
  vec3 c3 = vec3(0.56, 0.59, 0.65); // smoked translucent gray
  t = fract(t) * 3.0;
  if (t < 1.0) return mix(c1, c2, smoothstep(0.0, 1.0, t));
  if (t < 2.0) return mix(c2, c3, smoothstep(1.0, 2.0, t));
  return mix(c3, c1, smoothstep(2.0, 3.0, t));
}
`;

/** Smoked gray -> silver mist -> pearl silver -> pure white palette used for the protein ribbons. */
export const BIO_PALETTE_GLSL = /* glsl */ `
vec3 bioPalette(float t) {
  vec3 c1 = vec3(0.52, 0.55, 0.60); // smoked silver-gray
  vec3 c2 = vec3(0.72, 0.74, 0.79); // translucent mist silver
  vec3 c3 = vec3(0.86, 0.88, 0.92); // pearl silver
  vec3 c4 = vec3(0.98, 0.99, 1.00); // pure frosted white
  t = clamp(t, 0.0, 1.0) * 3.0;
  if (t < 1.0) return mix(c1, c2, smoothstep(0.0, 1.0, t));
  if (t < 2.0) return mix(c2, c3, smoothstep(1.0, 2.0, t));
  return mix(c3, c4, smoothstep(2.0, 3.0, t));
}
`;

/** Soft round sprite used by every Points material. */
export const SOFT_POINT_FRAG = /* glsl */ `
float softDisc(vec2 coord) {
  float d = length(coord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  return a * a;
}
`;

/** Traveling N->C / parametric energy pulse helper with scroll-velocity boost. */
export const ENERGY_PULSE_GLSL = /* glsl */ `
float energyWave(float u, float speed, float time, float sharpness) {
  float phase = fract(u - time * speed);
  return exp(-phase * sharpness) * smoothstep(0.0, 0.035, phase)
       + exp(-(1.0 - phase) * (sharpness * 2.1)) * 0.45;
}
`;

/**
 * Exponential-squared atmospheric distance fade to alpha = 0.
 * Matches THREE.FogExp2 math without tinting RGB toward opaque black, keeping
 * transparent WebGL canvases artifact-free in both dark obsidian and light-inverted modes.
 */
export const FOG_EXP2_ALPHA_GLSL = /* glsl */ `
float fogExp2Fade(float viewDepth, float density) {
  float d = max(0.0, viewDepth) * max(0.0, density);
  return exp(-(d * d));
}
`;

/** Restrained monochrome museum palette (pure frosted white -> pearl silver -> smoked crystal -> alabaster mist). */
export const LUXURY_PALETTE_GLSL = /* glsl */ `
vec3 luxuryPalette(float t) {
  vec3 pureWhite   = vec3(0.98, 0.99, 1.00);
  vec3 frosted     = vec3(0.82, 0.84, 0.88);
  vec3 pearlSilver = vec3(0.62, 0.65, 0.70);
  vec3 smokedGray  = vec3(0.45, 0.48, 0.54);
  vec3 silverMist  = vec3(0.74, 0.76, 0.81);
  float x = fract(t) * 5.0;
  if (x < 1.0) return mix(pureWhite, frosted, smoothstep(0.0, 1.0, x));
  if (x < 2.0) return mix(frosted, pearlSilver, smoothstep(1.0, 2.0, x));
  if (x < 3.0) return mix(pearlSilver, smokedGray, smoothstep(2.0, 3.0, x));
  if (x < 4.0) return mix(smokedGray, silverMist, smoothstep(3.0, 4.0, x));
  return mix(silverMist, pureWhite, smoothstep(4.0, 5.0, x));
}
`;
