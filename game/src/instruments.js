// instruments.js — steam gauges on the cockpit panel, drawn to a canvas that
// textures the real 3D dashboard: attitude, altimeter, ASI, turn coordinator,
// fuel and RPM. They wiggle with the flight state, so they look flown.

import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT } from './config.js';

const MS_PER_KT = 0.5144;
const M_PER_FT = 0.3048;

export function buildPanel(planeRoot) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.52),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  panel.position.set(0, 0.5, 1.42);
  panel.rotation.x = -0.42;
  planeRoot.add(panel);

  // glareshield so the panel sits in the cockpit, not floating
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.06, 0.22),
    new THREE.MeshLambertMaterial({ color: 0x24282d, flatShading: true }),
  );
  shield.position.set(0, 0.8, 1.44);
  planeRoot.add(shield);

  return { ctx, texture, canvas };
}

export function drawInstruments(ctx, canvas, state) {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = '#141a1e';
  ctx.fillRect(0, 0, w, h);
  const cells = [
    [0, 0, 'ADI'], [1, 0, 'ALT'], [2, 0, 'ASI'],
    [0, 1, 'TC'], [1, 1, 'FUEL'], [2, 1, 'RPM'],
  ];
  const cw = w / 3, ch = h / 2;
  for (const [cx, cy, kind] of cells) {
    gaugeFrame(ctx, cx * cw, cy * ch, cw, ch);
    const ccx = cx * cw + cw / 2, ccy = cy * ch + ch / 2;
    const r = Math.min(cw, ch) * 0.36;
    switch (kind) {
      case 'ADI': drawAdi(ctx, ccx, ccy, r, state); break;
      case 'ALT': drawNeedleDial(ctx, ccx, ccy, r, state.pos.y / M_PER_FT / 1000, '#e8e4d8'); break;
      case 'ASI': drawAsi(ctx, ccx, ccy, r, state.airspeed / MS_PER_KT); break;
      case 'TC': drawTurnCoordinator(ctx, ccx, ccy, r, state); break;
      case 'FUEL': drawFuel(ctx, ccx, ccy, r, state.fuel / AIRCRAFT.fuelCapacity); break;
      case 'RPM': drawNeedleDial(ctx, ccx, ccy, r, state.rpm * 0.97, state.rpm > 0.9 ? '#ff8a60' : '#e8e4d8'); break;
    }
  }
  ctx.fillStyle = '#7d8a94';
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.fillText('DRIFTWOOD AVIONICS', 8, h - 6);
}

function gaugeFrame(ctx, x, y, w, h) {
  ctx.strokeStyle = '#2c343b';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  ctx.fillStyle = '#0b0f12';
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#39434c';
  ctx.stroke();
}

function drawAdi(ctx, cx, cy, r, state) {
  const pitchDeg = (state.pitch * 180) / Math.PI;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  ctx.fillStyle = '#3f6f9e';
  ctx.fillRect(-r, -r, r * 2, r + pitchDeg * 1.6);
  ctx.fillStyle = '#7a5330';
  ctx.fillRect(-r, pitchDeg * 1.6, r * 2, r);
  ctx.strokeStyle = '#f2ecd8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-r, pitchDeg * 1.6); ctx.lineTo(r, pitchDeg * 1.6);
  ctx.stroke();
  ctx.lineWidth = 1;
  for (const d of [-20, -10, 10, 20]) {
    const yy = pitchDeg * 1.6 - d * 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, yy); ctx.lineTo(6, yy);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd257';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.2, cy);
  ctx.moveTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
}

function drawNeedleDial(ctx, cx, cy, r, frac, colour) {
  const ang = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  tickRing(ctx, cx, cy, r);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(ang) * r * 0.82, cy + Math.sin(ang) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawAsi(ctx, cx, cy, r, kt) {
  const frac = Math.min(1, kt / 120);
  const ang = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  tickRing(ctx, cx, cy, r);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#3fa060';
  arcSpan(ctx, cx, cy, r * 0.9, -Math.PI * 0.75 + (45 / 120) * Math.PI * 1.5, -Math.PI * 0.75 + (95 / 120) * Math.PI * 1.5);
  ctx.strokeStyle = '#d84f3a';
  arcSpan(ctx, cx, cy, r * 0.9, -Math.PI * 0.75 + (105 / 120) * Math.PI * 1.5, -Math.PI * 0.75 + Math.PI * 1.5);
  ctx.strokeStyle = '#f0ead8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(ang) * r * 0.78, cy + Math.sin(ang) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#f0ead8';
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(kt), cx, cy + r * 0.55);
}

function drawTurnCoordinator(ctx, cx, cy, r, state) {
  const rate = state.yawRate || 0;
  ctx.strokeStyle = '#e8e4d8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.7, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rate * 0.9);
  ctx.fillStyle = '#e8e4d8';
  ctx.fillRect(-2, -r * 0.75, 4, r * 0.75);
  ctx.restore();
  const slip = state.sideSlip || 0;
  ctx.fillStyle = '#f0ead8';
  ctx.beginPath();
  ctx.arc(cx + Math.max(-1, Math.min(1, slip)) * r * 0.4, cy + r * 0.55, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a646e';
  ctx.strokeRect(cx - r * 0.5, cy + r * 0.42, r, 12);
}

function drawFuel(ctx, cx, cy, r, frac) {
  tickRing(ctx, cx, cy, r);
  const ang = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = frac < 0.15 ? '#d84f3a' : '#e8e4d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(ang) * r * 0.8, cy + Math.sin(ang) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#8b98a2';
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('E', cx - r * 0.7, cy + r * 0.6);
  ctx.fillText('F', cx + r * 0.7, cy + r * 0.6);
}

function tickRing(ctx, cx, cy, r) {
  ctx.strokeStyle = '#96a2ac';
  ctx.lineWidth = 1.4;
  for (let i = 0; i <= 10; i++) {
    const ang = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = i % 5 === 0 ? 0.72 : 0.82;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r * inner, cy + Math.sin(ang) * r * inner);
    ctx.lineTo(cx + Math.cos(ang) * r * 0.95, cy + Math.sin(ang) * r * 0.95);
    ctx.stroke();
  }
}

function arcSpan(ctx, cx, cy, r, a0, a1) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, a0, a1);
  ctx.stroke();
}
