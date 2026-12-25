/**
 * Background3D — shared GLSL shaders & Obsidian Silver-Chrome palettes.
 *
 * Dark mode: Liquid mercury, brushed titanium, warm champagne platinum & obsidian chrome.
 * Light mode: Charcoal carbon ink, warm gallery stone & slate graphite.
 */

export const PALETTE_GLSL = /* glsl */ `
vec3 palette(float t, float light) {
  vec3 c1 = mix(vec3(0.96, 0.96, 0.98), vec3(0.08, 0.08, 0.10), light); // liquid silver / carbon ink
  vec3 c2 = mix(vec3(0.68, 0.70, 0.74), vec3(0.26, 0.27, 0.30), light); // brushed titanium
  vec3 c3 = mix(vec3(0.84, 0.80, 0.75), vec3(0.40, 0.37, 0.34), light); // champagne platinum / warm slate
  t = fract(t) * 3.0;
  if (t < 1.0) return mix(c1, c2, smoothstep(0.0, 1.0, t));
  if (t < 2.0) return mix(c2, c3, smoothstep(1.0, 2.0, t));
  return mix(c3, c1, smoothstep(2.0, 3.0, t));
}
`;

export const BIO_PALETTE_GLSL = /* glsl */ `
vec3 bioPalette(float t, float light) {
  vec3 c1 = mix(vec3(0.92, 0.92, 0.94), vec3(0.10, 0.10, 0.12), light); // alabaster pearl
  vec3 c2 = mix(vec3(0.70, 0.71, 0.75), vec3(0.26, 0.27, 0.31), light); // brushed steel
  vec3 c3 = mix(vec3(0.83, 0.79, 0.74), vec3(0.38, 0.35, 0.31), light); // warm ivory quartz
  vec3 c4 = mix(vec3(0.50, 0.52, 0.56), vec3(0.16, 0.17, 0.19), light); // smoked pewter
  t = clamp(t, 0.0, 1.0) * 3.0;
  if (t < 1.0) return mix(c1, c2, smoothstep(0.0, 1.0, t));
  if (t < 2.0) return mix(c2, c3, smoothstep(1.0, 2.0, t));
  return mix(c3, c4, smoothstep(2.0, 3.0, t));
}
`;

export const LUXURY_PALETTE_GLSL = /* glsl */ `
vec3 luxuryPalette(float t, float light) {
  vec3 c1 = mix(vec3(0.94, 0.94, 0.96), vec3(0.10, 0.10, 0.12), light);
  vec3 c2 = mix(vec3(0.62, 0.64, 0.68), vec3(0.28, 0.29, 0.32), light);
  vec3 c3 = mix(vec3(0.82, 0.79, 0.75), vec3(0.38, 0.36, 0.34), light);
  vec3 c4 = mix(vec3(0.46, 0.48, 0.52), vec3(0.18, 0.19, 0.22), light);
  float x = fract(t) * 4.0;
  if (x < 1.0) return mix(c1, c2, smoothstep(0.0, 1.0, x));
  if (x < 2.0) return mix(c2, c3, smoothstep(1.0, 2.0, x));
  if (x < 3.0) return mix(c3, c4, smoothstep(2.0, 3.0, x));
  return mix(c4, c1, smoothstep(3.0, 4.0, x));
}
`;

/** Liquid-mercury chrome dispersion along grazing Fresnel contours. */
export const IRIDESCENT_GLSL = /* glsl */ `
vec3 thinFilm(float ndv, float phase, float light) {
  vec3 a = mix(vec3(0.98, 0.98, 1.00), vec3(0.08, 0.08, 0.10), light);
  vec3 b = mix(vec3(0.76, 0.78, 0.82), vec3(0.28, 0.29, 0.33), light);
  vec3 c = mix(vec3(0.88, 0.84, 0.79), vec3(0.40, 0.37, 0.33), light);
  float t = fract((1.0 - ndv) * 1.45 + phase);
  vec3 s1 = mix(a, b, smoothstep(0.0, 0.5, t));
  return mix(s1, c, smoothstep(0.45, 1.0, t));
}
`;

export const SOFT_POINT_FRAG = /* glsl */ `
float softDisc(vec2 coord) {
  float d = length(coord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  return a * a;
}
`;

export const FOG_EXP2_ALPHA_GLSL = /* glsl */ `
float fogExp2Fade(float viewDepth, float density) {
  float d = max(0.0, viewDepth) * max(0.0, density);
  return exp(-(d * d));
}
`;
