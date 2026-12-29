import { LEVELS, buildDailyLevel } from './levels.js?v=25';
import { GameEngine } from './engine.js?v=25';
import { sound } from './audio.js?v=25';
import { adBridge } from './ads.js?v=25';
import { createMapRenderer } from './mapRenderer.js?v=25';
import {
  SKINS,
  UPGRADES,
  getUpgradeCost,
  getUpgradeStats,
  loadSave,
  writeSave,
  loadSessionLevel,
  saveSessionLevel,
  getSkinById,
  getTodayKey,
  totalStars,
} from './storage.js?v=25';

const $ = (id) => document.getElementById(id);

const canvas = $('game-canvas');
const hud = $('hud');
const hudBottom = $('hud-bottom');
const touchControls = $('touch-controls');
const toastEl = $('toast');

const screenTitle = $('screen-title');
const screenLevels = $('screen-levels');
const screenShop = $('screen-shop');
const screenUpgrades = $('screen-upgrades');
const screenPerkPick = $('screen-perk-pick');
const screenVictory = $('screen-victory');
const screenFail = $('screen-fail');
const screenAd = $('screen-ad');

let save = loadSave();
sound.setMuted(save.muted);

const sessionMem = loadSessionLevel();
const rememberedIdx = sessionMem && typeof sessionMem.levelIndex === 'number'
  ? sessionMem.levelIndex
  : typeof save.lastLevelIndex === 'number'
  ? save.lastLevelIndex
  : save.unlockedLevel;
let currentLevelIndex = Math.max(0, Math.min(rememberedIdx, save.unlockedLevel, LEVELS.length - 1));
let activeLevelIsDaily = false;
let lastWinPayload = null;
let doubledThisWin = false;
let pickedPerkThisWin = false;
let toastTimer = null;

function showToast(msg, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
}

const engine = new GameEngine(canvas, {
  onHud: updateHud,
  onWin: handleWin,
  onFail: handleFail,
  onToast: showToast,
});

engine.setSkin(getSkinById(save.equippedSkin));
engine.setUpgrades(getUpgradeStats(save));
engine.start();

// Renderer selection: Three.js 3D when WebGL + device allow, else 2D canvas.
// Override with ?renderer=2d / ?renderer=3d (QA + low-end escape hatch).
// Three.js is lazy-loaded on first level launch so the title stays instant
// and the initial download stays portal-friendly (Poki guidance 5MB).
let threeLayer = null;
let threeLoading = false;
async function ensureThreeLayer() {
  if (threeLayer || threeLoading) return;
  const pref = new URLSearchParams(location.search).get('renderer');
  if (pref === '2d') { document.body.dataset.renderer = '2d'; return; }
  threeLoading = true;
  try {
    const mod = await import('./threeLayer.js?v=25');
    if (pref !== '3d' && (!mod.webglAvailable() || mod.lowEndDevice())) {
      document.body.dataset.renderer = '2d-fallback';
      return;
    }
    if (!mod.webglAvailable()) { document.body.dataset.renderer = '2d-fallback'; return; }
    threeLayer = await mod.createThreeLayer($('game-canvas-3d'), engine);
    engine.threeActive = true;
    document.body.dataset.renderer = 'three';
    setInterval(() => { if (threeLayer) document.body.dataset.fps = String(threeLayer.fps); }, 1000);
  } catch (err) {
    engine.threeActive = false;
    document.body.dataset.renderer = '2d-fallback';
  } finally { threeLoading = false; }
}

function isTouchDevice() {
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 720;
}

function updateAudioIcons() {
  $('icon-audio-on').classList.toggle('hidden', save.muted);
  $('icon-audio-off').classList.toggle('hidden', !save.muted);
}

function updateTitleStats() {
  $('title-coins').textContent = String(save.coins);
  $('shop-coins').textContent = String(save.coins);
  const uc = $('upgrade-coins');
  if (uc) uc.textContent = String(save.coins);
  $('title-stars').textContent = `${totalStars(save, LEVELS.length)}/${LEVELS.length * 3}`;
  const today = getTodayKey();
  $('daily-badge').classList.toggle('hidden', save.dailyCompletedDate === today);
}

function hideAllOverlays() {
  [screenTitle, screenLevels, screenShop, screenUpgrades, screenPerkPick, screenVictory, screenFail, screenAd].forEach((el) =>
    el && el.classList.add('hidden')
  );
}

function showGameplayChrome(visible) {
  hud.classList.toggle('hidden', !visible);
  hudBottom.classList.toggle('hidden', !visible);
  touchControls.classList.toggle('hidden', !(visible && isTouchDevice()));
}

