// Handcrafted, verified-solvable vaults + deterministic Daily Vault generator.
// Logical world size: 960 x 560 with 24px outer perimeter walls.

export const WORLD_W = 960;
export const WORLD_H = 560;
export const WALL_T = 24;


// Original biome visual palettes (no external assets). Each 25-vault region
// gets its own floor/wall/lighting identity in both 2D and Three.js renderers.
export const BIOMES = [
  { id:0, name:'Emerald Courtyard', accent:'#10b981', accent2:'#2dd4bf', torch:'#5eead4',
    floor:['#1d3a2e','#224233','#274a38','#1a3328'], grout:'rgba(4,20,14,0.8)',
    wallTop:'#3f6b52', wallFront:'#274736', wallSide:'rgba(167,243,208,0.35)',
    bg:['#173528','#0e241b','#07140f'], fog:'#0e241b', hemiSky:'#bbf7d0', hemiGround:'#14532d', sun:'#fef9c3' },
  { id:1, name:'Sandstone Keep', accent:'#f59e0b', accent2:'#fbbf24', torch:'#fbbf24',
    floor:['#4a3823','#544026','#5d472b','#42311e'], grout:'rgba(30,18,6,0.8)',
    wallTop:'#8a6a3b', wallFront:'#5f4726', wallSide:'rgba(254,243,199,0.35)',
    bg:['#3d2c17','#2a1e0f','#171006'], fog:'#2a1e0f', hemiSky:'#fde68a', hemiGround:'#78350f', sun:'#fff7ed' },
  { id:2, name:'Obsidian Foundry', accent:'#f97316', accent2:'#ef4444', torch:'#fb923c',
    floor:['#241a1c','#2b1f22','#332428','#1e1517'], grout:'rgba(12,4,4,0.85)',
    wallTop:'#4a3238', wallFront:'#2e1f24', wallSide:'rgba(254,215,170,0.3)',
    bg:['#2b1712','#1c0f0c','#0d0605'], fog:'#1c0f0c', hemiSky:'#fed7aa', hemiGround:'#431407', sun:'#ffedd5' },
  { id:3, name:'Astral Vaults', accent:'#a78bfa', accent2:'#818cf8', torch:'#c4b5fd',
    floor:['#232046','#282352','#2e2960','#1e1b3d'], grout:'rgba(10,6,32,0.85)',
    wallTop:'#4c4585', wallFront:'#322c5c', wallSide:'rgba(221,214,254,0.38)',
    bg:['#1e1b4b','#151238','#0a0820'], fog:'#151238', hemiSky:'#ddd6fe', hemiGround:'#312e81', sun:'#ede9fe' },
];
export function biomeForLevel(level) {
  if (!level) return BIOMES[0];
  if (typeof level.biomeId === 'number') return BIOMES[Math.min(3, Math.max(0, level.biomeId))];
  const byName = BIOMES.find((b) => b.name === level.biome);
  if (byName) return byName;
  const m = String(level.id || '').match(/^v-(\d+)$/);
  if (m) return BIOMES[Math.min(3, Math.floor((Number(m[1]) - 1) / 25))];
  return BIOMES[3]; // Daily vault uses Astral identity
}

export const PERIMETER_WALLS = [
  { x: 0, y: 0, w: WORLD_W, h: WALL_T },
  { x: 0, y: WORLD_H - WALL_T, w: WORLD_W, h: WALL_T },
  { x: 0, y: WALL_T, w: WALL_T, h: WORLD_H - WALL_T * 2 },
  { x: WORLD_W - WALL_T, y: WALL_T, w: WALL_T, h: WORLD_H - WALL_T * 2 },
];

