// camera.js — chase, cockpit and tower views. The chase cam rides a spring so
// it never fights the pilot: it lags in a hard turn, settles on final.

import * as THREE from '../vendor/three.module.min.js';
import { damp, clamp } from './util.js';

// the aircraft mesh points its nose along +Z, a camera looks down its own -Z:
// flipping 180° about Y reconciles the two so the cockpit view faces forward
const LOOK_FORWARD = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));

export function buildCamera(renderer) {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 9000);
  camera.up.set(0, 1, 0);
  return camera;
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase'; // chase | cockpit | tower
    this.eye = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.towerAngle = 0.9;
    this.shake = 0;
  }

  cycleMode() {
    const order = ['chase', 'cockpit', 'tower'];
    this.mode = order[(order.indexOf(this.mode) + 1) % order.length];
    return this.mode;
  }

  orientationQuat(state) {
    const q = new THREE.Quaternion();
    const e = new THREE.Euler(state.pitch, state.yaw, -state.roll, 'YXZ');
    q.setFromEuler(e);
    return q;
  }

  update(state, dt, crashSpin) {
    const q = this.orientationQuat(state);
    const nose = new THREE.Vector3(Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), Math.cos(state.yaw) * Math.cos(state.pitch));
    const pos = new THREE.Vector3(state.pos.x, state.pos.y, state.pos.z);

    if (this.mode === 'cockpit') {
      const eyeOffset = nose.clone().multiplyScalar(0.2).add(new THREE.Vector3(0, 1.16, 0));
      this.eye.lerp(pos.clone().add(eyeOffset), clamp(dt * 18, 0, 1));
      this.camera.quaternion.slerp(q.clone().multiply(LOOK_FORWARD), clamp(dt * 14, 0, 1));
      this.camera.position.copy(this.eye);
      if (crashSpin) this.camera.rotation.z += crashSpin;
      return;
    }

    let desiredEye, desiredLook;
    if (this.mode === 'chase') {
      const behind = nose.clone().multiplyScalar(-11);
      behind.y += 3.4;
      desiredEye = pos.clone().add(behind);
      desiredLook = pos.clone().add(nose.clone().multiplyScalar(14)).add(new THREE.Vector3(0, 0.8, 0));
    } else {
      this.towerAngle += dt * 0.12;
      const r = 26;
      desiredEye = pos.clone().add(new THREE.Vector3(Math.cos(this.towerAngle) * r, 6, Math.sin(this.towerAngle) * r));
      desiredLook = pos.clone().add(new THREE.Vector3(0, 1, 0));
    }

    const stiffness = this.mode === 'chase' ? 5.2 : 3.4;
    this.eye.x = damp(this.eye.x, desiredEye.x, stiffness, dt);
    this.eye.y = damp(this.eye.y, Math.max(desiredEye.y, state.pos.y - 6), stiffness, dt);
    this.eye.z = damp(this.eye.z, desiredEye.z, stiffness, dt);
    this.lookAt.x = damp(this.lookAt.x, desiredLook.x, stiffness + 3, dt);
    this.lookAt.y = damp(this.lookAt.y, desiredLook.y, stiffness + 3, dt);
    this.lookAt.z = damp(this.lookAt.z, desiredLook.z, stiffness + 3, dt);
    this.camera.position.copy(this.eye);
    this.camera.up.set(0, 1, 0);
    if (this.mode === 'chase') {
      // let the horizon tilt a little with the pilot's bank, so turns feel fast
      this.camera.up.set(-Math.sin(state.roll) * 0.35, Math.cos(state.roll) * 0.35 + 0.94, 0).normalize();
    }
    this.camera.lookAt(this.lookAt);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }
  }

  kickShake(amount) {
    this.shake = Math.min(1.2, this.shake + amount);
  }
}
