// main.js — the game loop and glue: fixed 1/60 physics, mission select, HUD,
// grade panel, camera modes, and the debug handle the play-tests script against.

import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT, FLIGHT, PALETTE, STORAGE_KEY } from './config.js';
import { buildWorld, heightAt, STRIPS, stripCentre, stripAxis } from './world.js';
import { buildSky, dressStorm, buildRain, driftClouds, fallRain, SUN_DIR } from './sky.js';
import { buildAircraft, spinProp } from './aircraft.js';
import { newFlightState, stepFlight } from './flight-model.js';
import { installControls } from './controls.js';
import { buildCamera, CameraRig } from './camera.js';
import { buildRenderer, buildScene, resizeRenderer } from './render.js';
import { buildPanel, drawInstruments } from './instruments.js';
import { Hud } from './hud.js';
import { MissionRunner, MISSION_LIST } from './missions.js';
import { newGroundState, evaluateTouchdown, stepRollout, checkCrash, stripUnder } from './landing.js';
import { buildAudio } from './audio.js';
import { runShot } from './shots.js';
import { clamp } from './util.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const menuEl = document.getElementById('menu');
const gradeEl = document.getElementById('grade');

const renderer = buildRenderer(glCanvas);
const { scene } = buildScene();
const camera = buildCamera(renderer);
const rig = new CameraRig(camera);
const worldParts = buildWorld(scene, SUN_DIR);
const sky = buildSky(scene);
const rain = buildRain(scene);
const plane = buildAircraft();
scene.add(plane.root);
// grounding: a soft blob shadow that tracks the plane over terrain and water
const planeShadow = new THREE.Mesh(
  new THREE.CircleGeometry(4.2, 20),
  new THREE.MeshBasicMaterial({ color: 0x101a12, transparent: true, opacity: 0.32, depthWrite: false }),
);
planeShadow.rotation.x = -Math.PI / 2;
scene.add(planeShadow);
const panel = buildPanel(plane.root);
const hud = new Hud(hudCanvas);
const mission = new MissionRunner(scene);
const audio = buildAudio();
const state = newFlightState(0, 120, 300, 0, 45);
const ground = newGroundState();
const controls = installControls(window, onKeyCode);

let uiMessage = '';
let uiMessageTimer = 0;
let missionActive = null;
let paused = true;
let menuIndex = 0;
let elapsedSortie = 0;

function onKeyCode(code, down) {
  if (!down) return;
  audio.resume();
  if (code === 'KeyV') toast(`view: ${rig.cycleMode()}`);
  if (code === 'KeyB') {
    state.flaps = state.flaps > 0.5 ? 0 : 1;
    toast(`flaps ${state.flaps > 0.5 ? 'DOWN' : 'UP'}`);
  }
  if (code === 'KeyG') {
    state.gearDown = !state.gearDown;
    toast(`gear ${state.gearDown ? 'DOWN' : 'UP'}`);
  }
  if (code === 'KeyR' && !paused === Boolean(missionActive)) restartSortie();
  if (code === 'Escape') toMenu();
  if (paused) {
    if (code === 'Enter') pickMission(MISSION_LIST[menuIndex].id);
    if (code === 'KeyW' || code === 'ArrowUp') {
      menuIndex = (menuIndex + MISSION_LIST.length - 1) % MISSION_LIST.length;
      paintMenu();
    }
    if (code === 'KeyS' || code === 'ArrowDown') {
      menuIndex = (menuIndex + 1) % MISSION_LIST.length;
      paintMenu();
    }
  }
}

function toast(text) {
  uiMessage = text;
  uiMessageTimer = 2.2;
}

function bestScores() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveBest(missionId, score) {
  const best = bestScores();
  if (!best[missionId] || score > best[missionId]) {
    best[missionId] = score;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(best));
  }
}

