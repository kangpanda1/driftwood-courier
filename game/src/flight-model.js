// flight-model.js — the forces and moments, pure maths, no THREE and no scene.
// Quasi-steady: lift ~ v^2 with a soft stall, induced drag, ground effect,
// propwalk and weather-vane yaw. Elevator commands pitch rate directly with an
// auto-trim term toward the level-flight angle, so the yoke always answers.

import { AIRCRAFT as A, FLIGHT as F } from './config.js';

const DEG = Math.PI / 180;
const G = 9.81;
const CL_PER_DEG = 0.1; // lift-curve slope, per degree of angle of attack

export function newFlightState(x, y, z, heading, airspeed) {
  return {
    pos: { x, y, z },
    vel: { x: Math.sin(heading) * airspeed, y: 0, z: Math.cos(heading) * airspeed },
    roll: 0,
    pitch: 0.1,
    yaw: heading,
    rollRate: 0,
    pitchRate: 0,
    yawRate: 0,
    throttle: 0.62,
    flaps: 0,
    gearDown: true,
    fuel: A.fuelCapacity,
    damage: 1,
    rpm: 0.55,
    stalled: false,
    engineDead: false,
    airspeed: 0,
    aoa: 0,
    sideSlip: 0,
    vspeed: 0,
    gLoad: 1,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function densityAltFactor(y) {
  return Math.exp(-Math.max(0, y) / 6200);
}

// Lift coefficient: rises to the stall break, then sheds sharply.
export function liftCurve(alpha) {
  const alphaDeg = alpha / DEG;
  if (alphaDeg <= A.stallDeg) return CL_PER_DEG * (alphaDeg + 2.2);
  const over = Math.min(alphaDeg - A.stallDeg, 24);
  return Math.max(-0.3, CL_PER_DEG * (A.stallDeg + 2.2) - over * 0.055);
}

export function dragCoefficient(state) {
  let cd0 = A.cleanCd0;
  if (state.gearDown) cd0 += A.gearCd0;
  cd0 += A.flapCd0 * state.flaps;
  const alphaDeg = state.aoa / DEG;
  const separated = Math.max(0, alphaDeg - A.stallDeg);
  return cd0 + 0.0025 * Math.abs(alphaDeg) + 0.0006 * separated * separated;
}

// Body axes from attitude: nose +Z, right +X, up +Y (aircraft convention).
export function bodyAxes(state) {
  const { roll, pitch, yaw } = state;
  const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
  const sinT = Math.sin(pitch), cosT = Math.cos(pitch);
  const sinF = Math.sin(roll), cosF = Math.cos(roll);
  const fwd = { x: sinY * cosT, y: sinT, z: cosY * cosT };
  const right = {
    x: cosY * cosF + sinY * sinT * sinF,
    y: -sinT * sinF,
    z: -sinY * cosF + cosY * sinT * sinF,
  };
  const up = {
    x: right.z * fwd.y - right.y * fwd.z,
    y: right.x * fwd.z - right.z * fwd.x,
    z: right.y * fwd.x - right.x * fwd.y,
  };
  return { fwd, right, up };
}

export function equilibriumPitch(airspeed, densityFactor, bank = 0) {
  // angle of attack that holds level flight at this speed and bank:
  // cl = W/(q·S·cos bank) — turning costs lift, the trim pays for it.
  const rho = A.rho0 * densityFactor;
  const vSq = Math.max(25, airspeed * airspeed);
  const loadFactor = 1 / Math.max(0.3, Math.cos(bank));
  const clNeeded = A.mass * G * loadFactor / (0.5 * rho * vSq * A.wingArea);
  const alphaDeg = clNeeded / CL_PER_DEG - 2.2;
  // capped well under the stall so a slow approach wants to settle, not float
  return clamp(alphaDeg * DEG, -5 * DEG, 10.5 * DEG);
}

export function stepFlight(state, inputs, env, dt) {
  // env: { terrainHeight, agl } — the caller resolves ground contact first.
  const axes = bodyAxes(state);
  const densFactor = densityAltFactor(state.pos.y);
  const rho = A.rho0 * densFactor;
  const vel = state.vel;
  const airspeed = Math.hypot(vel.x, vel.y, vel.z);
  state.airspeed = airspeed;

  // angle of attack from velocity in the body frame: the relative wind is
  // -v, so a nose-high plane with horizontal flight has positive aoa
  if (airspeed > 0.5) {
    const vFwd = vel.x * axes.fwd.x + vel.y * axes.fwd.y + vel.z * axes.fwd.z;
    const vUp = vel.x * axes.up.x + vel.y * axes.up.y + vel.z * axes.up.z;
    state.aoa = Math.atan2(-vUp, Math.abs(vFwd) + 1e-6);
  } else {
    state.aoa = state.pitch;
  }

  // throttle and prop lag the lever like a real carburettor
  state.throttle += clamp(inputs.throttle - state.throttle, -0.9 * dt, 0.9 * dt);
  if (state.fuel <= 0) state.engineDead = true;
  const targetRpm = state.engineDead ? 0.12 : 0.18 + 0.82 * state.throttle;
  state.rpm += (targetRpm - state.rpm) * clamp(dt * 4.5, 0, 1);
  if (!state.engineDead) {
    state.fuel = Math.max(0, state.fuel - A.burnPerSec * (0.25 + 0.75 * state.throttle) * densFactor * dt);
  }

  // aerodynamic forces
  const q = 0.5 * rho * airspeed * airspeed;
  const cl = liftCurve(state.aoa);
  const agl = env.agl !== undefined ? env.agl : state.pos.y - env.terrainHeight;
  const groundBoost = agl < F.groundEffectBand && state.pitch > 0
    ? 1 + F.groundEffectGain * (1 - clamp(agl, 0, F.groundEffectBand) / F.groundEffectBand)
    : 1;
  const liftCoef = cl * groundBoost;
  const cd = dragCoefficient(state) + A.kInduced * liftCoef * liftCoef;
  const liftMag = q * A.wingArea * liftCoef;
  const dragMag = q * A.wingArea * cd;

  // lift acts perpendicular to the airflow, in the symmetry plane: the body-up
  // component orthogonal to velocity, normalised.
  let liftDir = axes.up;
  if (airspeed > 0.5) {
    const vhat = { x: vel.x / airspeed, y: vel.y / airspeed, z: vel.z / airspeed };
    const dot = axes.up.x * vhat.x + axes.up.y * vhat.y + axes.up.z * vhat.z;
    const ox = axes.up.x - vhat.x * dot, oy = axes.up.y - vhat.y * dot, oz = axes.up.z - vhat.z * dot;
    const olen = Math.hypot(ox, oy, oz) || 1;
    liftDir = { x: ox / olen, y: oy / olen, z: oz / olen };
  }

  const thrustMag = state.engineDead ? 0
    : A.maxThrust * state.throttle * (0.42 + 0.58 * Math.exp(-airspeed / 62)) * densFactor;
  const invSpeed = airspeed > 0.5 ? 1 / airspeed : 0;
  const fx = liftDir.x * liftMag - vel.x * invSpeed * dragMag + axes.fwd.x * thrustMag;
  const fy = liftDir.y * liftMag - vel.y * invSpeed * dragMag + axes.fwd.y * thrustMag - A.mass * G;
  const fz = liftDir.z * liftMag - vel.z * invSpeed * dragMag + axes.fwd.z * thrustMag;

  state.vel.x += (fx / A.mass) * dt;
  state.vel.y += (fy / A.mass) * dt;
  state.vel.z += (fz / A.mass) * dt;
  state.gLoad = Math.hypot(fx, fy + A.mass * G, fz) / (A.mass * G);

  state.pos.x += state.vel.x * dt;
  state.pos.y += state.vel.y * dt;
  state.pos.z += state.vel.z * dt;
  state.vspeed = state.vel.y;

  // angular rates. Aileron commands a *bank*: hold it and the roll settles,
  // release and the wings level — the yoke always answers at every speed.
  const maxBank = 1.15; // ~66°, past that you are on your back
  const rollTarget = inputs.aileron * maxBank;
  state.rollRate = approach(state.rollRate, clamp((rollTarget - state.roll) * 2.4, -F.maxRollRate, F.maxRollRate), F.rollDamp, dt);
  const pitchAuthority = clamp(airspeed / 45, 0.3, 1.2);
  const trimPitch = equilibriumPitch(airspeed, densFactor, state.roll);
  const stallBreak = state.aoa > A.stallDeg * DEG ? (state.aoa - A.stallDeg * DEG) / DEG * 0.35 : 0;
  const pitchTarget = clamp(
    -inputs.elevator * F.maxPitchRate * pitchAuthority
    + (trimPitch - state.pitch) * 0.55
    - stallBreak,
    -F.maxPitchRate, F.maxPitchRate,
  );
  state.pitchRate = approach(state.pitchRate, pitchTarget, F.pitchDamp, dt);
  // coordinated turn: the banked lift vector swings the nose; rudder overrides
  // partly (slips and skids are a real tool), weather-vane follows the slip.
  const grip = clamp(airspeed / 40, 0, 1);
  state.yawRate = approach(state.yawRate,
    inputs.rudder * F.maxYawRate * grip
    + Math.sin(state.roll) * 1.9 * grip
    + weatherVaneYaw(state.sideSlip, airspeed)
    + (state.engineDead ? 0 : -state.throttle * F.pFactor * (1 - clamp(airspeed / 55, 0, 1)))
    - inputs.aileron * F.adverseYaw * 0.5 * grip,
    F.yawDamp, dt);

  state.roll += state.rollRate * dt;
  if (state.roll > Math.PI) state.roll -= Math.PI * 2;
  if (state.roll < -Math.PI) state.roll += Math.PI * 2;
  state.pitch = clamp(state.pitch + state.pitchRate * dt, -1.2, 1.2);
  state.yaw += state.yawRate * dt;
  if (state.yaw > Math.PI) state.yaw -= Math.PI * 2;
  if (state.yaw < -Math.PI) state.yaw += Math.PI * 2;

  state.stalled = state.aoa > A.stallDeg * DEG;
  return state;
}

function approach(current, target, rate, dt) {
  const delta = target - current;
  const cap = rate * (0.4 + Math.abs(target)) * dt;
  return current + clamp(delta, -cap, cap);
}

export function weatherVaneYaw(beta, airspeed) {
  // the tail chases the nose into the slip: drifting right yaws right
  const grip = clamp(airspeed / 34, 0, 1);
  return beta * F.weatherVane * grip;
}

export function headingDegrees(state) {
  return (state.yaw / DEG + 360) % 360;
}
