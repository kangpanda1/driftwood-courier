// hud.js — the glass overlay: speed and altitude tapes, heading tape, slip
// ball, fuel and damage bars, warnings, and the mission banner. Canvas 2D over
// the 3D scene, so instruments read at a glance on any monitor.

import { HUD, AIRCRAFT } from './config.js';
import { clamp, wrapDegrees, compassLabel } from './util.js';

const MS_PER_KT = 0.5144;
const M_PER_FT = 0.3048;

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.flashPhase = 0;
  }

  resize(width, height, dpr) {
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.w = this.canvas.width;
    this.h = this.canvas.height;
    this.dpr = dpr;
  }

  draw(state, mission, dt, uiMessage, hidden) {
    if (hidden) { this.ctx.save(); this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.w, this.h); this.ctx.restore(); return; }
    const g = this.ctx;
    this.flashPhase += dt;
    g.save();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const w = this.w / this.dpr, h = this.h / this.dpr;
    g.clearRect(0, 0, w, h);
    g.font = HUD.tapeFont;
    g.textBaseline = 'middle';

    const ias = state.airspeed / MS_PER_KT;
    const altFt = state.pos.y / M_PER_FT;
    const heading = wrapDegrees((state.yaw * 180) / Math.PI);

    this.speedTape(g, 26, h / 2, ias);
    this.altitudeTape(g, w - 26, h / 2, altFt);
    this.headingTape(g, w / 2, 24, heading);
    this.attitudeMark(g, w / 2, h / 2, state);
    this.slipBall(g, w / 2, h / 2 + 74, state);
    this.statusBars(g, 26, h - 34, state);
    this.missionBanner(g, w, 52, mission);
    if (uiMessage) this.toast(g, w, h - 96, uiMessage);
    this.warnings(g, w, h, state);
    g.restore();
  }

  tape(g, x, y, half, value, unit, step, labelSide, pxPerUnit = 3.2) {
    g.strokeStyle = HUD.dim;
    g.fillStyle = HUD.ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y - half);
    g.lineTo(x, y + half);
    g.stroke();
    const lo = value - half / pxPerUnit, hi = value + half / pxPerUnit;
    const first = Math.ceil(lo / step) * step;
    for (let v = first; v <= hi; v += step) {
      const py = y + (value - v) * pxPerUnit;
      if (Math.abs(py - y) < 16) continue; // keep the readout box clear
      const major = v % (step * 2) === 0;
      g.beginPath();
      g.moveTo(x, py);
      g.lineTo(x + (major ? 10 : 5), py);
      g.stroke();
      if (major) {
        g.textAlign = labelSide > 0 ? 'left' : 'right';
        g.fillText(String(Math.round(v)), x + labelSide * 14, py);
      }
    }
    // current-value readout box
    g.fillStyle = HUD.panel;
    g.fillRect(x - 20, y - 12, 40, 24);
    g.strokeStyle = HUD.accent;
    g.strokeRect(x - 20, y - 12, 40, 24);
    g.fillStyle = HUD.ink;
    g.textAlign = 'center';
    g.fillText(unit === 'kt' ? Math.round(value) : Math.round(value), x, y);
  }

  speedTape(g, x, y, ias) {
    this.tape(g, x, y, 120, ias, 'kt', 10, 1);
    g.fillStyle = HUD.dim; g.textAlign = 'left';
    g.fillText('KT', x + 34, y);
    const vne = AIRCRAFT.redlineVne / MS_PER_KT;
    if (ias > vne * 0.92) {
      g.fillStyle = HUD.warn;
      g.fillText('VNE', x + 30, y - 110);
    }
  }

  altitudeTape(g, x, y, altFt) {
    // tighter scale than the speed tape: feet need 20-ft gradings to read
    this.tape(g, x, y, 120, altFt, 'ft', 20, -1, 1.4);
    g.fillStyle = HUD.dim; g.textAlign = 'right';
    g.fillText('FT', x - 34, y);
  }

  headingTape(g, cx, y, heading) {
    const pxPerDeg = 3.4;
    g.strokeStyle = HUD.dim;
    g.fillStyle = HUD.ink;
    for (let d = -30; d <= 30; d++) {
      const deg = heading + d;
      const x = cx - d * pxPerDeg;
      const wrapped = wrapDegrees(deg);
      if (wrapped % 10 === 0) {
        const major = wrapped % 30 === 0 || compassLabel(wrapped).length === 1;
        g.beginPath();
        g.moveTo(x, y + 8);
        g.lineTo(x, y + (major ? 0 : 4));
        g.stroke();
        if (major) {
          g.textAlign = 'center';
          g.fillText(compassLabel(wrapped), x, y - 8);
        }
      }
    }
    g.fillStyle = HUD.gold;
    g.beginPath();
    g.moveTo(cx, y + 12);
    g.lineTo(cx - 5, y + 20);
    g.lineTo(cx + 5, y + 20);
    g.closePath();
    g.fill();
    // boxed digital heading under the tape, always legible
    g.fillStyle = HUD.panel;
    g.fillRect(cx - 24, y + 22, 48, 20);
    g.strokeStyle = HUD.accent;
    g.strokeRect(cx - 24, y + 22, 48, 20);
    g.fillStyle = HUD.ink;
    g.textAlign = 'center';
    g.fillText(String(Math.round(wrapDegrees(heading))).padStart(3, '0'), cx, y + 32);
  }

  attitudeMark(g, cx, cy, state) {
    const pitchDeg = (state.pitch * 180) / Math.PI;
    g.save();
    g.translate(cx, cy);
    g.rotate(-state.roll);
    g.strokeStyle = HUD.accent;
    g.lineWidth = 1.5;
    for (const d of [-20, -10, 10, 20]) {
      const y = (pitchDeg - d) * 3.2;
      const halfW = Math.abs(d) === 10 ? 26 : 44;
      g.beginPath();
      g.moveTo(-halfW, y); g.lineTo(-10, y);
      g.moveTo(10, y); g.lineTo(halfW, y);
      g.stroke();
    }
    g.strokeStyle = HUD.gold;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-34, 0); g.lineTo(-10, 0);
    g.moveTo(10, 0); g.lineTo(34, 0);
    g.stroke();
    g.restore();
  }

  slipBall(g, cx, cy, state) {
    const beta = clamp(state.aoa * 0 + (state.sideSlip || 0), -1, 1);
    g.strokeStyle = HUD.dim;
    g.strokeRect(cx - 26, cy - 7, 52, 14);
    g.fillStyle = HUD.ink;
    g.beginPath();
    g.arc(cx + beta * 22, cy, 4.5, 0, Math.PI * 2);
    g.fill();
  }

  statusBars(g, x, y, state) {
    const fuelFrac = state.fuel / AIRCRAFT.fuelCapacity;
    const healthFrac = clamp(state.damage, 0, 1); // 1 = flying clean, 0 = wreck
    bar(g, x, y, 150, 9, fuelFrac, fuelFrac < 0.18 ? HUD.warn : HUD.accent, 'FUEL');
    bar(g, x, y + 16, 150, 9, healthFrac, healthFrac < 0.35 ? HUD.warn : HUD.gold, 'AIRFRAME');
  }

  missionBanner(g, w, y, mission) {
    if (!mission) return;
    g.textAlign = 'right';
    g.fillStyle = HUD.ink;
    g.fillText(mission.label, w - 24, y);
    if (mission.detail) {
      g.fillStyle = HUD.dim;
      g.fillText(mission.detail, w - 24, y + 18);
    }
  }

  toast(g, w, y, message) {
    g.textAlign = 'center';
    g.fillStyle = HUD.gold;
    g.fillText(message, w / 2, y);
  }

  warnings(g, w, h, state) {
    const alerts = [];
    if (state.stalled) alerts.push(['STALL', HUD.warn]);
    else if (state.aoa * 180 / Math.PI > AIRCRAFT.stallHornDeg) alerts.push(['SPEED', HUD.warn]);
    if (state.fuel <= 0) alerts.push(['FUEL EMPTY', HUD.warn]);
    else if (state.fuel / AIRCRAFT.fuelCapacity < 0.15) alerts.push(['FUEL LOW', HUD.gold]);
    if (state.engineDead) alerts.push(['ENGINE', HUD.warn]);
    if (state.damage < 0.35) alerts.push(['AIRFRAME DAMAGED', HUD.warn]);
    const flashOn = Math.floor(this.flashPhase * 3) % 2 === 0;
    if (alerts.length && flashOn) {
      g.textAlign = 'center';
      g.font = '700 20px ui-monospace, Menlo, Consolas, monospace';
      alerts.forEach(([text, colour], i) => {
        g.fillStyle = colour;
        g.fillText(text, w / 2, 96 + i * 24);
      });
      g.font = HUD.tapeFont;
    }
  }
}

function bar(g, x, y, width, height, frac, colour, label) {
  g.fillStyle = HUD.panel;
  g.fillRect(x, y, width, height);
  g.fillStyle = colour;
  g.fillRect(x, y, width * clamp(frac, 0, 1), height);
  g.strokeStyle = HUD.dim;
  g.strokeRect(x, y, width, height);
  g.fillStyle = HUD.ink;
  g.textAlign = 'left';
  g.fillText(label, x + width + 8, y + height / 2);
}
