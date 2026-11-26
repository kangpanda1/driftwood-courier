// shots.js — named, posed scenes so screenshots are honest renders of the
// running game: open /?shot=cover|approach|storm|delivery and the game flies
// that moment on its own physics, HUD and instruments live, then holds.

import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT } from './config.js';
import { STRIPS, heightAt, stripCentre, stripAxis } from './world.js';

function stripByName(id) {
  return STRIPS.find((s) => s.id === id);
}

function velocityFor(yaw, airspeed, vy) {
  return { x: Math.sin(yaw) * airspeed, y: vy, z: Math.cos(yaw) * airspeed };
}

export const SHOTS = {
  cover(game) {
    // punch through the third hoop at golden hour: tight 3/4 view, bank established
    game.pickMission('rings');
    game.noCanopy = true; // open-canopy bush-plane look for the hero frame
    game.noPropDisc = true; // the blur disc reads as a halo smudge in stills
    const ring = game.mission.rings[2];
    const ahead = game.mission.rings[3];
    const dir = ahead.position.clone().sub(ring.position).normalize();
    const pos = ring.position.clone().addScaledVector(dir, -28).add(new THREE.Vector3(0, 2, 0));
    const yaw = Math.atan2(dir.x, dir.z);
    Object.assign(game.state, {
      pos: { x: pos.x, y: pos.y, z: pos.z },
      vel: velocityFor(yaw, 56, 0.5),
      yaw, pitch: 0.04, roll: 0.42,
      rollRate: 0, pitchRate: 0, yawRate: 0,
      throttle: 0.8, flaps: 0, gearDown: false,
      fuel: 74, damage: 1, engineDead: false,
    });
    game.rig.mode = 'chase';
    // 3/4 camera: behind, above, offset to the banked side so the ring fills the view line
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    game.rig.eye.copy(pos).addScaledVector(dir, -9).add(new THREE.Vector3(0, 3.2, 0)).addScaledVector(side, 4.5);
    game.hudHidden = true; // clean hero frame: the plane, the ring, the sound
    return 0.18; // barely any settle: keep the staged bank and the ring alignment
  },

  approach(game) {
    // short final onto HALIBUT BAR: threshold lights dead ahead, gear and flaps down
    game.pickMission('courier');
    game.mission.active.cargoTaken = true;
    const strip = stripByName('spruce');
    const axis = stripAxis(strip);
    const centre = stripCentre(strip);
    const pos = centre.clone().addScaledVector(axis, -(strip.length / 2 + 55));
    pos.y = heightAt(pos.x, pos.z) + 10;
    const yaw = Math.atan2(axis.x, axis.z);
    Object.assign(game.state, {
      pos: { x: pos.x, y: pos.y, z: pos.z },
      vel: velocityFor(yaw, 50, -1.6),
      yaw, pitch: -0.14, roll: 0,
      rollRate: 0, pitchRate: 0, yawRate: 0,
      throttle: 0.42, flaps: 0.75, gearDown: true,
      fuel: 41, damage: 1, engineDead: false,
    });
    game.rig.mode = 'cockpit';
    game.rig.eye.set(pos.x + Math.sin(yaw) * 0.2, pos.y + 1.16, pos.z + Math.cos(yaw) * 0.2);
    return 0.35;
  },

  storm(game) {
    // instrument flying in the SAR squall: wingtip in frame, a flare glow below
    game.pickMission('sar');
    const beacon = game.mission.beacon;
    const pos = beacon.position.clone().add(new THREE.Vector3(210, 95, -170));
    const yaw = Math.atan2(beacon.position.x - pos.x, beacon.position.z - pos.z);
    Object.assign(game.state, {
      pos: { x: pos.x, y: pos.y, z: pos.z },
      vel: velocityFor(yaw, 49, -0.6),
      yaw, pitch: 0.05, roll: 0.3,
      rollRate: 0, pitchRate: 0, yawRate: 0,
      throttle: 0.62, flaps: 0, gearDown: false,
      fuel: 58, damage: 0.92, engineDead: false,
    });
    game.setStorm(true, 0.9);
    game.rig.mode = 'chase';
    game.rig.eye.set(pos.x - Math.sin(yaw) * 10, pos.y + 3.2, pos.z - Math.cos(yaw) * 10);
    return 1.0;
  },

  delivery(game) {
    // rollout on SPRUCE CAY with the grade panel up, crate aboard, hills behind
    game.pickMission('courier');
    game.mission.active.cargoTaken = true;
    const strip = stripByName('spruce');
    const axis = stripAxis(strip);
    const centre = stripCentre(strip);
    const pos = centre.clone().addScaledVector(axis, 34);
    pos.y = heightAt(pos.x, pos.z) + AIRCRAFT.gearHeight;
    const yaw = Math.atan2(axis.x, axis.z);
    Object.assign(game.state, {
      pos: { x: pos.x, y: pos.y, z: pos.z },
      vel: velocityFor(yaw, 24, 0),
      yaw, pitch: 0.09, roll: 0,
      rollRate: 0, pitchRate: 0, yawRate: 0,
      throttle: 0.25, flaps: 1, gearDown: true,
      fuel: 33, damage: 1, engineDead: false,
    });
    game.ground.onGround = true;
    game.ground.currentStrip = strip;
    game.rig.mode = 'tower';
    game.rig.towerAngle = 2.1;
    game.showGrade('A', 0, 'crate delivered smooth and on the line');
    return 0.7;
  },
};

export function runShot(game, name) {
  const sceneFn = SHOTS[name];
  if (!sceneFn) return null;
  const settleSeconds = sceneFn(game);
  return { name, settleSeconds, armed: true };
}