function launchLevel(level, index = -1, isDaily = false) {
  sound.unlock();
  sound.click();
  activeLevelIsDaily = isDaily;
  if (!isDaily && index >= 0) {
    currentLevelIndex = index;
    saveSessionLevel(save, index, level.id);
  }
  hideAllOverlays();
  showGameplayChrome(true);
  engine.loadLevel(level);
  ensureThreeLayer();
  adBridge.gameplayStart();
  if (level.code === 'V-01') {
    showToast('Stand on plate A → lock Echo 1');
  } else if (isDaily) {
    showToast('Daily Vault loaded — bonus coins on clear!');
  } else {
    showToast(`${level.code} · ${level.name} (Session saved)`);
  }
}

function returnToTitle() {
  sound.click();
  hideAllOverlays();
  showGameplayChrome(false);
  engine.setMode('title');
  screenTitle.classList.remove('hidden');
  updateTitleStats();
  adBridge.gameplayStop();
}

function updateHud({ level, remaining, echoesUsed, maxEchoes, hasCore, chipsFound, totalChips }) {
  $('hud-level-code').textContent = level.code;
  $('hud-level-name').textContent = level.name;

  const timerEl = $('hud-timer');
  timerEl.textContent = `${remaining.toFixed(1)}s`;
  $('timer-pill').classList.toggle('low', remaining <= 4.0);

  const slotsEl = $('hud-echoes');
  if (slotsEl.children.length !== maxEchoes + 1) {
    slotsEl.innerHTML = '';
    for (let i = 0; i < maxEchoes + 1; i++) {
      const dot = document.createElement('span');
      dot.className = 'echo-slot';
      slotsEl.appendChild(dot);
    }
  }
  Array.from(slotsEl.children).forEach((dot, i) => {
    dot.classList.toggle('used', i < echoesUsed);
    dot.classList.toggle('active', i === echoesUsed);
  });

  $('hud-loot').textContent = hasCore
    ? `CORE · ${chipsFound}/${totalChips}`
    : `0/1 · ${chipsFound}/${totalChips}`;

  const ringFill = $('joy-ring-fill');
  const joyBase = $('joystick-base');
  if (ringFill && joyBase) {
    const ratio = typeof arguments[0].dashReadyRatio === 'number' ? arguments[0].dashReadyRatio : 1;
    const circumference = 326.7;
    ringFill.style.strokeDashoffset = String(circumference * (1 - ratio));
    joyBase.classList.toggle('cooling', ratio < 0.99);
  }
}

function renderVictoryPerks() {
  const wrap = $('victory-perks');
  if (!wrap) return false;
  wrap.innerHTML = '';
  const available = UPGRADES.filter((u) => (save.upgrades[u.id] || 0) < u.maxLevel);
  const picks = available.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  if (picks.length === 0) return false;

  picks.forEach((upg) => {
    const cur = save.upgrades[upg.id] || 0;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'perk-card';
    card.setAttribute('aria-label', `Upgrade ${upg.name} from level ${cur} to ${cur + 1}`);
    card.innerHTML = `
      <span class="perk-icon">${upg.icon}</span>
      <span class="perk-title">${upg.short}</span>
      <span class="perk-sub">Lv ${cur} → ${cur + 1}</span>
    `;
    card.addEventListener('click', () => {
      if (pickedPerkThisWin) return;
      pickedPerkThisWin = true;
      save.upgrades[upg.id] = Math.min(upg.maxLevel, cur + 1);
      engine.setUpgrades(getUpgradeStats(save));
      writeSave(save);
      sound.pickupCore();
      Array.from(wrap.children).forEach((el) => (el.disabled = true));
      card.classList.add('picked');
      card.querySelector('.perk-sub').textContent = 'CLAIMED ✓';
      showToast(`${upg.name} upgraded to Lv ${save.upgrades[upg.id]}!`);
      // Advance to the completion summary only AFTER selecting an upgrade
      setTimeout(() => {
        screenPerkPick.classList.add('hidden');
        screenVictory.classList.remove('hidden');
      }, 320);
    });
    wrap.appendChild(card);
  });
  return true;
}

