// missions.js — the three sorties: courier haul, ring course, storm rescue.
// Goals, ring/cargo/beacon meshes, progress, and the score each run earns.

import * as THREE from '../vendor/three.module.min.js';
import { PALETTE, MISSIONS } from './config.js';
import { STRIPS, stripCentre, stripAxis, heightAt } from './world.js';
import { clamp } from './util.js';

function flareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, 'rgba(255,140,90,0.5)');
  grad.addColorStop(1, 'rgba(255,90,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function stripById(id) {
  return STRIPS.find((s) => s.id === id);
}

export const MISSION_LIST = [
  {
    id: 'courier',
    name: 'COURIER HAUL',
    brief: 'Pick up the crate at SPRUCE CAY, deliver to HALIBUT BAR. Land smooth, land on the line.',
    from: 'spruce', to: 'halibut',
  },
  {
    id: 'rings',
    name: 'RING COURSE',
    brief: 'Eight glowing hoops over the sound. Thread every one — no cutting corners.',
    from: 'halibut', to: 'halibut',
  },
  {
    id: 'sar',
    name: 'STORM RESCUE',
    brief: 'A boat is down in the fog. Find the flare, mark it, fly back to FOGBANK on instruments.',
    from: 'fogbank', to: 'fogbank',
    storm: true,
  },
];