export const LEVELS = [
  // 01: Teaches Echo holding a single pressure plate to open a door.
  {
    id: 'v-1',
    code: 'V-01',
    name: 'The Turnstile',
    loopTime: 14,
    maxEchoes: 2,
    parEchoes: 1,
    reward: 80,
    spawn: { x: 110, y: 280 },
    extract: { x: 110, y: 465, r: 34 },
    core: { x: 775, y: 280 },
    chips: [{ x: 640, y: 120 }],
    walls: [
      { x: 460, y: 24, w: 28, h: 196 },
      { x: 460, y: 340, w: 28, h: 196 },
      { x: 24, y: 375, w: 220, h: 24 },
      { x: 320, y: 375, w: 140, h: 24 },
    ],
    plates: [
      { id: 'A', x: 315, y: 150, r: 26, color: '#22d3ee' },
    ],
    doors: [
      { x: 464, y: 220, w: 20, h: 120, requires: ['A'], color: '#22d3ee' },
    ],
    lasers: [],
    guards: [],
    hint: 'Stand on plate A, press R to lock your Echo there, then walk through the open door to grab the Core and extract.',
    hintPoints: [
      { x: 315, y: 150, label: 'ECHO 1' },
      { x: 775, y: 280, label: 'CORE' },
      { x: 110, y: 465, label: 'EXIT' },
    ],
  },

  // 02: Introduces laser gate controlled by plate + Echo blocking.
  {
    id: 'v-2',
    code: 'V-02',
    name: 'Crossfire',
    loopTime: 15,
    maxEchoes: 2,
    parEchoes: 1,
    reward: 100,
    spawn: { x: 110, y: 280 },
    extract: { x: 845, y: 460, r: 34 },
    core: { x: 810, y: 120 },
    chips: [{ x: 480, y: 465 }],
    walls: [
      { x: 330, y: 24, w: 26, h: 165 },
      { x: 330, y: 370, w: 26, h: 166 },
      { x: 615, y: 170, w: 26, h: 220 },
    ],
    plates: [
      { id: 'A', x: 200, y: 115, r: 26, color: '#f59e0b' },
    ],
    doors: [],
    lasers: [
      { x1: 343, y1: 189, x2: 343, y2: 370, disabledBy: ['A'], blockable: true, color: '#ef4444' },
      { x1: 641, y1: 280, x2: 936, y2: 280, disabledBy: ['A'], blockable: true, color: '#ef4444' },
    ],
    guards: [],
    hint: 'Hold plate A with Echo 1 to kill both laser walls. Run around the center pillar to grab the Core and reach the exit.',
    hintPoints: [
      { x: 200, y: 115, label: 'ECHO 1' },
      { x: 810, y: 120, label: 'CORE' },
      { x: 845, y: 460, label: 'EXIT' },
    ],
  },

  // 03: Two simultaneous plates (A + B) required to unlock the vault door.
  {
    id: 'v-3',
    code: 'V-03',
    name: 'Twin Locks',
    loopTime: 16,
    maxEchoes: 3,
    parEchoes: 2,
    reward: 130,
    spawn: { x: 110, y: 280 },
    extract: { x: 110, y: 100, r: 34 },
    core: { x: 790, y: 280 },
    chips: [{ x: 790, y: 105 }, { x: 790, y: 455 }],
    walls: [
      { x: 560, y: 24, w: 28, h: 196 },
      { x: 560, y: 340, w: 28, h: 196 },
      { x: 245, y: 180, w: 120, h: 24 },
      { x: 245, y: 356, w: 120, h: 24 },
    ],
    plates: [
      { id: 'A', x: 400, y: 105, r: 26, color: '#22d3ee' },
      { id: 'B', x: 400, y: 455, r: 26, color: '#f59e0b' },
    ],
    doors: [
      { x: 564, y: 220, w: 20, h: 120, requires: ['A', 'B'], color: '#10b981' },
    ],
    lasers: [],
    guards: [],
    hint: 'Park Echo 1 on plate A and Echo 2 on plate B. On your third run, both locks stay open for the vault grab.',
    hintPoints: [
      { x: 400, y: 105, label: 'ECHO 1' },
      { x: 400, y: 455, label: 'ECHO 2' },
      { x: 790, y: 280, label: 'CORE' },
    ],
  },

  // 04: Introduces patrolling guard + cycling laser curtain.
  {
    id: 'v-4',
    code: 'V-04',
    name: 'Night Watch',
    loopTime: 16,
    maxEchoes: 3,
    parEchoes: 1,
    reward: 150,
    spawn: { x: 105, y: 455 },
    extract: { x: 845, y: 455, r: 34 },
    core: { x: 480, y: 110 },
    chips: [{ x: 145, y: 110 }],
    walls: [
      // Enclosed upper vault wall sealing the Core & Intel chamber (laser guards center doorway x:380..580)
      { x: 24, y: 215, w: 356, h: 24 },
      { x: 580, y: 215, w: 356, h: 24 },
      // Decorative framing pillars in the lower courtyard dividing Foyer, Patrol Hall, and Extract
      { x: 260, y: 239, w: 24, h: 126 },
      { x: 676, y: 239, w: 24, h: 126 },
      { x: 260, y: 470, w: 24, h: 66 },
      { x: 676, y: 470, w: 24, h: 66 },
      // Central cover block inside the patrol hall
      { x: 420, y: 315, w: 120, h: 24 },
    ],
    plates: [
      { id: 'A', x: 150, y: 320, r: 25, color: '#22d3ee' },
    ],
    doors: [],
    lasers: [
      { x1: 380, y1: 227, x2: 580, y2: 227, disabledBy: ['A'], blockable: true, color: '#ef4444' },
    ],
    guards: [
      {
        waypoints: [{ x: 345, y: 420 }, { x: 615, y: 420 }],
        speed: 86,
        range: 185,
        fovDeg: 56,
        pauseSec: 0.45,
      },
    ],
    hint: 'Park Echo 1 on plate A to shut off the vault gate laser, slip past the patrolling sentinel, grab the Core & Intel, then extract on the right.',
    hintPoints: [
      { x: 150, y: 320, label: 'ECHO 1' },
      { x: 480, y: 110, label: 'CORE' },
      { x: 845, y: 455, label: 'EXIT' },
    ],
  },

  // 05: The Decoy — baiting a guard cone directly with an Echo + timed laser.
  {
    id: 'v-5',
    code: 'V-05',
    name: 'The Decoy',
    loopTime: 16,
    maxEchoes: 3,
    parEchoes: 2,
    reward: 175,
    spawn: { x: 110, y: 280 },
    extract: { x: 850, y: 280, r: 34 },
    core: { x: 540, y: 110 },
    chips: [{ x: 540, y: 450 }],
    walls: [
      { x: 300, y: 120, w: 26, h: 120 },
      { x: 300, y: 320, w: 26, h: 120 },
      { x: 650, y: 24, w: 26, h: 186 },
      { x: 650, y: 350, w: 26, h: 186 },
    ],
    plates: [
      { id: 'A', x: 375, y: 465, r: 25, color: '#22d3ee' },
    ],
    doors: [
      { x: 654, y: 210, w: 18, h: 140, requires: ['A'], color: '#22d3ee' },
    ],
    lasers: [
      { x1: 313, y1: 240, x2: 313, y2: 320, cycle: [2.2, 1.8, 0], blockable: true, color: '#ef4444' },
    ],
    guards: [
      {
        waypoints: [{ x: 470, y: 195 }, { x: 470, y: 365 }],
        speed: 96,
        range: 205,
        fovDeg: 62,
        pauseSec: 0.4,
      },
    ],
    hint: 'Echoes safely lure guard vision cones and hold plates. Park Echo 1 on A, then time your dash through the center laser.',
    hintPoints: [
      { x: 375, y: 465, label: 'ECHO 1' },
      { x: 540, y: 110, label: 'CORE' },
      { x: 850, y: 280, label: 'EXIT' },
    ],
  },

  // 06: Relay Run — Echo 1 opens chamber for Echo 2, Echo 2 opens Vault for You.
  {
    id: 'v-6',
    code: 'V-06',
    name: 'Relay Run',
    loopTime: 18,
    maxEchoes: 3,
    parEchoes: 2,
    reward: 210,
    spawn: { x: 100, y: 460 },
    extract: { x: 100, y: 100, r: 34 },
    core: { x: 830, y: 120 },
    chips: [{ x: 480, y: 105 }, { x: 830, y: 460 }],
    walls: [
      { x: 290, y: 24, w: 26, h: 356 },
      { x: 600, y: 180, w: 26, h: 356 },
      { x: 290, y: 380, w: 26, h: 20 },
    ],
    plates: [
      { id: 'A', x: 170, y: 280, r: 25, color: '#22d3ee' },
      { id: 'B', x: 455, y: 455, r: 25, color: '#f59e0b' },
    ],
    doors: [
      { x: 294, y: 400, w: 18, h: 136, requires: ['A'], color: '#22d3ee' },
      { x: 604, y: 24, w: 18, h: 156, requires: ['B'], color: '#f59e0b' },
    ],
    lasers: [],
    guards: [
      {
        waypoints: [{ x: 450, y: 145 }, { x: 450, y: 330 }],
        speed: 86,
        range: 175,
        fovDeg: 55,
        pauseSec: 0.35,
      },
    ],
    hint: 'Chain the locks: Echo 1 holds A to let Echo 2 reach B. Once Echo 2 holds B, sprint across the top to the Core!',
    hintPoints: [
      { x: 170, y: 280, label: 'ECHO 1' },
      { x: 455, y: 455, label: 'ECHO 2' },
      { x: 830, y: 120, label: 'CORE' },
    ],
  },

  // 07: Grand Gallery — Multi-room museum with 2 guards, 3 plates, laser wall.
  {
    id: 'v-7',
    code: 'V-07',
    name: 'Grand Gallery',
    loopTime: 18,
    maxEchoes: 4,
    parEchoes: 2,
    reward: 250,
    spawn: { x: 96, y: 280 },
    extract: { x: 96, y: 280, r: 34 },
    core: { x: 845, y: 280 },
    chips: [{ x: 480, y: 74 }, { x: 480, y: 486 }],
    walls: [
      { x: 280, y: 24, w: 24, h: 145 },
      { x: 280, y: 391, w: 24, h: 145 },
      { x: 660, y: 24, w: 24, h: 186 },
      { x: 660, y: 350, w: 24, h: 186 },
      { x: 440, y: 225, w: 80, h: 110 },
      // Low stealth cover walls shielding the top & bottom Intel chips from guard vision cones
      { x: 430, y: 118, w: 100, h: 18 },
      { x: 430, y: 424, w: 100, h: 18 },
    ],
    plates: [
      { id: 'A', x: 365, y: 78, r: 24, color: '#22d3ee' },
      { id: 'B', x: 365, y: 482, r: 24, color: '#f59e0b' },
    ],
    doors: [
      { x: 664, y: 210, w: 18, h: 140, requires: ['A', 'B'], color: '#10b981' },
    ],
    lasers: [
      { x1: 292, y1: 169, x2: 292, y2: 391, cycle: [2.4, 2.0, 0.5], blockable: true, color: '#ef4444' },
    ],
    guards: [
      {
        waypoints: [{ x: 585, y: 178 }, { x: 355, y: 178 }],
        speed: 82,
        range: 155,
        fovDeg: 48,
        pauseSec: 0.45,
      },
      {
        waypoints: [{ x: 355, y: 382 }, { x: 585, y: 382 }],
        speed: 82,
        range: 155,
        fovDeg: 48,
        pauseSec: 0.45,
      },
    ],
    hint: 'Same start and exit pad! Echo 1 holds A (top) and Echo 2 holds B (bottom). Slip behind the cover walls to grab both Intel Chips safely, then dash through the vault!',
    hintPoints: [
      { x: 365, y: 78, label: 'ECHO 1' },
      { x: 365, y: 482, label: 'ECHO 2' },
      { x: 845, y: 280, label: 'CORE' },
    ],
  },

  // 08: Omega Vault — Climax heist with 3 plates, 2 guards, sweeping laser defenses.
  {
    id: 'v-8',
    code: 'V-08',
    name: 'Omega Vault',
    loopTime: 20,
    maxEchoes: 4,
    parEchoes: 3,
    reward: 350,
    spawn: { x: 96, y: 468 },
    extract: { x: 860, y: 96, r: 34 },
    core: { x: 480, y: 280 },
    chips: [{ x: 110, y: 100 }, { x: 850, y: 465 }],
    walls: [
      { x: 350, y: 165, w: 24, h: 230 },
      { x: 586, y: 165, w: 24, h: 230 },
      { x: 350, y: 165, w: 72, h: 24 },
      { x: 538, y: 165, w: 72, h: 24 },
      { x: 350, y: 371, w: 260, h: 24 },
    ],
    plates: [
      { id: 'A', x: 190, y: 280, r: 24, color: '#22d3ee' },
      { id: 'B', x: 480, y: 95, r: 24, color: '#f59e0b' },
      { id: 'C', x: 760, y: 280, r: 24, color: '#10b981' },
    ],
    doors: [
      { x: 422, y: 169, w: 116, h: 18, requires: ['A', 'B'], color: '#f59e0b' },
    ],
    lasers: [
      { x1: 685, y1: 24, x2: 685, y2: 180, disabledBy: ['C'], blockable: true, color: '#ef4444' },
      { x1: 265, y1: 395, x2: 265, y2: 536, cycle: [2.0, 2.0, 0], blockable: true, color: '#ef4444' },
    ],
    guards: [
      {
        waypoints: [{ x: 240, y: 105 }, { x: 640, y: 105 }],
        speed: 100,
        range: 180,
        fovDeg: 54,
        pauseSec: 0.35,
      },
      {
        waypoints: [{ x: 690, y: 465 }, { x: 310, y: 465 }],
        speed: 100,
        range: 180,
        fovDeg: 54,
        pauseSec: 0.35,
      },
    ],
    hint: 'Coordinate three Echoes: A + B crack the central Omega Chamber, C kills the exit laser. Final run takes the Core straight to extraction!',
    hintPoints: [
      { x: 190, y: 280, label: 'ECHO 1' },
      { x: 480, y: 95, label: 'ECHO 2' },
      { x: 760, y: 280, label: 'ECHO 3' },
    ],
  },
];

