// util.js — the few shared maths helpers, kept out of the job-specific files.

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function wrapDegrees(deg) {
  return ((deg % 360) + 360) % 360;
}

export function compassLabel(deg) {
  const labels = ['N', '020', '040', '060', 'E', '120', '140', '160', 'S', '200', '220', '240', 'W', '300', '320', '340'];
  const idx = Math.round(wrapDegrees(deg) / 22.5) % 16;
  return labels[idx];
}