export class MissionRunner {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.active = null;
    this.rings = [];
    this.beacon = null;
    this.cargoPad = null;
  }

  start(missionId, state) {
    this.clear();
    const def = MISSION_LIST.find((m) => m.id === missionId);
    const from = stripById(def.from);
    this.active = {
      def,
      ringsHit: 0,
      ringsTotal: 0,
      cargoTaken: false,
      beaconMarked: false,
      landed: false,
      elapsed: 0,
      targetStrip: stripById(def.to),
      label: def.name,
      detail: '',
    };

    // spawn on the departure strip, rolling for take-off
    const centre = stripCentre(from);
    const axis = stripAxis(from);
    const start = centre.clone().addScaledVector(axis, -(from.length / 2 - 20));
    state.pos.x = start.x; state.pos.y = start.y + 0.1; state.pos.z = start.z;
    state.vel.x = axis.x * 24; state.vel.y = 0; state.vel.z = axis.z * 24;
    state.yaw = Math.atan2(axis.x, axis.z);
    state.pitch = 0.08; state.roll = 0;
    state.fuel = 90; state.damage = 1; state.engineDead = false; state.throttle = 1;

    if (def.id === 'rings') this.buildRings();
    if (def.id === 'courier') this.buildCargoPad(from, def);
    if (def.id === 'sar') this.buildBeacon(def);
    this.targetMarkerPulse = 0;
    return this.active;
  }

  buildRings() {
    // a figure-eight of hoops between the islands, alternating height
    const pts = [
      [400, -100, 140], [900, 300, 190], [400, 800, 150], [-400, 700, 210],
      [-900, 0, 170], [-500, -600, 230], [200, -500, 160], [600, -250, 200],
    ];
    const geo = new THREE.TorusGeometry(26, 1.6, 8, 40);
    for (const [x, z, y] of pts) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: PALETTE.ringGlow, transparent: true, opacity: 0.9,
      }));
      mesh.position.set(x, y, z);
      mesh.userData.hit = false;
      mesh.userData.radius = 26;
      this.group.add(mesh);
      this.rings.push(mesh);
    }
    // face each hoop down-course so it reads as a gate from any angle,
    // not an edge-on sliver
    for (let i = 0; i < this.rings.length; i++) {
      const next = this.rings[(i + 1) % this.rings.length];
      this.rings[i].lookAt(next.position);
    }
    this.active.ringsTotal = this.rings.length;
  }

  buildCargoPad(from, def) {
    const centre = stripCentre(from);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(3, 1.2, 3),
      new THREE.MeshLambertMaterial({ color: 0x9a6b3f, flatShading: true }),
    );
    pad.position.copy(centre).add(new THREE.Vector3(0, 0.6, 18));
    this.group.add(pad);
    this.cargoPad = pad;
    // destination ring of light on the target strip
    const to = stripById(def.to);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(9, 0.45, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0x7fe8b0, transparent: true, opacity: 0.8 }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.copy(stripCentre(to)).add(new THREE.Vector3(0, 0.5, 0));
    this.group.add(halo);
    this.destHalo = halo;
  }

  buildBeacon(def) {
    const ang = 2.4;
    const dist = 1500;
    const pos = new THREE.Vector3(Math.cos(ang) * dist, 2.5, Math.sin(ang) * dist);
    // sit the flare on the ground it lands on, not under the terrain mesh
    pos.y = Math.max(2.5, heightAt(pos.x, pos.z)) + 2.5;
    const flare = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 10, 8),
      new THREE.MeshBasicMaterial({ color: PALETTE.beaconRed }),
    );
    flare.position.copy(pos);
    // a soft glow sprite and a light column so the flare reads through storm fog
    const glowTex = flareTexture();
    const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff5a3c, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glowSprite.scale.setScalar(46);
    glowSprite.position.copy(pos).add(new THREE.Vector3(0, 3, 0));
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 5.2, 90, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff4a30, transparent: true, opacity: 0.14,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    column.position.copy(pos).add(new THREE.Vector3(0, 45, 0));
    const glow = new THREE.PointLight(PALETTE.beaconRed, 90, 900);
    glow.position.copy(pos).add(new THREE.Vector3(0, 8, 0));
    this.group.add(flare, glowSprite, column, glow);
    this.beacon = flare;
    this.beaconGlow = glowSprite;
    this.beaconColumn = column;
    this.beaconLight = glow;
  }

  // per-frame progress; returns banner strings and events for scoring/sound
  update(state, dt, events) {
    const m = this.active;
    if (!m) return null;
    m.elapsed += dt;
    const pos = new THREE.Vector3(state.pos.x, state.pos.y, state.pos.z);

    if (m.def.id === 'rings') {
      for (const ring of this.rings) {
        if (ring.userData.hit) continue;
        const d = pos.distanceTo(ring.position);
        if (d < ring.userData.radius) {
          ring.userData.hit = true;
          ring.material.color.setHex(0x7fe8b0);
          ring.material.opacity = 0.35;
          m.ringsHit++;
          events.push({ type: 'ring' });
        } else if (d < 400) {
          ring.lookAt(pos);
        }
      }
      const next = this.rings.find((r) => !r.userData.hit);
      m.detail = `RING ${m.ringsHit}/${m.ringsTotal}` + (next ? ` · NEXT ${Math.round(pos.distanceTo(next.position))} m` : '');
      if (m.ringsHit === m.ringsTotal && !m.landed) {
        m.finished = true;
        events.push({ type: 'complete' });
      }
    }

    if (m.def.id === 'courier') {
      const padAgl = pos.y - heightAt(pos.x, pos.z);
      if (!m.cargoTaken && this.cargoPad && pos.distanceTo(this.cargoPad.position) < 85 && padAgl < 30) {
        m.cargoTaken = true;
        this.cargoPad.visible = false;
        events.push({ type: 'cargo' });
      }
      const dest = stripCentre(m.targetStrip);
      m.detail = m.cargoTaken
        ? `DELIVER TO ${m.targetStrip.name} · ${Math.round(pos.distanceTo(dest))} m`
        : `LOAD CRATE AT ${stripById(m.def.from).name}`;
      if (m.cargoTaken && this.destHalo) {
        this.targetMarkerPulse += dt;
        this.destHalo.material.opacity = 0.55 + 0.35 * Math.sin(this.targetMarkerPulse * 4);
      }
    }

    if (m.def.id === 'sar') {
      if (this.beacon) {
        const pulse = 1 + 0.25 * Math.sin(m.elapsed * 6);
        this.beacon.scale.setScalar(pulse);
        this.beaconGlow.scale.setScalar(46 * pulse);
        this.beaconLight.intensity = 70 + 30 * Math.sin(m.elapsed * 9);
      }
      if (!m.beaconMarked && this.beacon && pos.distanceTo(this.beacon.position) < 240) {
        m.beaconMarked = true;
        this.beacon.material.color.setHex(0x7fe8b0);
        events.push({ type: 'mark' });
      }
      const dest = stripCentre(m.targetStrip);
      m.detail = m.beaconMarked
        ? `RETURN TO ${m.targetStrip.name} · ${Math.round(pos.distanceTo(dest))} m`
        : 'LOCATE THE FLARE';
    }
    m.label = m.def.name;
    return m;
  }

  // called when a landing happens on the target strip
  onLanding(grade, state) {
    const m = this.active;
    if (!m) return 0;
    m.landed = true;
    if (m.def.id === 'courier' && !m.cargoTaken) {
      m.failed = 'Crate never loaded.';
    }
    const timePar = m.def.id === 'rings' ? MISSIONS.ringPar : MISSIONS.timeBonusHalf;
    const timeScore = Math.round(Math.max(0, 1 - m.elapsed / (timePar * 2)) * 500);
    const base = MISSIONS.base[m.def.id] || 1200;
    let score = 0;
    switch (m.def.id) {
      case 'rings':
        score = Math.round((m.ringsHit / Math.max(1, m.ringsTotal)) * base * (m.landed ? 1 : 0.7)) + timeScore;
        break;
      case 'courier':
        score = m.cargoTaken && !m.failed ? Math.round(base * (MISSIONS.gradeMult[grade] || 0.3)) + timeScore + Math.round(state.fuel * 2) : 0;
        break;
      case 'sar':
        score = m.beaconMarked ? Math.round(base * (MISSIONS.gradeMult[grade] || 0.3)) + timeScore : 0;
        break;
    }
    score = Math.round(score * (0.5 + 0.5 * clamp(state.damage, 0, 1)));
    m.score = score;
    m.grade = grade;
    m.finished = true;
    return score;
  }

  clear() {
    this.active = null;
    this.rings = [];
    this.beacon = null;
    this.cargoPad = null;
    this.destHalo = null;
    while (this.group.children.length) {
      const child = this.group.children.pop();
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    }
  }
}