function paintMenu() {
  if (!menuEl) return;
  menuEl.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'menu-head';
  head.textContent = 'DRIFTWOOD COURIER';
  const sub = document.createElement('div');
  sub.className = 'menu-sub';
  sub.textContent = 'bush flying over the Sound — pick a sortie';
  menuEl.append(head, sub);
  MISSION_LIST.forEach((m, i) => {
    const card = document.createElement('div');
    card.className = 'mission-card' + (i === menuIndex ? ' selected' : '');
    const best = bestScores()[m.id];
    card.innerHTML = `<b>${m.name}</b><span>${m.brief}</span>${best ? `<em>BEST ${best}</em>` : ''}`;
    card.onclick = () => pickMission(m.id);
    menuEl.appendChild(card);
  });
  const help = document.createElement('div');
  help.className = 'menu-help';
  help.textContent = 'W/S pitch · A/D roll · Q/E rudder · Shift/Ctrl throttle · B flaps · G gear · V view · Space brake · R restart';
  menuEl.appendChild(help);
}

function toMenu() {
  paused = true;
  missionActive = null;
  mission.clear();
  setStorm(false);
  gradeEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  paintMenu();
}

function pickMission(id) {
  missionActive = mission.start(id, state);
  controls.setThrottle(state.throttle);
  Object.assign(ground, newGroundState());
  // spawn wheels-on: the sortie begins as a real ground roll, and the crate
  // pad check can see us at ground level
  const spawnStrip = stripUnder(state.pos.x, state.pos.z);
  if (spawnStrip) {
    ground.onGround = true;
    ground.currentStrip = spawnStrip;
  }
  elapsedSortie = 0;
  paused = false;
  menuEl.classList.add('hidden');
  gradeEl.classList.add('hidden');
  setStorm(Boolean(missionActive.def.storm));
  rig.eye.set(state.pos.x, state.pos.y + 4, state.pos.z - 12);
  audio.resume();
}

function restartSortie() {
  if (missionActive) pickMission(missionActive.def.id);
}

function setStorm(on, fogDensity = 1) {
  dressStorm(sky, on);
  rain.visible = on;
  scene.fog.near = on ? 60 * fogDensity : 420;
  scene.fog.far = on ? 900 * fogDensity : 5600;
  if (on) scene.fog.color.setHex(0x5a646d);
  else scene.fog.color.setHex(PALETTE.fogLow);
}

function showGrade(grade, score, note) {
  gradeEl.classList.remove('hidden');
  gradeEl.innerHTML = `<b>TOUCHDOWN — GRADE ${grade}</b><span>${note}${score ? ` · SCORE ${score}` : ''}</span>`;
}

function markRingForShot(index) {
  const ring = mission.rings[index];
  if (ring) ring.material.color.setHex(0xffb347);
}

function simulate(dt) {
  if (paused) return;
  elapsedSortie += dt;
  const inputs = controls.read(dt);

  if (ground.crashed) return;

  if (ground.onGround) {
    stepRollout(state, ground, inputs, dt, worldParts);
    if (ground.crashed) {
      onCrash(ground.crashKind);
      return;
    }
    if (state.airspeed < 3.5 && ground.currentStrip) finishLanding();
  } else {
    const terrain = heightAt(state.pos.x, state.pos.z);
    const agl = state.pos.y - terrain;
    stepFlight(state, inputs, { terrainHeight: terrain, agl }, dt);

    // sideslip for the slip ball and the weather-vane yaw
    const cross = state.vel.x * Math.cos(state.yaw) - state.vel.z * Math.sin(state.yaw);
    state.sideSlip = clamp(cross / Math.max(6, state.airspeed), -1, 1);

    const aglNow = state.pos.y - heightAt(state.pos.x, state.pos.z);
    if (aglNow <= AIRCRAFT.gearHeight && state.vspeed < 0) {
      const beneath = stripUnder(state.pos.x, state.pos.z);
      const terrainHit = aglNow <= 0.25;
      if (beneath || terrainHit) {
        if (terrainHit && !beneath && (state.vspeed < -5 || state.airspeed > 60)) {
          onCrash(terrain > 1 ? 'hit the hillside' : 'ditched at speed');
          return;
        }
        const result = evaluateTouchdown(state, ground);
        onTouchdown(result);
      }
    } else if (checkCrash(state, ground)) {
      onCrash(ground.crashKind);
      return;
    }
  }

  spinProp(plane, ground.crashed ? 0 : state.rpm * 120, dt);
  plane.root.position.set(state.pos.x, state.pos.y, state.pos.z);
  plane.root.rotation.set(state.pitch, state.yaw, -state.roll, 'YXZ');
  plane.crate.visible = Boolean(missionActive && missionActive.def.id === 'courier' && missionActive.cargoTaken);
  posePlaneControls(inputs);

  const shadowGround = heightAt(state.pos.x, state.pos.z);
  const shadowFade = clamp(1 - (state.pos.y - shadowGround) / 260, 0.06, 0.34);
  planeShadow.position.set(state.pos.x, shadowGround + 0.35, state.pos.z);
  planeShadow.material.opacity = shadowFade;
  planeShadow.scale.setScalar(1 + (state.pos.y - shadowGround) / 120);
  planeShadow.visible = shadowFade > 0.07;

  driftClouds(sky.clouds, dt);
  fallRain(rain, dt, camera);
  worldParts.water.material.uniforms.uTime.value += dt;

  const events = [];
  mission.update(state, dt, events);
  for (const ev of events) {
    if (ev.type === 'ring') audio.ringChime();
    if (ev.type === 'cargo') { audio.cargoDrop(); toast('CRATE ABOARD'); }
    if (ev.type === 'mark') { audio.cargoDrop(); toast('SURVIVOR MARKED'); }
    if (ev.type === 'complete') toast('COURSE COMPLETE — land when ready');
  }
  audio.frame(state, dt);
  if (uiMessageTimer > 0) {
    uiMessageTimer -= dt;
    if (uiMessageTimer <= 0) uiMessage = '';
  }
}

