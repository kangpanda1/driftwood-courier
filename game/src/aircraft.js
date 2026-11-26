// aircraft.js — the courier plane as a mesh: a low-wing taildragger built from
// primitives so it reads as *built*, not drawn: fuselage, cowl, canopy, wings
// with struts and ailerons, tail surfaces that move, gear and a spinning prop.

import * as THREE from '../vendor/three.module.min.js';
import { PALETTE } from './config.js';

function mat(hex, opts = {}) {
  return new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...opts });
}

export function buildAircraft() {
  const root = new THREE.Group(); // +Z is the nose direction in body space

  const cream = mat(PALETTE.hullCream);
  const red = mat(PALETTE.hullRed);
  const metal = mat(PALETTE.metal);
  const glass = new THREE.MeshPhongMaterial({
    color: PALETTE.glass, transparent: true, opacity: 0.38, shininess: 90, flatShading: true,
  });

  // fuselage: cowl to tail, cream with a red belly line
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.06, 3.4), cream);
  body.position.set(0, 0.1, 0.1);
  root.add(body);
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.12, 0.9), red);
  cowl.position.set(0, 0.14, 2.05);
  root.add(cowl);
  const belly = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.28, 3.2), red);
  belly.position.set(0, -0.42, 0.1);
  root.add(belly);
  const taper = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 1.6), cream);
  taper.position.set(0, 0.16, -2.2);
  root.add(taper);

  // canopy and cabin frame
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.72, 1.5), glass);
  canopy.position.set(0, 0.92, 0.55);
  root.add(canopy);
  const bows = [];
  for (const zz of [-0.15, 0.62, 1.32]) {
    const bow = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.07, 0.07), metal);
    bow.position.set(0, 1.3, zz);
    root.add(bow);
    bows.push(bow);
  }

  // main wings with a touch of dihedral, red with cream tips
  const wing = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.16, 1.9), red);
  wing.rotation.z = 0.055;
  wing.position.set(0, 0.02, 0.9);
  root.add(wing);
  const tipGeo = new THREE.BoxGeometry(1.1, 0.18, 1.92);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(tipGeo, cream);
    tip.position.set(side * 5.35, side * 0.3, 0.9);
    tip.rotation.z = 0.055;
    root.add(tip);
  }

  // ailerons outboard on the trailing edge, hinged groups so they can deflect
  const aileronDefs = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    const skin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.55), cream);
    skin.position.x = side * 1.35;
    pivot.add(skin);
    pivot.position.set(side * 2.2, 0.0, -0.9);
    wing.add(pivot);
    aileronDefs.push({ pivot, side });
  }

  // wing struts: connect the belly to the wing spars, computed endpoints so
  // every rod lands where a real strut would
  const strutGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 5);
  for (const side of [-1, 1]) {
    const from = new THREE.Vector3(side * 0.55, -0.42, 0.9);
    const to = new THREE.Vector3(side * 2.7, 0.12, 0.72);
    const strut = new THREE.Mesh(strutGeo, cream);
    strut.position.copy(from).add(to).multiplyScalar(0.5);
    const dir = to.clone().sub(from);
    strut.scale.y = dir.length();
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    root.add(strut);
  }

  // tail: fin, rudder that turns, stabiliser, elevator that tucks
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 1.25), red);
  fin.position.set(0, 0.85, -2.6);
  root.add(fin);
  const rudder = new THREE.Group();
  const rudderSkin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.85), cream);
  rudderSkin.position.z = -0.42;
  rudder.add(rudderSkin);
  rudder.position.set(0, 0.8, -2.05);
  root.add(rudder);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.95), cream);
  stab.position.set(0, 0.42, -2.55);
  root.add(stab);
  const elevator = new THREE.Group();
  const elevSkin = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.09, 0.5), red);
  elevSkin.position.z = -0.25;
  elevator.add(elevSkin);
  elevator.position.set(0, 0.42, -2.1);
  root.add(elevator);

  // gear: two mains and a tailwheel, legs computed belly-to-wheel
  const tire = mat(0x22262b);
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.26, 10);
  const legGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 5);
  const wheels = [];
  for (const side of [-1, 1]) {
    const belly = new THREE.Vector3(side * 0.45, -0.45, 0.75);
    const axle = new THREE.Vector3(side * 1.32, -1.28, 0.75);
    const leg = new THREE.Mesh(legGeo, metal);
    leg.position.copy(belly).add(axle).multiplyScalar(0.5);
    const dir = axle.clone().sub(belly);
    leg.scale.y = dir.length();
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    root.add(leg);
    const wheel = new THREE.Mesh(wheelGeo, tire);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.copy(axle);
    root.add(wheel);
    wheels.push(wheel);
  }
  const tailBelly = new THREE.Vector3(0, -0.28, -2.85);
  const tailAxle = new THREE.Vector3(0, -0.78, -2.95);
  const tailLeg = new THREE.Mesh(legGeo, metal);
  tailLeg.position.copy(tailBelly).add(tailAxle).multiplyScalar(0.5);
  {
    const dir = tailAxle.clone().sub(tailBelly);
    tailLeg.scale.y = dir.length();
    tailLeg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  root.add(tailLeg);
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 8), tire);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.78, -2.9);
  root.add(tailWheel);
  wheels.push(tailWheel);

  // prop: spinner, two blades, and a blur disc that fades up with rpm
  const prop = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 10), cream);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 2.75;
  prop.add(spinner);
  const blades = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.3), mat(0x2b2f33));
  blades.position.z = 2.6;
  prop.add(blades);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 24),
    new THREE.MeshBasicMaterial({ color: 0x6f7d84, transparent: true, opacity: 0, side: THREE.DoubleSide }),
  );
  disc.position.z = 2.6;
  prop.add(disc);
  root.add(prop);

  // cargo crate, strapped behind the seat for courier legs
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.7), mat(0x9a6b3f));
  crate.position.set(0, 0.55, -0.55);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 0.74), mat(0x30343a));
  strap.position.set(0, 0.28, 0);
  crate.add(strap);
  crate.visible = false;
  root.add(crate);

  return { root, prop, blades, disc, rudder, elevator, aileronDefs, wheels, crate, canopy, bows };
}

export function spinProp(plane, rpmRadSec, dt) {
  plane.prop.rotation.z += rpmRadSec * dt;
  const blur = Math.min(1, rpmRadSec / 55);
  plane.disc.material.opacity = blur * 0.18;
  plane.blades.visible = blur < 0.35;
}
