// world.js — the archipelago: deterministic terrain, coastline colour, water,
// trees, and the four bush strips with their lights. Everything is built once
// from SEED; heightAt() is the analytic ground truth the flight model lands on.

import * as THREE from '../vendor/three.module.min.js';
import { SEED, WORLD, PALETTE, AIRCRAFT } from './config.js';
import { fbm, valueNoise, rngStream } from './random.js';
import { clamp } from './util.js';

const ISLANDS = [
  { x: -1250, z: -1050, r: 1150, h: 340, ridge: 0.55, sandy: false }, // timber island
  { x: 1350, z: -650, r: 980, h: 420, ridge: 0.3, sandy: false }, // the ridge
  { x: 620, z: 1250, r: 1250, h: 46, ridge: 0.25, sandy: true }, // halibut bar spit
  { x: -1500, z: 1350, r: 820, h: 260, ridge: 0.4, sandy: false }, // fogbank point
];

export const STRIPS = [
  { id: 'spruce', name: 'SPRUCE CAY', x: -980, z: -640, heading: 0.62, length: 260, width: 20 },
  { id: 'halibut', name: 'HALIBUT BAR', x: 700, z: 1180, heading: 1.95, length: 300, width: 24 },
  { id: 'gullhaven', name: 'GULLHAVEN', x: 1020, z: -420, heading: 2.7, length: 240, width: 20 },
  { id: 'fogbank', name: 'FOGBANK LANDING', x: -1320, z: 1120, heading: 0.15, length: 220, width: 18 },
];

// Each strip sits on a graded pad: heightAt flattens toward the pad height
// inside a radius, so the terrain mesh (sampled from heightAt) and the
// analytic ground the flight model lands on agree exactly at the fields.
function rawHeight(x, z) {
  let base = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d = Math.hypot(dx, dz) / isl.r;
    if (d < 1.35) {
      const falloff = Math.max(0, 1 - d * d);
      base = Math.max(base, falloff * falloff * isl.h);
      if (isl.ridge > 0) {
        const spine = Math.exp(-Math.pow(dx / (isl.r * 0.42), 2)) * Math.exp(-Math.pow(dz / (isl.r * 0.9), 2));
        base += spine * isl.h * isl.ridge * 0.6;
      }
    }
  }
  base += (fbm(x * 0.0016, z * 0.0016, SEED, 4) - 0.5) * 46;
  base += (valueNoise(x * 0.02, z * 0.02, SEED + 77) - 0.5) * 5.5;
  return base > 0 ? base : 0;
}

export const PAD_HEIGHTS = STRIPS.map((s) => rawHeight(s.x, s.z));
const PAD_RADIUS = 130;

export function heightAt(x, z) {
  const base = rawHeight(x, z);
  let h = base;
  for (let i = 0; i < STRIPS.length; i++) {
    const s = STRIPS[i];
    // flatten an oval that covers the WHOLE strip (a 220 m strip buried its own
    // thresholds under the rising slope when the pad was a 130 m circle)
    const dx = x - s.x, dz = z - s.z;
    const al = (dx * Math.sin(s.heading) + dz * Math.cos(s.heading)) / (s.length / 2 + 45);
    const ac = (dx * Math.cos(s.heading) - dz * Math.sin(s.heading)) / (s.width / 2 + 40);
    const r = Math.hypot(al, ac);
    if (r < 1.7) {
      // smoothstep blend from pad height inside the oval to raw terrain at the rim
      const t = clamp((r - 1) / 0.7, 0, 1);
      const w = t * t * (3 - 2 * t);
      h = h * w + PAD_HEIGHTS[i] * (1 - w);
    }
  }
  return h;
}

