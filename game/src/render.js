// render.js — the renderer and the light rig: one warm key light for the low
// sun, a cool sky fill, and the tone mapping that keeps the coast golden.

import * as THREE from '../vendor/three.module.min.js';
import { PALETTE, WORLD } from './config.js';
import { SUN_DIR } from './sky.js';

export function buildRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  return renderer;
}

export function buildScene() {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(PALETTE.sun, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(2600);
  const fill = new THREE.HemisphereLight(PALETTE.skyZenith, 0x40503a, 0.85);
  scene.add(sun, fill);
  return { scene, sunLight: sun, fillLight: fill };
}

export function resizeRenderer(renderer, camera, width, height) {
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

export { WORLD };