// Simple deterministic PRNG for procedural vaults & Daily Vault.
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const BIOME_NAMES = [
  'Emerald Courtyard',
  'Sandstone Keep',
  'Obsidian Foundry',
  'Astral Vaults',
];

const VAULT_PREFIXES = [
  'Echo', 'Iron', 'Cipher', 'Gilded', 'Shadow', 'Amber', 'Obsidian', 'Prism',
  'Silent', 'Clockwork', 'Nexus', 'Phantom', 'Runic', 'Vaulted', 'Solar', 'Apex',
];

const VAULT_NOUNS = [
  'Gate', 'Chamber', 'Corridor', 'Crossing', 'Lock', 'Bastion', 'Citadel', 'Spire',
  'Relic', 'Archive', 'Bridge', 'Sanctum', 'Relay', 'Crucible', 'Bunker', 'Core',
];

// Mirror a generated vault horizontally (right-to-left reverse assault!)
function mirrorLevelX(lv) {
  const mx = (x) => WORLD_W - x;
  lv.spawn = { x: mx(lv.spawn.x), y: lv.spawn.y };
  lv.extract = { x: mx(lv.extract.x), y: lv.extract.y, r: lv.extract.r };
  lv.core = { x: mx(lv.core.x), y: lv.core.y };
  lv.chips = lv.chips.map((c) => ({ x: mx(c.x), y: c.y }));
  lv.walls = lv.walls.map((w) => ({ x: WORLD_W - w.x - w.w, y: w.y, w: w.w, h: w.h }));
  lv.plates = lv.plates.map((p) => ({ ...p, x: mx(p.x) }));
  lv.doors = lv.doors.map((d) => ({ ...d, x: WORLD_W - d.x - d.w }));
  lv.lasers = lv.lasers.map((l) => ({ ...l, x1: mx(l.x1), x2: mx(l.x2) }));
  lv.guards = lv.guards.map((g) => ({
    ...g,
    waypoints: g.waypoints.map((wp) => ({ x: mx(wp.x), y: wp.y })),
  }));
  lv.hintPoints = lv.hintPoints.map((hp) => ({ ...hp, x: mx(hp.x) }));
}

