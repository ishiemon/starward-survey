// Procedural name tables for star systems, planets, and planetary sites.
// Pure data + deterministic helpers — zero DOM references.

export const SYSTEM_PREFIXES = [
  'VELA', 'CYGNUS', 'ORION', 'LYRA', 'AQUILA', 'DRACO', 'PERSEUS', 'CARINA',
  'CENTAUR', 'HYDRA', 'PUPPIS', 'CORVUS', 'TUCANA', 'PAVO', 'OCTANS', 'FORNAX',
  'CRUX', 'SERPENS', 'ALTAIR', 'DENEB', 'RIGEL', 'PROCYON', 'SIRIUS', 'VEGA',
  'CANOPUS', 'ANTARES', 'SPICA', 'ARCTURUS', 'CAPELLA', 'FOMALHAUT', 'POLARIS', 'MIRA-X',
];

export const SYSTEM_SUFFIXES = [
  'REACH', 'DRIFT', 'VEIL', 'CROSSING', 'GATE', 'ANCHOR', 'VERGE', 'BASIN',
  'SPIRE', 'WELL', 'RIFT', 'CROWN', 'SHOAL', 'GATEWAY', 'EXPANSE', 'FRONTIER',
  'HOLLOW', 'THRESHOLD', 'BEACON', 'EXTENT', 'PASS', 'SHELF', 'ARC', 'DEEP',
];

export const SYSTEM_TAGS = [
  'I', 'II', 'III', 'IV', 'V', 'VII', 'IX', 'XI', '1', '3', '4', '7', '9', '12',
];

export const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

export const SITE_ADJECTIVES = [
  'Sunken', 'Glass', 'Cinder', 'Singing', 'Gilded', 'Hollow', 'Frostbound', 'Ashen',
  'Velvet', 'Amber', 'Obsidian', 'Drifting', 'Starlit', 'Quiet', 'Broken', 'Luminous',
  'Twin', 'Ancient', 'Salt', 'Cobalt', 'Whispering', 'Rusted', 'Verdant', 'Crimson',
  'Magnetic', 'Tidal', 'Suspended', 'Submerged', 'Boreal', 'Solar', 'Basalt', 'Crystalline',
];

export const SITE_NOUNS = [
  'Astrolabe', 'Monolith', 'Crucible', 'Relay', 'Causeway', 'Vault', 'Pylon', 'Spire',
  'Atrium', 'Cistern', 'Harbor', 'Lens', 'Orrery', 'Kiln', 'Garden', 'Cradle',
  'Bell', 'Archive', 'Beacon', 'Trench', 'Grove', 'Citadel', 'Well', 'Anchor',
];

export function generateSystemNames(rng, count) {
  const prefixes = rng.shuffle(SYSTEM_PREFIXES);
  const suffixes = rng.shuffle(SYSTEM_SUFFIXES);
  const names = [];
  const used = new Set();

  for (let i = 0; i < count; i++) {
    let candidate = '';
    let tries = 0;
    while (!candidate || used.has(candidate)) {
      const p = prefixes[(i + tries) % prefixes.length];
      if (tries === 0 && i % 3 === 1) {
        const tag = SYSTEM_TAGS[(i + rng.int(0, SYSTEM_TAGS.length - 1)) % SYSTEM_TAGS.length];
        candidate = `${p}-${tag}`;
      } else {
        const s = suffixes[(i * 3 + tries) % suffixes.length];
        candidate = `${p} ${s}`;
      }
      tries += 1;
      if (tries > 40) {
        candidate = `${p}-${i + 1}`;
      }
    }
    used.add(candidate);
    names.push(candidate);
  }
  return names;
}

export function planetName(systemName, planetIndex) {
  const numeral = ROMAN_NUMERALS[planetIndex] ?? String(planetIndex + 1);
  return `${systemName} ${numeral}`;
}

export function generateSiteName(rng, kindDef, usedSet) {
  for (let tries = 0; tries < 24; tries++) {
    const adj = rng.pick(SITE_ADJECTIVES);
    const noun = tries < 10 ? kindDef.label : rng.pick(SITE_NOUNS);
    const name = `${adj} ${noun}`;
    if (!usedSet.has(name)) {
      usedSet.add(name);
      return name;
    }
  }
  const fallback = `${rng.pick(SITE_ADJECTIVES)} ${kindDef.label} ${usedSet.size + 1}`;
  usedSet.add(fallback);
  return fallback;
}
