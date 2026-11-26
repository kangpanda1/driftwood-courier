// sky.js — gradient dome, low sun with haze, drifting cloud decks, and the
// storm dress (fog wall + rain) the SAR mission swaps in.

import * as THREE from '../vendor/three.module.min.js';
import { PALETTE, WORLD } from './config.js';

const DOME_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DOME_FRAG = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
uniform float uSunPower;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.62));
  float toSun = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
  col += uSunTint * pow(toSun, uSunPower) * 0.9;
  col += uSunTint * pow(toSun, 4.0) * 0.12;
  gl_FragColor = vec4(col, 1.0);
}`;

export const SUN_DIR = new THREE.Vector3(-0.62, 0.28, -0.74).normalize();

export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(WORLD.viewFar * 0.85, 24, 16);
  const mat = new THREE.ShaderMaterial({
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uSunDir: { value: SUN_DIR.clone() },
      uSunTint: { value: new THREE.Color(PALETTE.sun) },
      uSunPower: { value: 140 },
    },
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'skydome';
  scene.add(dome);

  const sun = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: PALETTE.sun, transparent: true, depthWrite: false,
  }));
  sun.scale.setScalar(900);
  sun.position.copy(SUN_DIR).multiplyScalar(WORLD.viewFar * 0.7);
  scene.add(sun);

  const clouds = buildClouds(scene);
  scene.fog = new THREE.Fog(PALETTE.fogLow, 420, WORLD.viewFar * 0.62);
  return { dome, sun, clouds };
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,240,210,1)');
  grad.addColorStop(0.25, 'rgba(255,214,150,0.65)');
  grad.addColorStop(1, 'rgba(255,190,120,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 148, 6, 128, 128, 124);
  grad.addColorStop(0, 'rgba(255,248,240,0.9)');
  grad.addColorStop(0.5, 'rgba(255,232,206,0.42)');
  grad.addColorStop(1, 'rgba(250,214,182,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(128, 150, 118, 66, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(88, 116, 58, 48, 0, 0, Math.PI * 2);
  g.ellipse(170, 120, 52, 42, 0, 0, Math.PI * 2);
  g.ellipse(128, 96, 44, 38, 0, 0, Math.PI * 2);
  g.fill();
  return new THREE.CanvasTexture(c);
}

function buildClouds(scene) {
  const tex = puffTexture();
  const group = new THREE.Group();
  let seedState = 0xC10D;
  const rand = () => ((seedState = (Math.imul(seedState, 1103515245) + 12345) | 0) >>> 0) / 4294967296;
  for (let band = 0; band < 2; band++) {
    const count = band === 0 ? 12 : 8;
    const altitude = band === 0 ? 380 : 640;
    for (let i = 0; i < count; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false,
        opacity: band === 0 ? 0.6 : 0.38,
        color: band === 0 ? 0xffe2c4 : 0xf4d4b8,
      }));
      const ang = rand() * Math.PI * 2;
      const dist = 1100 + rand() * 2600;
      sprite.position.set(Math.cos(ang) * dist, altitude + rand() * 160, Math.sin(ang) * dist);
      const span = 380 + rand() * 560;
      sprite.scale.set(span, span * 0.5, 1);
      group.add(sprite);
    }
  }
  scene.add(group);
  return group;
}

export function driftClouds(clouds, dt) {
  for (const puff of clouds.children) {
    puff.position.x += dt * 2.4;
    if (puff.position.x > WORLD.size) puff.position.x = -WORLD.size;
  }
}

export function dressStorm(sky, on) {
  const u = sky.dome.material.uniforms;
  if (on) {
    u.uZenith.value.setHex(0x39434d);
    u.uHorizon.value.setHex(0x6b7680);
    u.uSunTint.value.setHex(0xaeb6bc);
    u.uSunPower.value = 22;
    sky.sun.material.color.setHex(0xaeb6bc);
  } else {
    u.uZenith.value.setHex(PALETTE.skyZenith);
    u.uHorizon.value.setHex(PALETTE.skyHorizon);
    u.uSunTint.value.setHex(PALETTE.sun);
    u.uSunPower.value = 140;
    sky.sun.material.color.setHex(PALETTE.sun);
  }
}

export function buildRain(scene) {
  // short slanted streaks, not square points: rain has to read as rain
  const COUNT = 700;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(COUNT * 6);
  let seed = 0x51ed;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  for (let i = 0; i < COUNT; i++) {
    const x = (rand() - 0.5) * 260;
    const y = rand() * 130;
    const z = (rand() - 0.5) * 260;
    const len = 1.4 + rand() * 1.8;
    positions[i * 6] = x; positions[i * 6 + 1] = y; positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x + 0.35; positions[i * 6 + 4] = y - len; positions[i * 6 + 5] = z;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0xaebfcc, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  rain.visible = false;
  rain.name = 'rain';
  scene.add(rain);
  return rain;
}

export function fallRain(rain, dt, camera, wind = 4) {
  if (!rain.visible) return;
  rain.position.set(camera.position.x, camera.position.y - 65, camera.position.z);
  rain.rotation.z = -Math.min(0.25, wind * 0.02);
  const pos = rain.geometry.attributes.position;
  const arr = pos.array;
  const fall = dt * 78;
  for (let i = 0; i < arr.length; i += 6) {
    arr[i + 1] -= fall;
    arr[i + 4] -= fall;
    if (arr[i + 1] < 0) {
      arr[i + 1] += 130;
      arr[i + 4] += 130;
    }
  }
  pos.needsUpdate = true;
}