function onTouchdown(result) {
  state.damage = clamp(state.damage - result.damageTaken, 0, 1);
  if (result.noseOver) {
    onCrash('nose-over on a fast, nosey arrival');
    return;
  }
  if (state.damage <= 0.05) {
    onCrash('gear collapsed on a hard arrival');
    return;
  }
  audio.touchThump(result.hardness);
  rig.kickShake(result.hardness * 0.8);
  ground.lastGrade = result.grade;
  if (result.strip) showGrade(result.grade, 0, 'touchdown');
  else toast('bush touch-down — no strip out here');
}

function finishLanding() {
  if (!mission.active || mission.active.landed) return;
  const grade = ground.lastGrade || 'D';
  const score = mission.onLanding(grade, state);
  saveBest(mission.active.def.id, score);
  showGrade(grade, score, mission.active.failed || 'sortie complete');
  paused = true;
  setTimeout(toMenu, 7000);
}

function onCrash(kind) {
  ground.crashed = true;
  ground.crashKind = kind || 'crash';
  state.engineDead = true;
  state.damage = 0;
  audio.crashNoise();
  rig.kickShake(1.2);
  paused = true;
  if (mission.active) saveBest(mission.active.def.id, 0);
  gradeEl.classList.remove('hidden');
  gradeEl.innerHTML = `<b>WRECKED</b><span>${ground.crashKind} — press R to fly again</span>`;
}

function posePlaneControls(inputs) {
  plane.elevator.rotation.x = inputs.elevator * 0.35;
  plane.rudder.rotation.y = -inputs.rudder * 0.4;
  for (const { pivot, side } of plane.aileronDefs) {
    pivot.rotation.x = side * inputs.aileron * 0.3;
  }
}

function layoutCanvases() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  resizeRenderer(renderer, camera, w, h);
  hud.resize(w, h, dpr);
}

window.addEventListener('resize', layoutCanvases);
layoutCanvases();
paintMenu();

// the debug handle play-tests script against
window.driftwood = {
  state, ground, rig, mission, scene, camera, renderer, plane, worldParts,
  pickMission, toMenu, setStorm, showGrade, controls,
  step: simulate,
  frameCount: 0,
};

// shot mode: pose the named scene, fly it live for its settle seconds, then
// freeze — the shutter catches an honest frame of the running game.
let shotHandle = null;
if (shotName) {
  paused = false;
  menuEl.classList.add('hidden');
  shotHandle = runShot(window.driftwood, shotName);
  if (!shotHandle) paused = true;
}

