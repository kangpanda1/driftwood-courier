// landing.js — what happens when the wheels meet the ground: touchdown grade,
// rollout with brakes and steering, ground effect awareness, and crashes that
// read as what happened (nose-over on a bad arrival, wing strike in a turn).

import { LAND, AIRCRAFT, FLIGHT } from './config.js';
import { heightAt, STRIPS, PAD_HEIGHTS } from './world.js';
import { clamp } from './util.js';

const MS_PER_KT = 0.5144;

export function newGroundState() {
  return { onGround: false, rollout: 0, currentStrip: null, crashed: false, crashKind: '' };
}

// which strip, if any, is under the plane's projected position
export function stripUnder(x, z) {
  for (const s of STRIPS) {
    const dx = x - s.x, dz = z - s.z;
    const cosH = Math.cos(s.heading), sinH = Math.sin(s.heading);
    const along = dx * sinH + dz * cosH;
    const across = dx * cosH - dz * sinH;
    if (Math.abs(along) <= s.length / 2 + 8 && Math.abs(across) <= s.width / 2 + 4) return s;
  }
  return null;
}

export function evaluateTouchdown(state, ground) {
  const vs = state.vspeed;
  const ias = state.airspeed;
  const strip = stripUnder(state.pos.x, state.pos.z);
  ground.onGround = true;
  ground.currentStrip = strip;

  let alignPenalty = 0;
  if (strip) {
    const dx = state.pos.x - strip.x, dz = state.pos.z - strip.z;
    const cosH = Math.cos(strip.heading), sinH = Math.sin(strip.heading);
    const across = dx * cosH - dz * sinH;
    alignPenalty = Math.abs(across) / LAND.alignPad;
    const headingErr = Math.abs(Math.sin((state.yaw - Math.atan2(sinH, cosH) + Math.PI * 3) % (Math.PI * 2) - Math.PI));
    alignPenalty += headingErr * 1.4;
  }

  const vsScore = clamp((Math.abs(vs) - 0.3) / (LAND.hardVs - 0.3), 0, 1);
  const speedErr = Math.abs(ias - LAND.smoothIas) / 26;
  const rough = vsScore * 2.2 + clamp(speedErr, 0, 1) + alignPenalty;

  let grade = 'D';
  if (rough < 0.8) grade = 'A';
  else if (rough < 1.6) grade = 'B';
  else if (rough < 2.6) grade = 'C';

  const hardness = clamp(vsScore, 0, 1);
  const damageTaken = vs > LAND.hardVs ? (vs - LAND.hardVs) * 0.09 : 0;
  const noseOver = state.pitch > 0.35 && vs < -1.2 && ias > 55;

  return { grade, hardness, damageTaken, noseOver, strip };
}

export function crashResult(state, ground, kind) {
  ground.crashed = true;
  ground.crashKind = kind;
  state.damage = 0;
  state.engineDead = true;
  return ground;
}