function handleWin(payload) {
  adBridge.gameplayStop();
  adBridge.happyTime();
  lastWinPayload = payload;
  doubledThisWin = false;
  pickedPerkThisWin = false;

  save.coins += payload.payout;
  if (activeLevelIsDaily) {
    if (save.dailyCompletedDate !== getTodayKey()) {
      save.dailyStreak = (save.dailyStreak || 0) + 1;
    }
    save.dailyCompletedDate = getTodayKey();
  } else {
    const prevStars = save.stars[payload.level.id] || 0;
    if (payload.stars > prevStars) save.stars[payload.level.id] = payload.stars;
    if (currentLevelIndex + 1 > save.unlockedLevel && currentLevelIndex + 1 < LEVELS.length) {
      save.unlockedLevel = currentLevelIndex + 1;
    }
  }
  writeSave(save);
  updateTitleStats();

  $('victory-title').textContent = `${payload.level.code} · ${payload.level.name}`;
  $('victory-echoes').textContent = String(payload.echoesUsed);
  $('victory-chips').textContent = `${payload.chipsFound}/${payload.totalChips}`;
  $('victory-payout').textContent = `+${payload.payout}`;

  const starsEl = $('victory-stars');
  starsEl.innerHTML = '';
  for (let i = 1; i <= 3; i++) {
    const s = document.createElement('span');
    s.textContent = '★';
    if (i <= payload.stars) s.className = 'lit';
    starsEl.appendChild(s);
  }

  const dblBtn = $('btn-double-payout');
  dblBtn.disabled = false;
  dblBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
    <span>Watch Ad — 2× Payout (+${payload.payout})</span>
  `;

  const nextBtn = $('btn-victory-next');
  nextBtn.textContent = activeLevelIsDaily
    ? 'Play Vaults'
    : currentLevelIndex + 1 < LEVELS.length
    ? 'Next Vault'
    : 'All Cleared!';

  // Show mandatory upgrade picker FIRST — only open completion menu after selection!
  const hasUpgrades = renderVictoryPerks();
  if (hasUpgrades && screenPerkPick) {
    screenVictory.classList.add('hidden');
    screenPerkPick.classList.remove('hidden');
  } else {
    screenPerkPick?.classList.add('hidden');
    screenVictory.classList.remove('hidden');
  }
}

function handleFail({ kicker, desc }) {
  adBridge.gameplayStop();
  $('fail-kicker').textContent = kicker;
  $('fail-desc').textContent = desc;
  screenFail.classList.remove('hidden');
}

async function runRewardedAd(title, onReward) {
  screenAd.classList.remove('hidden');
  $('ad-title').textContent = title;
  const bar = $('ad-progress-bar');
  const cd = $('ad-countdown');
  bar.style.width = '0%';

  const ok = await adBridge.showRewarded(title, {
    onProgress: (pct, secLeft) => {
      bar.style.width = `${Math.round(pct * 100)}%`;
      cd.textContent = secLeft > 0 ? `Granting reward in ${secLeft}s…` : 'Reward unlocked!';
    },
  });

  screenAd.classList.add('hidden');
  if (engine.mode === 'playing') adBridge.gameplayStart();
  if (ok) onReward();
  else showToast('Ad skipped — no reward granted');
}

const mapArtCanvas = $('map-art-canvas');
const mapRenderer = mapArtCanvas ? createMapRenderer(mapArtCanvas) : null;

const MAP_BIOMES = [
  { id: 0, name: 'Emerald Courtyard', short: 'Emerald', rangeLabel: '1–25', start: 0, end: 25, accent: '#10b981' },
  { id: 1, name: 'Sandstone Keep', short: 'Sandstone', rangeLabel: '26–50', start: 25, end: 50, accent: '#f59e0b' },
  { id: 2, name: 'Obsidian Foundry', short: 'Obsidian', rangeLabel: '51–75', start: 50, end: 75, accent: '#f97316' },
  { id: 3, name: 'Astral Vaults', short: 'Astral', rangeLabel: '76–100', start: 75, end: 100, accent: '#a78bfa' },
];

function getSerpentineNodePos(localIdx) {
  // 5 columns x 5 rows serpentine trail with wide even spacing (x: 11..89, y: 13..87)
  const row = Math.floor(localIdx / 5);
  const colRaw = localIdx % 5;
  const col = row % 2 === 0 ? colRaw : 4 - colRaw;
  const x = 11 + col * 19.5;
  const wave = col % 2 === 0 ? -1.1 : 1.1;
  const y = 13 + row * 18.5 + wave;
  return { x, y };
}

let selectedMapIdx = Math.min(save.unlockedLevel, LEVELS.length - 1);
let selectedMapIsDaily = false;
let selectedBiomeIdx = Math.min(3, Math.floor(selectedMapIdx / 25));
let mapViewMode = 'map'; // 'map' | 'grid'

function updateMissionDrawer() {
  const isDaily = selectedMapIsDaily;
  const lv = isDaily ? buildDailyLevel(getTodayKey()) : LEVELS[selectedMapIdx] || LEVELS[0];
  const biome = MAP_BIOMES[Math.min(3, Math.floor(Math.max(0, selectedMapIdx) / 25))];
  const locked = !isDaily && selectedMapIdx > save.unlockedLevel;
  const stars = isDaily ? (save.dailyCompletedDate === getTodayKey() ? 3 : 0) : save.stars[lv.id] || 0;

  const diffTier = lv.difficulty || 'easy';
  const diffLabel = diffTier.toUpperCase();
  const zoneText = isDaily ? 'DAILY EVENT · LIMITED' : (lv.biome || biome.name);
  $('drawer-zone').textContent = zoneText;
  $('drawer-title').textContent = `${lv.code} · ${lv.name}`;
  $('drawer-desc').textContent = lv.hint;
  $('drawer-reward').textContent = `${lv.reward} Coins`;
  $('drawer-chips').textContent = `${lv.chips.length} Intel`;
  $('drawer-echoes').textContent = `${lv.maxEchoes} Drones`;

  const diffEl = $('drawer-diff');
  diffEl.innerHTML = '';
  const badge = document.createElement('span');
  badge.className = `diff-badge diff-${diffTier}`;
  badge.textContent = diffLabel;
  diffEl.appendChild(badge);
  const pipCount = diffTier === 'easy' ? 2 : diffTier === 'medium' ? 3 : 5;
  for (let i = 1; i <= 5; i++) {
    const pip = document.createElement('span');
    pip.className = `diff-pip ${i <= pipCount ? 'on' : ''}`;
    diffEl.appendChild(pip);
  }

  const parLabel = `${lv.parEchoes} ${lv.parEchoes === 1 ? 'Drone' : 'Drones'}`;
  const starsEl = $('drawer-stars');
  starsEl.innerHTML = `
    <div class="star-row"><span class="${stars >= 1 ? 'lit' : ''}">★</span><span>Extract the Vault Relic</span></div>
    <div class="star-row"><span class="${stars >= 2 ? 'lit' : ''}">★</span><span>Clear with ≤ ${lv.parEchoes + 1} Echo Drones</span></div>
    <div class="star-row"><span class="${stars >= 3 ? 'lit' : ''}">★</span><span>All Intel + Par (${parLabel})</span></div>
  `;

  const launchBtn = $('btn-launch-selected');
  launchBtn.disabled = locked;
  launchBtn.querySelector('span').textContent = locked
    ? 'LOCKED — CLEAR PREVIOUS'
    : isDaily
    ? 'PLAY DAILY VAULT'
    : `START ${lv.code}`;
}

function renderRegionBar() {
  const bar = $('map-region-bar');
  if (!bar) return;
  bar.innerHTML = '';

  MAP_BIOMES.forEach((b) => {
    const unlockedInBiome = Math.max(0, Math.min(25, save.unlockedLevel + 1 - b.start));
    const btn = document.createElement('button');
    btn.type = 'button';
    const active = mapViewMode === 'map' && selectedBiomeIdx === b.id;
    btn.className = `region-tab${active ? ' active' : ''}`;
    btn.style.setProperty('--tab-accent', b.accent);
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.innerHTML = `<span class="rt-name">${b.short}</span><span class="rt-range">${b.rangeLabel}${unlockedInBiome > 0 ? '' : ' 🔒'}</span>`;
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.click();
      mapViewMode = 'map';
      selectedBiomeIdx = b.id;
      if (selectedMapIdx < b.start || selectedMapIdx >= b.end) {
        selectedMapIsDaily = false;
        selectedMapIdx = Math.min(b.start, LEVELS.length - 1);
      }
      renderLevelGrid();
    });
    bar.appendChild(btn);
  });

  const gridBtn = document.createElement('button');
  gridBtn.type = 'button';
  const gridActive = mapViewMode === 'grid';
  gridBtn.className = `region-tab region-tab-all${gridActive ? ' active' : ''}`;
  gridBtn.setAttribute('role', 'tab');
  gridBtn.setAttribute('aria-selected', gridActive ? 'true' : 'false');
  gridBtn.innerHTML = `<span class="rt-name">ALL 100</span><span class="rt-range">GRID</span>`;
  gridBtn.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    mapViewMode = gridActive ? 'map' : 'grid';
    renderLevelGrid();
  });
  bar.appendChild(gridBtn);

  const dayBtn = document.createElement('button');
  dayBtn.type = 'button';
  dayBtn.className = `region-tab region-tab-daily${selectedMapIsDaily ? ' active' : ''}`;
  dayBtn.setAttribute('role', 'tab');
  dayBtn.setAttribute('aria-selected', selectedMapIsDaily ? 'true' : 'false');
  dayBtn.innerHTML = `<span class="rt-name">DAILY</span><span class="rt-range">✦ BONUS</span>`;
  dayBtn.addEventListener('click', () => {
    sound.unlock();
    sound.click();
    selectedMapIsDaily = true;
    renderLevelGrid();
  });
  bar.appendChild(dayBtn);
}

function renderVault100Grid() {
  const overlay = $('vault-grid-overlay');
  if (!overlay) return;
  overlay.innerHTML = '';

  MAP_BIOMES.forEach((b) => {
    const section = document.createElement('div');
    section.className = 'vg-biome';

    const header = document.createElement('div');
    header.className = 'vg-biome-head';
    header.style.borderLeftColor = b.accent;
    let biomeStars = 0;
    const end = Math.min(b.end, LEVELS.length);
    for (let i = b.start; i < end; i++) biomeStars += save.stars[LEVELS[i].id] || 0;
    header.innerHTML = `<span>${b.name.toUpperCase()} · ${b.rangeLabel}</span><span class="mono vg-stars">★ ${biomeStars}/${(end - b.start) * 3}</span>`;
    section.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'vg-grid';
    for (let i = b.start; i < end; i++) {
      const lv = LEVELS[i];
      const locked = i > save.unlockedLevel;
      const stars = save.stars[lv.id] || 0;
      const selected = !selectedMapIsDaily && selectedMapIdx === i;
      const diffTier = lv.difficulty || 'easy';
      const diffTag = diffTier === 'easy' ? 'EASY' : diffTier === 'medium' ? 'MED' : 'HARD';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `vg-card diff-chip-${diffTier}${locked ? ' locked' : ''}${selected ? ' selected' : ''}${stars > 0 ? ' cleared' : ''}`;
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
      card.setAttribute('aria-label', `${lv.code} ${lv.name}, ${diffTier}${locked ? ', locked' : `, ${stars} of 3 stars`}`);
      card.innerHTML = `
        <span class="vg-code">${locked ? '🔒 ' : ''}${i + 1}</span>
        <span class="vg-diff">${diffTag}</span>
        <span class="vg-card-stars" aria-hidden="true">${[1, 2, 3].map((n) => `<span class="${n <= stars ? 'lit' : ''}">★</span>`).join('')}</span>
      `;
      card.addEventListener('click', () => {
        sound.unlock();
        sound.click();
        selectedMapIsDaily = false;
        selectedMapIdx = i;
        selectedBiomeIdx = b.id;
        renderLevelGrid();
      });
      grid.appendChild(card);
    }
    section.appendChild(grid);
    overlay.appendChild(section);
  });
}

function renderLevelGrid() {
  $('map-coins').textContent = String(save.coins);
  const kicker = $('map-kicker');
  if (kicker) {
    kicker.textContent = `100 VAULTS · REACHED ${save.unlockedLevel + 1}/${LEVELS.length}`;
  }
  const activeBiome = MAP_BIOMES[selectedBiomeIdx] || MAP_BIOMES[0];
  const za = $('zone-label-a');
  const zb = $('zone-label-b');
  const zc = $('zone-label-c');
  if (za) za.textContent = activeBiome.name.toUpperCase();
  if (zb) zb.textContent = `VAULTS ${activeBiome.rangeLabel}`;
  if (zc) zc.textContent = `OPEN ${save.unlockedLevel + 1}/${LEVELS.length}`;

  renderRegionBar();

  const pathsSvg = $('map-paths');
  const nodesWrap = $('map-nodes');
  const gridOverlay = $('vault-grid-overlay');
  const zoneEls = document.querySelectorAll('#map-canvas .map-zone');

  if (mapViewMode === 'grid') {
    if (gridOverlay) gridOverlay.classList.remove('hidden');
    pathsSvg.style.display = 'none';
    nodesWrap.style.display = 'none';
    zoneEls.forEach((el) => { el.style.display = 'none'; });
    renderVault100Grid();
    updateMissionDrawer();
    return;
  }

  if (gridOverlay) gridOverlay.classList.add('hidden');
  pathsSvg.style.display = '';
  nodesWrap.style.display = '';
  zoneEls.forEach((el) => { el.style.display = 'none'; });

  if (mapRenderer) {
    requestAnimationFrame(() => mapRenderer.render());
  }

  pathsSvg.innerHTML = '';
  nodesWrap.innerHTML = '';

  const startIdx = activeBiome.start;
  const endIdx = Math.min(activeBiome.end, LEVELS.length);
  const positions = [];
  for (let i = startIdx; i < endIdx; i++) {
    positions.push(getSerpentineNodePos(i - startIdx));
  }

  // Draw winding dashed trail connecting all 25 vaults in this biome
  for (let i = 0; i < positions.length - 1; i++) {
    const a = positions[i];
    const b = positions[i + 1];
    const unlocked = startIdx + i + 1 <= save.unlockedLevel;
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5 + (Math.abs(a.y - b.y) > 8 ? 0 : (i % 2 === 0 ? -3.2 : 3.2));
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', unlocked ? activeBiome.accent : 'rgba(148, 163, 184, 0.28)');
    path.setAttribute('stroke-width', unlocked ? '1.15' : '0.75');
    path.setAttribute('stroke-dasharray', unlocked ? '2.2 1.8' : '1.4 2.0');
    path.setAttribute('stroke-linecap', 'round');
    pathsSvg.appendChild(path);
  }

  // Render all 25 vault nodes for the selected biome
  for (let i = startIdx; i < endIdx; i++) {
    const lv = LEVELS[i];
    const pos = positions[i - startIdx];
    const locked = i > save.unlockedLevel;
    const stars = save.stars[lv.id] || 0;
    const isSelected = !selectedMapIsDaily && selectedMapIdx === i;
    const isNext = !locked && stars === 0 && i === save.unlockedLevel;
    const diffTier = lv.difficulty || 'easy';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'map-node',
      'map-node-compact',
      `diff-chip-${diffTier}`,
      locked ? 'locked' : stars > 0 ? 'cleared' : isNext ? 'active-next' : '',
      isSelected ? 'selected' : '',
    ]
      .filter(Boolean)
      .join(' ');
    btn.style.left = `${pos.x}%`;
    btn.style.top = `${pos.y}%`;
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    btn.setAttribute('aria-label', `${lv.code} ${lv.name}, ${diffTier}${locked ? ', locked' : `, ${stars} of 3 stars`}`);
    btn.innerHTML = `
      <span class="map-node-code">${locked ? '🔒' : i + 1}</span>
      <span class="map-node-stars" aria-hidden="true">${[1, 2, 3]
        .map((n) => `<span class="${n <= stars ? 'lit' : ''}">★</span>`)
        .join('')}</span>
      <span class="map-node-label">${lv.name}</span>
    `;
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.click();
      selectedMapIsDaily = false;
      selectedMapIdx = i;
      renderLevelGrid();
    });
    nodesWrap.appendChild(btn);
  }

  // Remove legacy cramped bar if present
  const oldBar = document.getElementById('vault-100-bar');
  if (oldBar) oldBar.remove();

  updateMissionDrawer();
}

$('btn-launch-selected').addEventListener('click', () => {
  if (selectedMapIsDaily) {
    launchLevel(buildDailyLevel(getTodayKey()), -1, true);
    return;
  }
  if (selectedMapIdx <= save.unlockedLevel) {
    launchLevel(LEVELS[selectedMapIdx], selectedMapIdx, false);
  }
});

function renderShopGrid() {
  $('shop-coins').textContent = String(save.coins);
  const grid = $('shop-grid');
  grid.innerHTML = '';
  SKINS.forEach((skin) => {
    const owned = save.ownedSkins.includes(skin.id);
    const equipped = save.equippedSkin === skin.id;
    const card = document.createElement('div');
    card.className = `skin-card ${equipped ? 'equipped' : ''}`;
    card.innerHTML = `
      <div class="skin-preview">
        <span class="preview-agent" style="background:${skin.agentColor};box-shadow:0 0 0 2.5px ${skin.agentRing}"></span>
        <span class="preview-echo" style="background:${skin.echoColor};box-shadow:0 0 14px ${skin.echoColor}"></span>
      </div>
      <div>
        <div class="skin-name">${skin.name}</div>
        <div class="skin-desc">${skin.desc}</div>
      </div>
      <button class="btn ${equipped ? 'btn-secondary' : owned ? 'btn-primary' : 'btn-secondary'}" style="height:36px;font-size:12px">
        ${equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `BUY · ${skin.cost}`}
      </button>
    `;
    const btn = card.querySelector('button');
    btn.addEventListener('click', () => {
      sound.unlock();
      if (equipped) return;
      if (owned) {
        save.equippedSkin = skin.id;
        engine.setSkin(skin);
        writeSave(save);
        sound.click();
        renderShopGrid();
        showToast(`${skin.name} equipped`);
      } else if (save.coins >= skin.cost) {
        save.coins -= skin.cost;
        save.ownedSkins.push(skin.id);
        save.equippedSkin = skin.id;
        engine.setSkin(skin);
        writeSave(save);
        sound.pickupCore();
        updateTitleStats();
        renderShopGrid();
        showToast(`Unlocked ${skin.name}!`);
      } else {
        sound.plateOff();
        showToast(`Need ${skin.cost - save.coins} more coins`);
      }
    });
    grid.appendChild(card);
  });
}

// ================= BUTTON BINDINGS =================
$('btn-play').addEventListener('click', () => {
  launchLevel(LEVELS[currentLevelIndex] || LEVELS[0], currentLevelIndex, false);
});

$('btn-open-levels').addEventListener('click', () => {
  sound.unlock();
  sound.click();
  screenLevels.classList.remove('hidden');
  renderLevelGrid();
});

$('btn-open-daily').addEventListener('click', () => {
  const daily = buildDailyLevel(getTodayKey());
  launchLevel(daily, -1, true);
});

function renderUpgradesGrid() {
  $('upgrade-coins').textContent = String(save.coins);
  const grid = $('upgrades-grid');
  grid.innerHTML = '';
  UPGRADES.forEach((upg) => {
    const lvl = Math.min(upg.maxLevel, Number(save.upgrades[upg.id] || 0));
    const maxed = lvl >= upg.maxLevel;
    const cost = getUpgradeCost(upg, lvl);
    const card = document.createElement('div');
    card.className = 'upgrade-card';
    card.innerHTML = `
      <div class="upg-head">
        <div class="upg-icon">${upg.icon}</div>
        <div>
          <div class="upg-name">${upg.name}</div>
          <div class="upg-stat">${upg.format(lvl)}</div>
        </div>
      </div>
      <div class="upg-desc">${upg.desc}</div>
      <div class="upg-pips">${Array.from({ length: upg.maxLevel }, (_, i) => `<span class="upg-pip ${i < lvl ? 'on' : ''}"></span>`).join('')}</div>
      <button class="btn ${maxed ? 'btn-secondary' : 'btn-primary'}" ${maxed ? 'disabled' : ''} style="height:34px;font-size:12px;">
        ${maxed ? 'MAXED' : `UPGRADE · ${cost}`}
      </button>
    `;
    if (!maxed) {
      card.querySelector('button').addEventListener('click', () => {
        sound.unlock();
        if (save.coins < cost) {
          sound.plateOff();
          showToast(`Need ${cost - save.coins} more coins`);
          return;
        }
        save.coins -= cost;
        save.upgrades[upg.id] = lvl + 1;
        engine.setUpgrades(getUpgradeStats(save));
        writeSave(save);
        sound.pickupCore();
        updateTitleStats();
        renderUpgradesGrid();
        showToast(`${upg.name} → Lv ${lvl + 1}!`);
      });
    }
    grid.appendChild(card);
  });
}

$('btn-open-upgrades').addEventListener('click', () => {
  sound.unlock();
  sound.click();
  renderUpgradesGrid();
  screenUpgrades.classList.remove('hidden');
});

$('btn-ad-free-upgrade').addEventListener('click', () => {
  const candidates = UPGRADES.filter((u) => (save.upgrades[u.id] || 0) < u.maxLevel);
  if (candidates.length === 0) {
    showToast('All upgrades already maxed out!');
    return;
  }
  runRewardedAd('Free Random Upgrade', () => {
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    save.upgrades[pick.id] = Math.min(pick.maxLevel, (save.upgrades[pick.id] || 0) + 1);
    engine.setUpgrades(getUpgradeStats(save));
    writeSave(save);
    sound.pickupCore();
    renderUpgradesGrid();
    showToast(`Free Upgrade: ${pick.name} Lv ${save.upgrades[pick.id]}!`);
  });
});

$('btn-open-shop').addEventListener('click', () => {
  sound.unlock();
  sound.click();
  renderShopGrid();
  screenShop.classList.remove('hidden');
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.click();
    $(btn.dataset.close).classList.add('hidden');
  });
});

$('btn-hud-menu').addEventListener('click', () => {
  returnToTitle();
});

$('btn-hud-hint').addEventListener('click', () => {
  sound.unlock();
  const on = engine.toggleHint();
  if (on && engine.level?.hint) showToast(engine.level.hint, 4800);
});

$('btn-hud-undo').addEventListener('click', () => {
  sound.unlock();
  engine.undoLastEcho();
});

$('btn-hud-restart').addEventListener('click', () => {
  sound.unlock();
  engine.restartLevel();
});

$('btn-hud-audio').addEventListener('click', () => {
  save.muted = !save.muted;
  sound.setMuted(save.muted);
  writeSave(save);
  updateAudioIcons();
  if (!save.muted) {
    sound.unlock();
    sound.click();
  }
});

$('btn-lock-echo').addEventListener('click', () => {
  sound.unlock();
  engine.lockEchoAndRewind('manual');
});

$('btn-time-boost').addEventListener('click', () => {
  sound.unlock();
  runRewardedAd('+5 Seconds Boost', () => engine.grantExtraTime(5));
});

$('btn-double-payout').addEventListener('click', () => {
  if (!lastWinPayload || doubledThisWin) return;
  runRewardedAd('2× Heist Payout', () => {
    doubledThisWin = true;
    save.coins += lastWinPayload.payout;
    writeSave(save);
    updateTitleStats();
    $('victory-payout').textContent = `+${lastWinPayload.payout * 2}`;
    const btn = $('btn-double-payout');
    btn.disabled = true;
    btn.textContent = '2× Payout Claimed ✓';
    sound.pickupCore();
  });
});

$('btn-victory-retry').addEventListener('click', () => {
  if (activeLevelIsDaily) {
    launchLevel(buildDailyLevel(getTodayKey()), -1, true);
  } else {
    launchLevel(LEVELS[currentLevelIndex], currentLevelIndex, false);
  }
});

$('btn-victory-next').addEventListener('click', async () => {
  await adBridge.showInterstitial('next_vault');
  if (activeLevelIsDaily) {
    screenVictory.classList.add('hidden');
    renderLevelGrid();
    screenLevels.classList.remove('hidden');
    return;
  }
  if (currentLevelIndex + 1 < LEVELS.length) {
    launchLevel(LEVELS[currentLevelIndex + 1], currentLevelIndex + 1, false);
  } else {
    returnToTitle();
  }
});

$('btn-victory-menu')?.addEventListener('click', () => {
  returnToTitle();
});

$('btn-fail-ad-boost').addEventListener('click', () => {
  runRewardedAd('Extra Echo & +5s', () => {
    screenFail.classList.add('hidden');
    engine.grantReviveBoost();
  });
});

$('btn-fail-levels').addEventListener('click', () => {
  screenFail.classList.add('hidden');
  showGameplayChrome(false);
  renderLevelGrid();
  screenLevels.classList.remove('hidden');
});

$('btn-fail-retry').addEventListener('click', async () => {
  await adBridge.showInterstitial('retry_vault');
  screenFail.classList.add('hidden');
  engine.restartLevel();
  adBridge.gameplayStart();
});

// ================= KEYBOARD INPUT =================
const keys = new Set();

function syncKeyboardInput() {
  let x = 0;
  let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  engine.setInput(x, y);
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  sound.unlock();
  keys.add(e.code);
  syncKeyboardInput();

  if (e.repeat) return;
  if (engine.mode === 'playing') {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') {
      engine.triggerDash();
    } else if (e.code === 'KeyR' || e.code === 'KeyE') {
      engine.lockEchoAndRewind('manual');
    } else if (e.code === 'KeyZ') {
      engine.undoLastEcho();
    } else if (e.code === 'KeyX') {
      engine.restartLevel();
    } else if (e.code === 'KeyH') {
      const on = engine.toggleHint();
      if (on && engine.level?.hint) showToast(engine.level.hint, 4800);
    } else if (e.code === 'KeyM') {
      $('btn-hud-audio').click();
    } else if (e.code === 'Escape') {
      returnToTitle();
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  syncKeyboardInput();
});

// Clear stuck keys when tab loses focus
window.addEventListener('blur', () => {
  keys.clear();
  mouseSteerActive = false;
  engine.setInput(0, 0);
});

// ================= MOUSE HOLD-TO-MOVE (MINECRAFT DUNGEONS STYLE) =================
let mouseSteerActive = false;
let mouseClientPos = { x: 0, y: 0 };

function updateMouseSteer() {
  if (!mouseSteerActive || engine.mode !== 'playing' || keys.size > 0) return;
  const worldPt = engine.screenToWorld(mouseClientPos.x, mouseClientPos.y);
  const dx = worldPt.x - engine.player.x;
  const dy = worldPt.y - engine.player.y;
  const d = Math.hypot(dx, dy);
  if (d < 10) {
    engine.setInput(0, 0);
  } else {
    const mag = Math.min(1, d / 44);
    engine.setInput((dy / d) * mag, (-dx / d) * mag); // world->screen axes
    if (d >= 120) {
      engine.triggerDash();
    }
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (engine.mode !== 'playing' || e.pointerType === 'touch') return;
  sound.unlock();
  if (e.button === 2) {
    e.preventDefault();
    engine.triggerDash();
    return;
  }
  if (e.button === 0) {
    mouseSteerActive = true;
    mouseClientPos = { x: e.clientX, y: e.clientY };
    updateMouseSteer();
  }
});

window.addEventListener('pointermove', (e) => {
  if (!mouseSteerActive) return;
  mouseClientPos = { x: e.clientX, y: e.clientY };
});

window.addEventListener('pointerup', () => {
  if (!mouseSteerActive) return;
  mouseSteerActive = false;
  if (keys.size === 0) engine.setInput(0, 0);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

setInterval(updateMouseSteer, 16);

// ================= CENTER-BOTTOM JOYSTICK WITH AUTO-DASH =================
const joyZone = $('joystick-zone');
const joyBase = $('joystick-base');
const joyKnob = $('joystick-knob');
let joyPointerId = null;
let joyCenter = { x: 0, y: 0 };
const joyRadius = 42;
let wasAtDashEdge = false;

joyZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  joyPointerId = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  const rect = joyZone.getBoundingClientRect();
  joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
});

joyZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyPointerId) return;
  const dx = e.clientX - joyCenter.x;
  const dy = e.clientY - joyCenter.y;
  const d = Math.hypot(dx, dy);
  const clamped = Math.min(d, joyRadius);
  const ang = Math.atan2(dy, dx);
  const kx = Math.cos(ang) * clamped;
  const ky = Math.sin(ang) * clamped;
  joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
  const rawMag = clamped / joyRadius;
  if (rawMag < 0.12) {
    engine.setInput(0, 0);
    joyBase?.classList.remove('dash-edge');
    wasAtDashEdge = false;
  } else {
    const curved = Math.pow((rawMag - 0.12) / 0.88, 1.05);
    engine.setInput(Math.cos(ang) * curved, Math.sin(ang) * curved);
    const atEdge = rawMag >= 0.9;
    joyBase?.classList.toggle('dash-edge', atEdge);
    if (atEdge && !wasAtDashEdge) {
      engine.triggerDash();
    }
    wasAtDashEdge = atEdge;
  }
});

function releaseJoystick(e) {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  wasAtDashEdge = false;
  joyKnob.style.transform = 'translate(0px, 0px)';
  joyBase?.classList.remove('dash-edge');
  engine.setInput(0, 0);
}
joyZone.addEventListener('pointerup', releaseJoystick);
joyZone.addEventListener('pointercancel', releaseJoystick);

$('touch-rewind').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  engine.lockEchoAndRewind('manual');
});

window.addEventListener('resize', () => {
  if (engine.mode === 'playing') {
    touchControls.classList.toggle('hidden', !isTouchDevice());
  }
});

// Initialize UI
updateAudioIcons();
updateTitleStats();