// Generate V-09 through V-100 across 12 distinct puzzle archetypes (total 100 unique vaults!)
(function appendCampaignVaults() {
  for (let num = 9; num <= 100; num++) {
    const rng = seededRandom(num * 7919 + 1337);
    const tier = Math.floor((num - 1) / 25); // 0..3
    const flipY = (Math.floor((num - 9) / 12) + (num % 2)) % 2 === 1;
    const flipX = num % 5 === 0 || (num >= 35 && num % 3 === 0);
    const archetype = (num - 9) % 12;
    const code = `V-${String(num).padStart(2, '0')}`;
    const name = `${VAULT_PREFIXES[(num * 3 + tier) % VAULT_PREFIXES.length]} ${VAULT_NOUNS[(num * 5 + archetype) % VAULT_NOUNS.length]}`;
    const maxEchoes = num < 20 ? 3 : num < 60 ? 3 : 4;
    const reward = 110 + num * 6;
    const loopTime = 16 + Math.min(10, Math.floor(num / 14));

    const py = (y) => (flipY ? WORLD_H - y : y);
    const guardSpeed = 76 + Math.min(68, Math.floor(num * 0.65));
    const guardRange = 150 + Math.min(48, tier * 12);
    const fov = 48 + Math.min(12, tier * 3);

    let spawn = { x: 105, y: 280 };
    let extract = { x: 855, y: py(115), r: 34 };
    let core = { x: 780, y: py(425) };
    let parEchoes = num < 30 ? 1 : num < 70 ? 2 : 3;
    let hint = '';
    const walls = [];
    const plates = [];
    const doors = [];
    const lasers = [];
    const guards = [];
    const chips = [];

    if (archetype === 0) {
      // Twin-Wing Bulkhead
      walls.push(
        { x: 540, y: 24, w: 26, h: 190 },
        { x: 540, y: 346, w: 26, h: 190 },
        { x: 255, y: 205, w: 24, h: 150 }
      );
      plates.push({ id: 'A', x: 395, y: py(120), r: 25, color: '#22d3ee' });
      if (num >= 18) {
        plates.push({ id: 'B', x: 395, y: py(440), r: 25, color: '#f59e0b' });
        doors.push({ x: 544, y: 214, w: 18, h: 132, requires: ['A', 'B'], color: '#10b981' });
        parEchoes = 2;
        hint = 'Trick: Split Locks — Echo 1 holds A and Echo 2 holds B simultaneously to drop the bulkhead door.';
      } else {
        doors.push({ x: 544, y: 214, w: 18, h: 132, requires: ['A'], color: '#22d3ee' });
        parEchoes = 1;
        hint = 'Trick: Quick Lock — Drop an Echo on Plate A, then sprint through the center bulkhead.';
      }
      chips.push({ x: 470, y: py(445) });
      if (num >= 40) chips.push({ x: 760, y: py(130) });
      guards.push({
        waypoints: [{ x: 655, y: 165 }, { x: 655, y: 395 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.4,
      });
    } else if (archetype === 1) {
      // Staggered Laser Gauntlet
      walls.push(
        { x: 330, y: 24, w: 26, h: 165 },
        { x: 330, y: 370, w: 26, h: 166 },
        { x: 615, y: 170, w: 26, h: 220 }
      );
      plates.push({ id: 'A', x: 195, y: py(125), r: 25, color: '#f59e0b' });
      lasers.push({ x1: 343, y1: 189, x2: 343, y2: 370, disabledBy: ['A'], blockable: true, color: '#ef4444' });
      lasers.push({
        x1: 628, y1: 24, x2: 628, y2: 170,
        cycle: [Math.max(1.4, 2.3 - tier * 0.22), 1.6, rng() * 2],
        blockable: true, color: '#ef4444',
      });
      chips.push({ x: 485, y: py(445) });
      parEchoes = 1;
      hint = 'Trick: Laser Rhythm — Hold Plate A to kill the first gate, then dash the cycling beam on beat.';
      guards.push({
        waypoints: [{ x: 475, y: 150 }, { x: 475, y: 355 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.42,
      });
    } else if (archetype === 2) {
      // Central Citadel — Core is locked INSIDE the center box!
      spawn = { x: 96, y: py(465) };
      core = { x: 480, y: 280 };
      extract = { x: 860, y: py(96), r: 34 };
      walls.push(
        { x: 355, y: 165, w: 24, h: 230 },
        { x: 581, y: 165, w: 24, h: 230 },
        { x: 355, y: 165, w: 72, h: 24 },
        { x: 533, y: 165, w: 72, h: 24 },
        { x: 355, y: 371, w: 250, h: 24 }
      );
      plates.push({ id: 'A', x: 185, y: 280, r: 24, color: '#22d3ee' });
      plates.push({ id: 'B', x: 765, y: 280, r: 24, color: '#f59e0b' });
      doors.push({ x: 427, y: 169, w: 106, h: 18, requires: ['A', 'B'], color: '#f59e0b' });
      chips.push({ x: 115, y: py(110) }, { x: 845, y: py(455) });
      parEchoes = 2;
      hint = 'Trick: Center Siege — The Core is sealed in the middle box. Flank left & right with two Echoes to open the top hatch!';
      guards.push({
        waypoints: [{ x: 255, y: 98 }, { x: 705, y: 98 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.35,
      });
      if (num >= 35) {
        guards.push({
          waypoints: [{ x: 705, y: 462 }, { x: 255, y: 462 }],
          speed: Math.round(guardSpeed * 0.9), range: guardRange, fovDeg: fov, pauseSec: 0.38,
        });
      }
    } else if (archetype === 3) {
      // Split Decks (North / South horizontal wall!)
      spawn = { x: 105, y: py(445) };
      core = { x: 825, y: py(110) };
      extract = { x: 110, y: py(110), r: 34 };
      walls.push(
        { x: 24, y: 268, w: 396, h: 24 },
        { x: 540, y: 268, w: 396, h: 24 },
        { x: 295, y: py(120) - (flipY ? 24 : 0), w: 24, h: 100 }
      );
      plates.push({ id: 'A', x: 790, y: py(445), r: 25, color: '#22d3ee' });
      lasers.push({ x1: 420, y1: 280, x2: 540, y2: 280, disabledBy: ['A'], blockable: true, color: '#ef4444' });
      chips.push({ x: 480, y: py(455) }, { x: 645, y: py(110) });
      parEchoes = 1;
      hint = 'Trick: Two Decks — Leave Echo 1 on the far lower plate to drop the central floor laser, then sprint the upper deck!';
      guards.push({
        waypoints: [{ x: 350, y: py(190) }, { x: 760, y: py(190) }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.4,
      });
      if (num >= 45) {
        guards.push({
          waypoints: [{ x: 680, y: py(370) }, { x: 260, y: py(370) }],
          speed: Math.round(guardSpeed * 0.88), range: guardRange, fovDeg: fov, pauseSec: 0.4,
        });
      }
    } else if (archetype === 4) {
      // U-Turn Return Heist (Spawn & Extract on same side!)
      spawn = { x: 105, y: py(455) };
      extract = { x: 105, y: py(105), r: 34 };
      core = { x: 830, y: py(455) };
      walls.push(
        { x: 24, y: 268, w: 616, h: 24 },
        { x: 350, y: py(360) - 20, w: 26, h: 80 },
        { x: 350, y: py(195) - 20, w: 26, h: 80 }
      );
      plates.push({ id: 'A', x: 790, y: py(115), r: 25, color: '#22d3ee' });
      doors.push({ x: 640, y: 271, w: 120, h: 18, requires: ['A'], color: '#22d3ee' });
      chips.push({ x: 515, y: py(455) }, { x: 515, y: py(105) });
      parEchoes = 1;
      hint = 'Trick: U-Turn Loop — Spawn and Exit share the left wall. Park Echo 1 inside the top wing, then loop around for the Core!';
      guards.push({
        waypoints: [{ x: 680, y: py(380) }, { x: 240, y: py(380) }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.42,
      });
    } else if (archetype === 5) {
      // Zig-Zag S-Maze
      spawn = { x: 96, y: py(110) };
      core = { x: 845, y: py(110) };
      extract = { x: 845, y: py(455), r: 34 };
      walls.push(
        { x: 270, y: 24, w: 24, h: 360 },
        { x: 485, y: 176, w: 24, h: 360 },
        { x: 700, y: 24, w: 24, h: 360 }
      );
      plates.push({ id: 'A', x: 175, y: py(455), r: 24, color: '#22d3ee' });
      plates.push({ id: 'B', x: 390, y: py(115), r: 24, color: '#f59e0b' });
      lasers.push({ x1: 282, y1: 384, x2: 282, y2: 536, disabledBy: ['A'], blockable: true, color: '#ef4444' });
      doors.push({ x: 703, y: 384, w: 18, h: 152, requires: ['B'], color: '#f59e0b' });
      chips.push({ x: 595, y: py(455) });
      parEchoes = 2;
      hint = 'Trick: S-Curve Baffles — Echo 1 drops the first laser, Echo 2 unlocks the last corridor. Weave fast!';
      guards.push({
        waypoints: [{ x: 385, y: 195 }, { x: 385, y: 420 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.4,
      });
      if (num >= 50) {
        guards.push({
          waypoints: [{ x: 595, y: 380 }, { x: 595, y: 120 }],
          speed: Math.round(guardSpeed * 0.9), range: guardRange, fovDeg: fov, pauseSec: 0.4,
        });
      }
    } else if (archetype === 6) {
      // Three-Room Relay Chain
      spawn = { x: 96, y: 280 };
      core = { x: 830, y: py(135) };
      extract = { x: 830, y: py(445), r: 34 };
      walls.push(
        { x: 310, y: 24, w: 24, h: 196 },
        { x: 310, y: 340, w: 24, h: 196 },
        { x: 615, y: 24, w: 24, h: 196 },
        { x: 615, y: 340, w: 24, h: 196 }
      );
      plates.push({ id: 'A', x: 180, y: py(115), r: 24, color: '#22d3ee' });
      plates.push({ id: 'B', x: 470, y: py(445), r: 24, color: '#f59e0b' });
      doors.push(
        { x: 314, y: 220, w: 16, h: 120, requires: ['A'], color: '#22d3ee' },
        { x: 619, y: 220, w: 16, h: 120, requires: ['B'], color: '#f59e0b' }
      );
      chips.push({ x: 470, y: py(115) });
      parEchoes = 2;
      hint = 'Trick: Relay Chain — Echo 1 lets Echo 2 enter Room 2. Echo 2 unlocks Room 3 for your heist run!';
      guards.push({
        waypoints: [{ x: 470, y: 185 }, { x: 470, y: 365 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.4,
      });
    } else if (archetype === 7) {
      // Cross-Vault Quadrants
      spawn = { x: 110, y: py(455) };
      core = { x: 845, y: py(110) };
      extract = { x: 845, y: py(455), r: 34 };
      walls.push(
        { x: 468, y: 24, w: 24, h: 180 },
        { x: 468, y: 356, w: 24, h: 180 },
        { x: 24, y: 268, w: 356, h: 24 },
        { x: 580, y: 268, w: 356, h: 24 }
      );
      plates.push({ id: 'A', x: 180, y: py(120), r: 24, color: '#22d3ee' });
      lasers.push({ x1: 480, y1: 204, x2: 480, y2: 356, cycle: [2.0, 1.7, 0.4], blockable: true, color: '#ef4444' });
      lasers.push({ x1: 580, y1: 280, x2: 936, y2: 280, disabledBy: ['A'], blockable: true, color: '#ef4444' });
      chips.push({ x: 360, y: py(455) }, { x: 640, y: py(110) });
      parEchoes = 1;
      hint = 'Trick: 4-Quadrant Hub — Use the center crossroads to slip into top-left for Plate A, cutting the exit laser!';
      guards.push({
        waypoints: [{ x: 310, y: py(155) }, { x: 650, y: py(155) }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.38,
      });
    } else if (archetype === 8) {
      // Twin-Bunker Pincher (Core top-right, Exit bottom-right — two separate bunkers!)
      spawn = { x: 100, y: 280 };
      core = { x: 830, y: py(115) };
      extract = { x: 830, y: py(445), r: 34 };
      walls.push(
        { x: 640, y: 24, w: 24, h: 170 },
        { x: 640, y: 366, w: 24, h: 170 },
        { x: 640, y: 268, w: 296, h: 24 },
        { x: 340, y: 215, w: 26, h: 130 }
      );
      plates.push({ id: 'A', x: 200, y: py(115), r: 24, color: '#22d3ee' });
      plates.push({ id: 'B', x: 200, y: py(445), r: 24, color: '#f59e0b' });
      doors.push(
        { x: 644, y: 194, w: 16, h: 74, requires: ['A'], color: '#22d3ee' },
        { x: 644, y: 292, w: 16, h: 74, requires: ['B'], color: '#f59e0b' }
      );
      chips.push({ x: 495, y: 280 });
      parEchoes = 2;
      hint = 'Trick: Twin Bunkers — A opens the Core bunker, B opens the Extract bunker. Both Echoes must stay parked!';
      guards.push({
        waypoints: [{ x: 495, y: 120 }, { x: 495, y: 440 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.4,
      });
    } else if (archetype === 9) {
      // Pillared Stealth Gallery (no doors — pure decoy & cover mastery!)
      spawn = { x: 96, y: 280 };
      core = { x: 835, y: py(125) };
      extract = { x: 835, y: py(435), r: 34 };
      walls.push(
        { x: 250, y: 125, w: 58, h: 58 },
        { x: 250, y: 377, w: 58, h: 58 },
        { x: 450, y: 250, w: 62, h: 62 },
        { x: 640, y: 125, w: 58, h: 58 },
        { x: 640, y: 377, w: 58, h: 58 }
      );
      plates.push({ id: 'A', x: 480, y: py(90), r: 24, color: '#22d3ee' });
      lasers.push({ x1: 669, y1: 183, x2: 669, y2: 377, disabledBy: ['A'], blockable: true, color: '#ef4444' });
      chips.push({ x: 480, y: py(475) }, { x: 180, y: py(105) });
      parEchoes = 1;
      hint = 'Trick: Stealth Pillars — Drop an Echo decoy behind a pillar to pull Sentinel vision away while you dash between columns!';
      guards.push(
        { waypoints: [{ x: 375, y: 110 }, { x: 375, y: 450 }], speed: guardSpeed, range: guardRange, fovDeg: fov + 4, pauseSec: 0.3 },
        { waypoints: [{ x: 575, y: 450 }, { x: 575, y: 110 }], speed: Math.round(guardSpeed * 0.92), range: guardRange, fovDeg: fov + 4, pauseSec: 0.3 }
      );
    } else if (archetype === 10) {
      // Laser Cage Pockets (Horizontal corridor bars!)
      spawn = { x: 105, y: 280 };
      core = { x: 480, y: py(95) };
      extract = { x: 855, y: 280, r: 34 };
      walls.push(
        { x: 24, y: 175, w: 320, h: 24 },
        { x: 616, y: 175, w: 320, h: 24 },
        { x: 24, y: 361, w: 320, h: 24 },
        { x: 616, y: 361, w: 320, h: 24 }
      );
      plates.push({ id: 'A', x: 480, y: py(465), r: 25, color: '#f59e0b' });
      lasers.push(
        { x1: 344, y1: 187, x2: 616, y2: 187, disabledBy: ['A'], blockable: true, color: '#ef4444' },
        { x1: 685, y1: 199, x2: 685, y2: 361, cycle: [1.9, 1.5, 0.2], blockable: true, color: '#ef4444' }
      );
      chips.push({ x: 145, y: py(95) }, { x: 815, y: py(465) });
      parEchoes = 1;
      hint = 'Trick: Opposite Wings — Leave Echo 1 on the far south plate to shut down the north Core laser gate!';
      guards.push({
        waypoints: [{ x: 265, y: 280 }, { x: 625, y: 280 }],
        speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.35,
      });
    } else {
      // Fortress Boss Sanctum (Multi-lock climax!)
      spawn = { x: 96, y: py(465) };
      core = { x: 830, y: 280 };
      extract = { x: 96, y: py(96), r: 34 };
      walls.push(
        { x: 300, y: 24, w: 24, h: 165 },
        { x: 300, y: 371, w: 24, h: 165 },
        { x: 635, y: 120, w: 24, h: 320 },
        { x: 435, y: 250, w: 80, h: 60 }
      );
      plates.push(
        { id: 'A', x: 195, y: 280, r: 23, color: '#22d3ee' },
        { id: 'B', x: 475, y: py(105), r: 23, color: '#f59e0b' }
      );
      if (num >= 40) {
        plates.push({ id: 'C', x: 475, y: py(455), r: 23, color: '#10b981' });
        lasers.push({ x1: 647, y1: 24, x2: 647, y2: 120, disabledBy: ['C'], blockable: true, color: '#ef4444' });
        parEchoes = 3;
        hint = 'Boss Vault: Hold A + B + C across all three wings to break the Fortress locks, snatch the Core, and sprint back!';
      } else {
        parEchoes = 2;
        hint = 'Boss Vault: Two Echoes shatter the Fortress gates — coordinate your decoy run carefully!';
      }
      doors.push(
        { x: 304, y: 189, w: 16, h: 182, requires: ['A'], color: '#22d3ee' },
        { x: 639, y: 440, w: 16, h: 96, requires: ['B'], color: '#f59e0b' }
      );
      chips.push({ x: 825, y: py(95) }, { x: 825, y: py(465) });
      guards.push(
        { waypoints: [{ x: 380, y: 145 }, { x: 565, y: 145 }], speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.35 },
        { waypoints: [{ x: 565, y: 415 }, { x: 380, y: 415 }], speed: guardSpeed, range: guardRange, fovDeg: fov, pauseSec: 0.35 }
      );
    }

    const lv = {
      id: `v-${num}`,
      code,
      name,
      biome: BIOME_NAMES[tier],
      biomeId: tier,
      archetype,
      loopTime,
      maxEchoes: Math.max(maxEchoes, parEchoes + 1),
      parEchoes,
      reward,
      spawn,
      extract,
      core,
      chips,
      walls,
      plates,
      doors,
      lasers,
      guards,
      hint,
      hintPoints: [
        { x: plates[0].x, y: plates[0].y, label: 'ECHO 1' },
        { x: core.x, y: core.y, label: 'CORE' },
        { x: extract.x, y: extract.y, label: 'EXIT' },
      ],
    };

    if (flipX) mirrorLevelX(lv);
    LEVELS.push(lv);
  }
})();

// Tag every vault V-01..V-100 with a clear EASY / MEDIUM / HARD difficulty tier
LEVELS.forEach((lv, i) => {
  const num = i + 1;
  if (num <= 3 || (num >= 9 && num <= 24)) lv.difficulty = 'easy';
  else if (num <= 6 || (num >= 25 && num <= 60)) lv.difficulty = 'medium';
  else lv.difficulty = 'hard';
});

export function buildDailyLevel(dateKey) {
  const numeric = Number(dateKey.replace(/-/g, '')) || 20261228;
  const rng = seededRandom(numeric);
  const flipY = rng() > 0.5;
  const guardTop = rng() > 0.5;
  const plateAY = flipY ? 445 : 115;
  const plateBY = flipY ? 115 : 445;

  return {
    id: `daily-${dateKey}`,
    code: 'DAILY',
    name: `Vault ${dateKey.slice(5)}`,
    difficulty: 'medium',
    biome: 'Astral Vaults',
    biomeId: 3,
    isDaily: true,
    loopTime: 17,
    maxEchoes: 3,
    parEchoes: 2,
    reward: 240,
    spawn: { x: 105, y: 280 },
    extract: { x: 850, y: flipY ? 110 : 450, r: 34 },
    core: { x: 775, y: flipY ? 445 : 115 },
    chips: [{ x: 480, y: flipY ? 115 : 445 }],
    walls: [
      { x: 560, y: 24, w: 26, h: 192 },
      { x: 560, y: 344, w: 26, h: 192 },
      { x: 255, y: 210, w: 24, h: 140 },
    ],
    plates: [
      { id: 'A', x: 410, y: plateAY, r: 25, color: '#22d3ee' },
      { id: 'B', x: 410, y: plateBY, r: 25, color: '#f59e0b' },
    ],
    doors: [
      { x: 564, y: 216, w: 18, h: 128, requires: ['A', 'B'], color: '#10b981' },
    ],
    lasers: [
      {
        x1: 267,
        y1: flipY ? 24 : 350,
        x2: 267,
        y2: flipY ? 210 : 536,
        cycle: [2.2, 1.9, rng() * 2],
        blockable: true,
        color: '#ef4444',
      },
    ],
    guards: [
      {
        waypoints: guardTop
          ? [{ x: 650, y: 180 }, { x: 650, y: 380 }]
          : [{ x: 350, y: 380 }, { x: 350, y: 180 }],
        speed: 92 + Math.floor(rng() * 22),
        range: 190,
        fovDeg: 58,
        pauseSec: 0.4,
      },
    ],
    hint: 'Daily seeded vault! Hold plates A and B with two Echoes, dodge the guard, grab the Core, and extract for a daily bonus.',
    hintPoints: [
      { x: 410, y: plateAY, label: 'ECHO 1' },
      { x: 410, y: plateBY, label: 'ECHO 2' },
      { x: 775, y: flipY ? 445 : 115, label: 'CORE' },
    ],
  };
}