// rollout physics: wheels on the surface, steer with rudder/nosewheel, brake
export function stepRollout(state, ground, inputs, dt, world) {
  const strip = ground.currentStrip;
  const surface = strip
    ? PAD_HEIGHTS[STRIPS.indexOf(strip)] + 0.15
    : heightAt(state.pos.x, state.pos.z);
  state.pos.y = surface + AIRCRAFT.gearHeight;

  // take-off roll: thrust overcomes rolling friction and wet drag, and pulling
  // back past rotation speed lifts the tailwheel and lets go of the ground
  const ias = state.airspeed;
  const rollingDrag = 0.45 + (inputs.brake ? 6.5 : 0) + (state.flaps > 0.5 ? 0.9 : 0) + ias * ias * 0.0035;
  const thrustAccel = (state.engineDead ? 0 : inputs.throttle * AIRCRAFT.maxThrust / AIRCRAFT.mass);
  const accel = thrustAccel - rollingDrag;
  const fwd = { x: Math.sin(state.yaw), z: Math.cos(state.yaw) };
  const speedAlong = state.vel.x * fwd.x + state.vel.z * fwd.z;
  let ns = speedAlong + accel * dt;
  // rolling friction and brakes never drive the plane backwards
  if (speedAlong >= 0 && ns < 0) ns = 0;
  if (speedAlong < 0 && ns > 0) ns = 0;
  state.vel.x = fwd.x * ns;
  state.vel.z = fwd.z * ns;
  // gentle steering that firms up with speed
  const steer = inputs.rudder * clamp(speedAlong / 20, 0, 1) * 0.9;
  state.yaw += steer * dt;
  state.roll = 0;
  // elevator on the ground: nosewheel pressure builds toward a rotate attitude
  const pitchTarget = inputs.elevator < -0.25 && state.airspeed > 17 ? 0.16 : -0.06;
  state.pitch += (pitchTarget - state.pitch) * clamp(dt * 3.2, 0, 1);

  // rotation: pulled back, enough airflow, gear down — let go of the strip
  if (inputs.elevator < -0.45 && state.airspeed > 21 && state.gearDown) {
    ground.onGround = false;
    state.pitch = 0.16;
    state.vel.y = 1.6;
    state.vspeed = 1.6;
    ground.rollout = state.airspeed;
    return ground;
  }

  state.pos.x += state.vel.x * dt;
  state.pos.z += state.vel.z * dt;
  state.vel.y = 0;
  state.airspeed = Math.hypot(state.vel.x, state.vel.z);
  state.vspeed = 0;
  state.gearDown = true;
  ground.rollout = state.airspeed;

  // running off the end of the strip back into terrain?
  if (strip) {
    const dx = state.pos.x - strip.x, dz = state.pos.z - strip.z;
    const cosH = Math.cos(strip.heading), sinH = Math.sin(strip.heading);
    const along = dx * sinH + dz * cosH;
    const across = dx * cosH - dz * sinH;
    const offEnd = Math.abs(along) > strip.length / 2 + 10;
    const offSide = Math.abs(across) > strip.width / 2 + 6;
    if (offEnd || offSide) {
      if (state.airspeed > 28) {
        return crashResult(state, ground, offSide ? 'bogged down off the strip' : 'ran off the runway end');
      }
      ground.onGround = false;
      state.pos.y = heightAt(state.pos.x, state.pos.z) + AIRCRAFT.gearHeight;
    }
  }
  return ground;
}

// terrain/water impact away from any strip, or a wing low in a turn
export function checkCrash(state, ground) {
  if (ground.onGround || ground.crashed) return false;
  const terrain = heightAt(state.pos.x, state.pos.z);
  const wingSpanHalf = 5.3;
  const wingTipY = state.pos.y - Math.sin(Math.abs(state.roll)) * wingSpanHalf;
  if (Math.abs(state.roll) > 1.05 && wingTipY < terrain + 0.5) {
    return crashResult(state, ground, 'wingtip dug in mid-turn');
  }
  if (state.pos.y - AIRCRAFT.gearHeight <= terrain) {
    const vs = state.vspeed;
    if (vs < -7 || state.airspeed > 75 || Math.abs(state.roll) > 0.5) {
      return crashResult(state, ground, terrain > 1 ? 'hit the hillside' : 'ditched at speed');
    }
    // a soft off-strip touch-down: bush landing, gear survives, no grade
    ground.onGround = true;
    ground.currentStrip = null;
    ground.bushLanding = true;
    state.pos.y = terrain + AIRCRAFT.gearHeight;
    state.vel.y = 0;
    return false;
  }
  return false;
}

export function groundEffectLift(agl, pitch) {
  if (agl > FLIGHT.groundEffectBand || pitch <= 0) return 1;
  return 1 + FLIGHT.groundEffectGain * (1 - agl / FLIGHT.groundEffectBand);
}
