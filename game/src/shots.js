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

// the rig springs from wherever the camera last stood; without a snap the shot
// would freeze mid-transit and the plane would sit off-frame. Seed each spring
// at the pose's converged value so settle polishes the frame instead of dragging it in.
function snapRig(game, pos, yaw, pitch, roll) {
  const rig = game.rig;
  const nose = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
  );
  if (rig.mode === 'cockpit') {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, -roll, 'YXZ'));
    const forward = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
    game.camera.quaternion.copy(q.multiply(forward));
  } else if (rig.mode === 'tower') {
    rig.eye.copy(pos).add(new THREE.Vector3(
      Math.cos(rig.towerAngle) * 26, 6, Math.sin(rig.towerAngle) * 26,
    ));
    rig.lookAt.copy(pos).add(new THREE.Vector3(0, 1, 0));
  } else {
    rig.lookAt.copy(pos.clone().addScaledVector(nose, 14)).add(new THREE.Vector3(0, 0.8, 0));
  }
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
    game.ground.onGround = false;
    game.ground.currentStrip = null;
    game.rig.mode = 'chase';
    // 3/4 camera: behind, above, offset to the banked side so the ring fills the view line
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    game.rig.eye.copy(pos).addScaledVector(dir, -9).add(new THREE.Vector3(0, 3.2, 0)).addScaledVector(side, 4.5);
    game.hudHidden = true; // clean hero frame: the plane, the ring, the sound
    snapRig(game, new THREE.Vector3(pos.x, pos.y, pos.z), yaw, 0.04, 0.42);
    return 0.18; // barely any settle: keep the staged bank and the ring alignment
  },

  approach(game) {
    // short final onto HALIBUT BAR: threshold lights dead ahead, gear and flaps down
    game.pickMission('courier');
    game.mission.active.cargoTaken = true;
    const strip = stripByName('halibut');
    const axis = stripAxis(strip);
    const centre = stripCentre(strip);
    const pos = centre.clone().addScaledVector(axis, -(strip.length / 2 + 70));
    pos.y = heightAt(pos.x, pos.z) + 11;
    const yaw = Math.atan2(axis.x, axis.z);
    Object.assign(game.state, {
      pos: { x: pos.x, y: pos.y, z: pos.z },
      vel: velocityFor(yaw, 44, -1.3),
      yaw, pitch: -0.1, roll: 0,
      rollRate: 0, pitchRate: 0, yawRate: 0,
      throttle: 0.42, flaps: 0.75, gearDown: true,
      fuel: 41, damage: 1, engineDead: false,
    });
    game.ground.onGround = false;
    game.ground.currentStrip = null;
    game.rig.mode = 'cockpit';
    game.rig.eye.set(pos.x + Math.sin(yaw) * 0.2, pos.y + 1.42, pos.z + Math.cos(yaw) * 0.2);
    snapRig(game, pos, yaw, -0.1, 0);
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
    game.ground.onGround = false;
    game.ground.currentStrip = null;
    game.rig.mode = 'chase';
    game.rig.eye.set(pos.x - Math.sin(yaw) * 10, pos.y + 3.2, pos.z - Math.cos(yaw) * 10);
    snapRig(game, pos, yaw, 0.05, 0.3);
    return 1.0;
  },

  delivery(game) {
    // rollout on HALIBUT BAR with the grade panel up, crate aboard, spit behind
    game.pickMission('courier');
    game.mission.active.cargoTaken = true;
    const strip = stripByName('halibut');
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
    snapRig(game, new THREE.Vector3(pos.x, pos.y, pos.z), yaw, 0.09, 0);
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
