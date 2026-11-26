// Driftwood Courier — every tunable number and colour in one place.
// Distances are metres, speeds m/s, angles radians unless a name says otherwise.

export const SEED = 0x51F2B3; // the archipelago is fixed: same coast every flight

export const WORLD = {
  size: 6400, // extent of the plotted square, centred on the origin
  segments: 160, // terrain grid resolution (40 m cells)
  seaLevel: 0,
  viewFar: 9000,
};

export const AIRCRAFT = {
  mass: 1150, // kg, typical bush taildragger with light cargo
  wingArea: 16.2, // m^2
  rho0: 1.225, // sea-level air density
  stallDeg: 15, // AoA where lift breaks down
  maxThrust: 5200, // N static at full throttle
  cleanCd0: 0.028,
  gearCd0: 0.012, // extra drag with gear down
  flapCd0: 0.018,
  kInduced: 0.055, // induced-drag factor
  fuelCapacity: 90, // kg (~120 L avgas)
  burnPerSec: 0.115, // kg/s at full throttle, scaled by air density
  gearHeight: 1.61, // lowest wheel point below the origin (main wheel axle -1.28, r 0.33)
  stallHornDeg: 11.5,
  redlineVne: 92, // never-exceed m/s
};

export const FLIGHT = {
  dt: 1 / 60, // fixed physics step
  maxPitchRate: 2.4,
  maxRollRate: 3.6,
  maxYawRate: 1.1,
  rollDamp: 3.3,
  pitchDamp: 2.6,
  yawDamp: 2.0,
  weatherVane: 2.2, // how eagerly the nose follows the airflow
  adverseYaw: 0.34, // rudder the ailerons steal from you
  pFactor: 0.22, // propwalk yaw at high throttle, low speed
  groundEffectBand: 14, // m AGL where cushion builds
  groundEffectGain: 0.38,
};

export const LAND = {
  goodVs: 1.4, // m/s vertical speed for a clean touchdown
  hardVs: 3.4, // beyond this the gear takes a hit
  smoothIas: 52, // ideal crossing speed, m/s
  alignPad: 6.5, // centreline tolerance, m
};

export const HUD = {
  tapeFont: '600 15px ui-monospace, Menlo, Consolas, monospace',
  ink: 'rgba(224,244,255,0.92)',
  accent: 'rgba(140,220,255,0.95)',
  dim: 'rgba(160,190,210,0.55)',
  warn: 'rgba(255,96,72,1)',
  gold: 'rgba(255,196,88,1)',
  panel: 'rgba(8,18,26,0.55)',
};

export const PALETTE = {
  skyZenith: 0x2a62a0,
  skyHorizon: 0xffc07a,
  sun: 0xffd9a0,
  fogLow: 0xf2b077,
  waterDeep: 0x0e3a4e,
  waterShallow: 0x2f8fa0,
  sand: 0xd8c48c,
  grass: 0x4c7a3d,
  grassDark: 0x35602f,
  rock: 0x6f675c,
  snow: 0xeef2f4,
  hullCream: 0xf2e3c2,
  hullRed: 0xc8402e,
  metal: 0x3a3f45,
  glass: 0x9cc4d8,
  ringGlow: 0xffb347,
  lampWarm: 0xffd28a,
  beaconRed: 0xff3b30,
};

export const MISSIONS = {
  timeBonusHalf: 260, // seconds of flight for courier/SAR decay
  ringPar: 118, // seconds for the ring course
  gradeMult: { A: 1.0, B: 0.85, C: 0.6, D: 0.35 },
  base: { courier: 1400, rings: 1200, sar: 1600 },
};

export const STORAGE_KEY = 'driftwood-courier-best-v1';
