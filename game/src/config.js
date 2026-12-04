// Tuning constants, screen IDs, world dimensions, and palette for STARWARD SURVEY.
// Pure data module — zero DOM references.

export const CANVAS = {
  width: 1280,
  height: 720,
};

export const WORLD = {
  width: 4200,
  height: 2800,
  margin: 140,
};

export const STEP = 1 / 60;

export const SCREENS = {
  TITLE: 'title',
  MAP: 'map',
  PLAY: 'play',
  ROUTE: 'route',
  RESULTS: 'results',
  PAUSED: 'paused',
};

export const SHIP = {
  length: 200,
  radius: 42,
  thrustAccel: 460,
  maxSpeed: 390,
  drag: 0.42,
  thrustFuelPerSec: 0.6,
  scanCost: 2,
  sampleCost: 2,
  scanDuration: 0.42,
  scanRadius: 380,
  sampleRadius: 155,
  startFuel: 82,
  baseMaxFuel: 120,
  upgradedMaxFuel: 160,
  maxHull: 100,
  invulnTime: 0.85,
};

export const HAZARDS = {
  droneDamage: 8,
  asteroidDamage: 5,
  stormHullPerSec: 6,
  stormFuelPerSec: 3,
  riftPull: 240,
  riftCoreDamagePerSec: 6,
  empRange: 260,
};

export const RARITY_FUEL = {
  common: 8,
  rich: 14,
  rare: 22,
  legendary: 36,
};

export const RARITY_LABELS = {
  common: 'COMMON',
  rich: 'RICH',
  rare: 'RARE',
  legendary: 'LEGENDARY',
};

export const RARITY_COLORS = {
  common: '#7dd3fc',
  rich: '#4ade80',
  rare: '#fbbf24',
  legendary: '#f472b6',
};

export const ROUTE_TYPES = {
  direct: { id: 'direct', label: 'DIRECT', solCost: 1, riskLabel: 'LOW RISK' },
  slingshot: { id: 'slingshot', label: 'SLINGSHOT', solCost: 1, riskLabel: 'STORM RISK' },
  long: { id: 'long', label: 'LONG WAY', solCost: 2, riskLabel: 'ANOMALY CHANCE' },
};

export const PALETTE = {
  bgDeep: '#050811',
  bgPanel: 'rgba(9, 16, 30, 0.88)',
  bgPanelSolid: '#0b1324',
  border: 'rgba(88, 180, 255, 0.34)',
  borderBright: 'rgba(56, 232, 255, 0.72)',
  cyan: '#38e8ff',
  amber: '#ffb43b',
  emerald: '#34d399',
  crimson: '#ff4d6d',
  violet: '#b366ff',
  gold: '#ffd166',
  textBright: '#eef6ff',
  textMuted: '#94a8c4',
  textDim: '#5b6f8d',
};