const FIXED = FLIGHT.dt;
let accumulator = 0;
let lastTime = performance.now();

function tick(now) {
  const rawDt = Math.min(0.25, (now - lastTime) / 1000);
  lastTime = now;
  const shotFrozen = shotHandle && !shotHandle.armed;
  if (!shotFrozen) {
    accumulator += rawDt;
    while (accumulator >= FIXED) {
      try {
        simulate(FIXED);
      } catch (err) {
        console.error('simulate tick', err);
      }
      if (shotHandle && shotHandle.armed) {
        // advance the shot clock on the fixed step so every capture runs the
        // exact same number of physics+camera frames, whatever the frame pacing
        shotHandle.settleSeconds -= FIXED;
        rig.update(state, FIXED, 0);
        if (shotHandle.settleSeconds <= 0) {
          shotHandle.armed = false;
          paused = true; // hold the pose; rendering keeps the frame exact
        }
      }
      accumulator -= FIXED;
    }
  }
  if (!shotHandle) rig.update(state, rawDt, 0);
  // in the cockpit the canopy glass and bows would only smear the view —
  // the pilot's eye is inside the frame, so trim them away
  const inCockpit = rig.mode === 'cockpit';
  plane.canopy.visible = !inCockpit && !window.driftwood.noCanopy;
  for (const bow of plane.bows) bow.visible = !inCockpit && !window.driftwood.noCanopy;
  plane.disc.visible = !window.driftwood.noPropDisc;
  drawInstruments(panel.ctx, panel.canvas, state);
  panel.texture.needsUpdate = true; // canvas is repainted every frame
  hud.draw(state, mission.active, rawDt, uiMessage, window.driftwood.hudHidden);
  renderer.render(scene, camera);
  window.driftwood.frameCount++;
  if (params.get('dbg') && window.driftwood.frameCount <= 3) {
    console.log('DBG', JSON.stringify({
      pos: state.pos, vel: state.vel, yaw: state.yaw, pitch: state.pitch, roll: state.roll,
      airspeed: state.airspeed, eye: [rig.eye.x, rig.eye.y, rig.eye.z],
      camPos: [camera.position.x, camera.position.y, camera.position.z],
      rings: mission.rings.length, paused,
    }));
  }
  if (shotHandle) document.title = `shot:${shotHandle.name} frames:${window.driftwood.frameCount}`;
  if (shotHandle && !shotHandle.armed && params.get('diag')) {
    // one-shot diagnostic once the frame is frozen: where did key geometry land on screen?
    const target = mission.active && mission.active.targetStrip ? mission.active.targetStrip : null;
    const tc = target ? stripCentre(target) : new THREE.Vector3(700, heightAt(700, 1180), 1180);
    const ta = target ? stripAxis(target) : new THREE.Vector3(0, 0, 1);
    const surf = heightAt(tc.x, tc.z) + 0.15;
    const hh = 1.95, len = target ? target.length : 300;
    const probe = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return [Math.round((v.x * 0.5 + 0.5) * 1280), Math.round((-v.y * 0.5 + 0.5) * 720), +v.z.toFixed(2)];
    };
    console.log('DIAG', JSON.stringify({
      camPos: camera.position.toArray().map((n) => +n.toFixed(1)),
      pitch: +(state.pitch * 180 / Math.PI).toFixed(1),
      planeScreen: (() => {
        const V2 = Object.getPrototypeOf(camera.position).constructor;
        const v = new V2(state.pos.x, state.pos.y, state.pos.z).project(camera);
        return [Math.round((v.x * 0.5 + 0.5) * 1280), Math.round((-v.y * 0.5 + 0.5) * 720), +v.z.toFixed(2)];
      })(),
      threshold: probe(tc.x - ta.x * len / 2, surf, tc.z - ta.z * len / 2),
      farEnd: probe(tc.x + ta.x * len / 2, surf, tc.z + ta.z * len / 2),
      beacon: mission.beacon ? probe(mission.beacon.position.x, mission.beacon.position.y, mission.beacon.position.z) : null,
    }));
    params.delete('diag');
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
