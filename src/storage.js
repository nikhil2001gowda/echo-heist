// Persistent local storage for Echo Heist progress, economy, and cosmetics.

const STORAGE_KEY = 'echo_heist_save_v1';

export const SKINS = [
  {
    id: 'alabaster',
    name: 'Alabaster Ghost',
    desc: 'Standard issue stealth suit & cyan echo trail.',
    cost: 0,
    agentColor: '#f8fafc',
    agentRing: '#cbd5e1',
    echoColor: '#22d3ee',
    trailColor: 'rgba(34, 211, 238, 0.35)',
  },
  {
    id: 'amber',
    name: 'Amber Mirage',
    desc: 'Brass-gold operative with warm temporal drift.',
    cost: 180,
    agentColor: '#fef3c7',
    agentRing: '#f59e0b',
    echoColor: '#f59e0b',
    trailColor: 'rgba(245, 158, 11, 0.38)',
  },
  {
    id: 'mint',
    name: 'Mint Vector',
    desc: 'Clean emerald wireframe phantom suit.',
    cost: 320,
    agentColor: '#d1fae5',
    agentRing: '#10b981',
    echoColor: '#34d399',
    trailColor: 'rgba(52, 211, 153, 0.36)',
  },
  {
    id: 'crimson',
    name: 'Crimson Phantom',
    desc: 'Counter-intel rig designed for bold escapes.',
    cost: 500,
    agentColor: '#fee2e2',
    agentRing: '#ef4444',
    echoColor: '#fb7185',
    trailColor: 'rgba(251, 113, 133, 0.38)',
  },
  {
    id: 'sovereign',
    name: 'Gold Sovereign',
    desc: 'Master-thief chrome shell with solar echoes.',
    cost: 850,
    agentColor: '#fffbeb',
    agentRing: '#fbbf24',
    echoColor: '#fde047',
    trailColor: 'rgba(253, 224, 71, 0.4)',
  },
];

export const UPGRADES = [
  {
    id: 'dashCd',
    name: 'Turbo Thrusters',
    short: 'Dash Cooldown',
    desc: 'Faster auto-dash recharge on max joystick pull.',
    icon: '⚡',
    color: '#f59e0b',
    maxLevel: 5,
    baseCost: 90,
    costStep: 80,
    format: (lvl) => `${[0.65, 0.54, 0.44, 0.35, 0.28, 0.22][lvl].toFixed(2)}s CD`,
  },
  {
    id: 'echoDelay',
    name: 'Echo Sync Array',
    short: 'Echo Delay & Lure',
    desc: 'Extends drone distraction range & decoy lock buffer.',
    icon: '📡',
    color: '#22d3ee',
    maxLevel: 5,
    baseCost: 100,
    costStep: 90,
    format: (lvl) => `+${lvl * 15}% Lure`,
  },
  {
    id: 'loopTime',
    name: 'Chrono Battery',
    short: 'Loop Timer',
    desc: 'Adds extra seconds to every vault heist loop.',
    icon: '⏱',
    color: '#10b981',
    maxLevel: 5,
    baseCost: 110,
    costStep: 95,
    format: (lvl) => `+${(lvl * 1.5).toFixed(1)}s`,
  },
  {
    id: 'moveSpeed',
    name: 'Sprint Servos',
    short: 'Move Speed',
    desc: 'Higher base speed for cleaner escapes.',
    icon: '👟',
    color: '#38bdf8',
    maxLevel: 5,
    baseCost: 95,
    costStep: 85,
    format: (lvl) => `+${lvl * 7}% SPD`,
  },
  {
    id: 'phaseDash',
    name: 'EMP Phase Shield',
    short: 'Laser Protection',
    desc: 'Blocks a laser/guard hit per loop once upgraded.',
    icon: '🛡',
    color: '#a78bfa',
    maxLevel: 5,
    baseCost: 140,
    costStep: 120,
    format: (lvl) => (lvl === 0 ? 'Unshielded' : lvl < 3 ? 'Dash Phase' : 'EMP Shield +1'),
  },
  {
    id: 'coinBoost',
    name: 'Bounty Chip',
    short: 'Coin Multiplier',
    desc: 'Increases vault & Intel Chip coin payouts.',
    icon: '💎',
    color: '#fde047',
    maxLevel: 5,
    baseCost: 120,
    costStep: 100,
    format: (lvl) => `${(1 + lvl * 0.25).toFixed(2)}× Coins`,
  },
];