function terrainColour(h, slope, out) {
  if (h < 2.2) out.setHex(PALETTE.sand);
  else if (h < 95) out.setHex(h % 2 < 1 ? PALETTE.grass : PALETTE.grassDark);
  else if (h < 210) out.setHex(PALETTE.rock);
  else out.setHex(PALETTE.snow);
  const shade = 1 - Math.min(0.45, slope * 0.5);
  out.multiplyScalar(shade * (0.92 + 0.16 * valueNoise(h * 0.05, 3.7, SEED + 5)));
}

function buildTerrain(scene) {
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, WORLD.segments, WORLD.segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  const normals = geo.attributes.normal;
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const slope = 1 - normals.getY(i);
    terrainColour(pos.getY(i), slope, tmp);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute('normal'); // flat shading reads face normals: crisper coastline
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = 'terrain';
  scene.add(mesh);
}

const WATER_VERT = `
uniform float uTime;
varying vec3 vWorld;
void main() {
  vec3 p = position;
  float w1 = sin(p.x * 0.06 + uTime * 1.4) * cos(p.z * 0.05 - uTime * 1.1);
  float w2 = sin(p.x * 0.017 - uTime * 0.5 + p.z * 0.021);
  p.y += w1 * 0.55 + w2 * 0.9;
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.0);
}`;

const WATER_FRAG = `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
uniform float uTime;
varying vec3 vWorld;
void main() {
  float grad = clamp(length(vWorld.xz) * 0.00006, 0.0, 1.0);
  vec3 col = mix(uShallow, uDeep, grad);
  vec3 n = normalize(vec3(0.06 * sin(vWorld.x * 0.4 + uTime), 1.0, 0.05 * cos(vWorld.z * 0.35 + uTime)));
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float spec = pow(max(dot(reflect(-normalize(uSunDir), n), viewDir), 0.0), 60.0);
  col += uSunTint * spec * 2.2;
  float sparkle = pow(max(0.0, sin(vWorld.x * 1.7 + uTime * 1.3 + sin(vWorld.z * 2.3)) * sin(vWorld.z * 1.9 - uTime * 1.1 + cos(vWorld.x * 2.1))), 40.0);
  col += uSunTint * sparkle * 0.22;
  gl_FragColor = vec4(col, 0.94);
}`;

function buildWater(scene) {
  const geo = new THREE.PlaneGeometry(WORLD.size * 1.6, WORLD.size * 1.6, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(PALETTE.waterDeep) },
      uShallow: { value: new THREE.Color(PALETTE.waterShallow) },
      uSunDir: { value: new THREE.Vector3() },
      uSunTint: { value: new THREE.Color(PALETTE.sun) },
    },
  });
  const water = new THREE.Mesh(geo, mat);
  water.name = 'water';
  scene.add(water);
  return water;
}

function buildTrees(scene) {
  const rand = rngStream(SEED ^ 0x9E37);
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 5, 5);
  const coneGeo = new THREE.ConeGeometry(3.4, 11, 6);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a36, flatShading: true });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x3f7a42, flatShading: true });
  const COUNT = 2400;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, COUNT);
  const leaves = new THREE.InstancedMesh(coneGeo, leafMat, COUNT);
  const m = new THREE.Matrix4();
  let placed = 0;
  for (let i = 0; i < COUNT * 6 && placed < COUNT; i++) {
    const x = (rand() - 0.5) * WORLD.size * 0.96;
    const z = (rand() - 0.5) * WORLD.size * 0.96;
    const h = heightAt(x, z);
    if (h < 6 || h > 150) continue;
    const scale = 0.7 + rand() * 0.9;
    m.makeScale(scale, scale, scale);
    m.setPosition(x, h + 2 * scale, z);
    trunks.setMatrixAt(placed, m);
    m.setPosition(x, h + 7.2 * scale, z);
    leaves.setMatrixAt(placed, m);
    placed++;
  }
  trunks.count = placed;
  leaves.count = placed;
  scene.add(trunks, leaves);
}

function lampGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,240,210,0.95)');
  grad.addColorStop(0.4, 'rgba(255,200,130,0.4)');
  grad.addColorStop(1, 'rgba(255,180,100,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function buildStrip(scene, strip) {
  const group = new THREE.Group();
  group.position.set(strip.x, heightAt(strip.x, strip.z) + 0.15, strip.z);
  // the strip's LENGTH axis must lie along stripAxis() = (sin h, 0, cos h);
  // a PlaneGeometry spans local X, and rotation.y = th maps X to (cos th, 0, -sin th),
  // so th = heading - PI/2 aligns pavement with the analytic runway the model lands on
  group.rotation.y = strip.heading - Math.PI / 2;
  const len = strip.length, wid = strip.width;

  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(len + 40, wid + 26),
    new THREE.MeshLambertMaterial({ color: 0x77855a }),
  );
  pad.rotation.x = -Math.PI / 2;
  group.add(pad);

  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(len, wid),
    new THREE.MeshLambertMaterial({ color: 0x5b5a55 }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.y = 0.06;
  group.add(asphalt);

  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe8e2d2 });
  for (const end of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.2), stripeMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(end * (len / 2 - 8 - k * 6), 0.09, 0);
      group.add(bar);
    }
  }
  const centre = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.55, 0.7), stripeMat);
  centre.rotation.x = -Math.PI / 2;
  centre.position.y = 0.09;
  group.add(centre);

  const lampGeo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
  const lampMat = new THREE.MeshBasicMaterial({ color: PALETTE.lampWarm });
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x30343a });
  // a shared warm glow sprite makes the edge lights read at dusk distance
  const glowTex = lampGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  for (let s = -1; s <= 1; s += 2) {
    for (let i = 0; i <= 8; i++) {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(-len / 2 + (len * i) / 8, 1.15, s * (wid / 2 + 1.4));
      group.add(lamp);
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(4.2);
      glow.position.copy(lamp.position);
      group.add(glow);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.8, 4), poleMat);
      pole.position.set(lamp.position.x, 0.4, lamp.position.z);
      group.add(pole);
    }
  }
  // approach beacons out the threshold end
  for (let i = 1; i <= 3; i++) {
    const beac = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff0c0 }));
    beac.position.set(-len / 2 - i * 14, 0.9, 0);
    group.add(beac);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(5.5);
    glow.position.copy(beac.position);
    group.add(glow);
  }

  // field office and windsock
  const hut = new THREE.Mesh(new THREE.BoxGeometry(7, 3.4, 5), new THREE.MeshLambertMaterial({ color: 0x8a5a3b, flatShading: true }));
  hut.position.set(-len / 2 + 12, 1.7, wid / 2 + 9);
  group.add(hut);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.2, 4), new THREE.MeshLambertMaterial({ color: 0x503226, flatShading: true }));
  roof.rotation.y = Math.PI / 4;
  roof.position.set(hut.position.x, 4.4, hut.position.z);
  group.add(roof);
  const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 4), poleMat);
  sockPole.position.set(-len / 2 + 24, 3, wid / 2 + 6);
  group.add(sockPole);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3, 6), new THREE.MeshBasicMaterial({ color: 0xff7a3d }));
  sock.rotation.z = Math.PI / 2;
  sock.position.set(sockPole.position.x + 1.6, 5.7, sockPole.position.z);
  group.add(sock);

  scene.add(group);
  return group;
}

export function buildWorld(scene, sunDir) {
  buildTerrain(scene);
  const water = buildWater(scene);
  water.material.uniforms.uSunDir.value.copy(sunDir);
  buildTrees(scene);
  const strips = {};
  for (const strip of STRIPS) strips[strip.id] = buildStrip(scene, strip);
  return { water, strips };
}

export function stripCentre(strip) {
  return new THREE.Vector3(strip.x, heightAt(strip.x, strip.z) + AIRCRAFT.gearHeight, strip.z);
}

export function stripAxis(strip) {
  // unit vector along the runway; arrivals come in pointing down it
  return new THREE.Vector3(Math.sin(strip.heading), 0, Math.cos(strip.heading));
}
