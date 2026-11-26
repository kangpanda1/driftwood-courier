// controls.js — keyboard and mouse to pilot inputs. Axes are spring-smoothed,
// never digital: the yoke answers at every speed and settles without overshoot.

import { clamp } from './util.js';

const AXES = {
  pitch: { pos: 0, vel: 0 },
  roll: { pos: 0, vel: 0 },
  rudder: { pos: 0, vel: 0 },
  throttle: { pos: 0.35, vel: 0 },
};

const KEY_DEFS = [
  { codes: ['ArrowUp', 'KeyW'], axis: 'pitch', dir: -1 },
  { codes: ['ArrowDown', 'KeyS'], axis: 'pitch', dir: 1 },
  { codes: ['ArrowLeft', 'KeyA'], axis: 'roll', dir: -1 },
  { codes: ['ArrowRight', 'KeyD'], axis: 'roll', dir: 1 },
  { codes: ['KeyQ'], axis: 'rudder', dir: -1 },
  { codes: ['KeyE'], axis: 'rudder', dir: 1 },
  { codes: ['ShiftLeft', 'ShiftRight'], axis: 'throttle', dir: 1, ramp: true },
  { codes: ['ControlLeft', 'ControlRight'], axis: 'throttle', dir: -1, ramp: true },
];

export function installControls(targetWindow, onAction) {
  const held = new Set();
  targetWindow.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    held.add(event.code);
    onAction && onAction(event.code, true);
  });
  targetWindow.addEventListener('keyup', (event) => {
    held.delete(event.code);
    onAction && onAction(event.code, false);
  });

  let mouseFly = false;
  let mouseX = 0.5, mouseY = 0.5;
  targetWindow.addEventListener('mousemove', (event) => {
    if (!mouseFly) return;
    mouseX = clamp(event.clientX / targetWindow.innerWidth, 0, 1);
    mouseY = clamp(event.clientY / targetWindow.innerHeight, 0, 1);
  });
  targetWindow.addEventListener('mousedown', () => { mouseFly = !mouseFly; });

  return {
    held,
    mouseFlyOn: () => mouseFly,
    read(dt) {
      for (const def of KEY_DEFS) {
        const active = def.codes.some((c) => held.has(c));
        if (def.ramp) {
          if (active) AXES.throttle.pos = clamp(AXES.throttle.pos + def.dir * dt * 0.45, 0, 1);
          continue;
        }
        const target = active ? def.dir : 0;
        springStep(AXES[def.axis], target, dt, 7.5);
      }
      if (mouseFly) {
        AXES.roll.pos = (mouseX - 0.5) * 2;
        AXES.pitch.pos = (mouseY - 0.5) * 2;
      }
      return {
        aileron: AXES.roll.pos,
        elevator: AXES.pitch.pos,
        rudder: AXES.rudder.pos,
        throttle: AXES.throttle.pos,
        brake: held.has('Space'),
      };
    },
    setThrottle(value) {
      AXES.throttle.pos = clamp(value, 0, 1);
    },
    zeroAxes() {
      for (const key of ['pitch', 'roll', 'rudder']) {
        AXES[key].pos = 0;
        AXES[key].vel = 0;
      }
    },
  };
}

function springStep(axis, target, dt, stiffness) {
  const delta = target - axis.pos;
  axis.vel += delta * stiffness * dt * 12;
  axis.vel *= Math.exp(-stiffness * 2.4 * dt);
  axis.pos = clamp(axis.pos + axis.vel * dt, -1, 1);
  if (target === 0 && Math.abs(axis.pos) < 0.02 && Math.abs(axis.vel) < 0.4) {
    axis.pos = 0;
    axis.vel = 0;
  }
}