export function getUpgradeCost(upg, currentLevel) {
  return upg.baseCost + currentLevel * upg.costStep;
}

export function getUpgradeStats(save) {
  const u = (save && save.upgrades) || {};
  const dashLvl = Math.min(5, Number(u.dashCd || 0));
  const echoLvl = Math.min(5, Number(u.echoDelay || 0));
  const timeLvl = Math.min(5, Number(u.loopTime || 0));
  const speedLvl = Math.min(5, Number(u.moveSpeed || 0));
  const phaseLvl = Math.min(5, Number(u.phaseDash || 0));
  const coinLvl = Math.min(5, Number(u.coinBoost || 0));

  return {
    dashCooldown: [0.65, 0.54, 0.44, 0.35, 0.28, 0.22][dashLvl],
    echoLureMult: 1 + echoLvl * 0.15,
    bonusLoopTime: timeLvl * 1.5,
    moveSpeedMult: 1 + speedLvl * 0.07,
    phaseDuringDash: phaseLvl >= 1,
    empShields: phaseLvl >= 3 ? 1 : 0,
    coinMult: 1 + coinLvl * 0.25,
  };
}

const DEFAULT_SAVE = {
  coins: 0,
  stars: {},          // { [levelId]: 1..3 }
  unlockedLevel: 0,   // index into LEVELS array
  ownedSkins: ['alabaster'],
  equippedSkin: 'alabaster',
  upgrades: {
    dashCd: 0,
    echoDelay: 0,
    loopTime: 0,
    moveSpeed: 0,
    phaseDash: 0,
    coinBoost: 0,
  },
  muted: false,
  dailyCompletedDate: '',
  dailyStreak: 0,
  bestTimes: {},
  lastLevelIndex: 0,
  lastLevelId: 'v-1',
  sessionHistory: [],
};

const SESSION_KEY = 'echo_heist_session_v1';

export function loadSessionLevel() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.levelIndex === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSessionLevel(save, levelIndex, levelId) {
  try {
    const prev = loadSessionLevel() || { runs: 0 };
    const sessionState = {
      levelIndex,
      levelId,
      runs: (prev.runs || 0) + 1,
      updatedAt: Date.now(),
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionState));
    if (save && typeof levelIndex === 'number' && !String(levelId).startsWith('daily-')) {
      save.lastLevelIndex = levelIndex;
      save.lastLevelId = levelId;
      const hist = Array.isArray(save.sessionHistory) ? save.sessionHistory : [];
      if (hist[hist.length - 1] !== levelId) {
        hist.push(levelId);
        if (hist.length > 25) hist.shift();
      }
      save.sessionHistory = hist;
      writeSave(save);
    }
  } catch {
    // Ignore storage errors in restricted iframe sandboxes.
  }
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        stars: {},
        ownedSkins: ['alabaster'],
        upgrades: { ...DEFAULT_SAVE.upgrades },
        bestTimes: {},
        sessionHistory: [],
      };
    }
    const parsed = JSON.parse(raw);
    const clampInt = (v, lo, hi, dflt) => {
      const n = Math.floor(Number(v));
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
    };
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      coins: clampInt(parsed.coins, 0, 9999999, 0),
      unlockedLevel: clampInt(parsed.unlockedLevel, 0, 99, 0),
      dailyStreak: clampInt(parsed.dailyStreak, 0, 100000, 0),
      lastLevelIndex: clampInt(parsed.lastLevelIndex, 0, 99, 0),
      stars: parsed.stars && typeof parsed.stars === 'object' ? parsed.stars : {},
      ownedSkins: Array.isArray(parsed.ownedSkins) && parsed.ownedSkins.length ? parsed.ownedSkins : ['alabaster'],
      upgrades: { ...DEFAULT_SAVE.upgrades, ...(parsed.upgrades && typeof parsed.upgrades === 'object' ? parsed.upgrades : {}) },
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      sessionHistory: Array.isArray(parsed.sessionHistory) ? parsed.sessionHistory : [],
    };
  } catch {
    return {
      ...DEFAULT_SAVE,
      stars: {},
      ownedSkins: ['alabaster'],
      upgrades: { ...DEFAULT_SAVE.upgrades },
      bestTimes: {},
      sessionHistory: [],
    };
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in restricted iframe sandboxes.
  }
}

export function getSkinById(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

export function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function totalStars(save, levelCount) {
  let sum = 0;
  for (let i = 0; i < levelCount; i++) {
    sum += Number(save.stars[`v-${i + 1}`] || 0);
  }
  return sum;
}
