# ECHO HEIST

A zero-dependency HTML5 time-loop stealth heist game built for **web game portals** (CrazyGames, Poki, itch.io) and mobile browsers.

## Features
- **Time-Loop Co-op Mechanic:** Record your run, press `R` (or tap `ECHO`) to lock in a holographic Echo of yourself, and team up with past runs to hold pressure plates, block lasers, and divert guard vision cones.
- **Real Line-of-Sight AI:** Guards patrol waypoints with raycasted vision cones blocked by walls and closed doors — and Echoes safely distract them.
- **100 Vaults + Daily Vault:** 8 handcrafted + 92 generated across 12 archetypes and 4 biome regions (Emerald Courtyard, Sandstone Keep, Obsidian Foundry, Astral Vaults), each biome with its own floor/wall/lighting palette, plus a date-seeded daily vault.
- **Three.js 3D + 2D fallback:** Lazy-loaded vendored Three.js (MIT, `vendor/`) renders the vault in 3D with biome lighting, ghost-trail preview (full Echo route + animated future dashes + park marker); no-WebGL/low-end devices keep the full 2D canvas game. Force with `?renderer=2d|3d`.
- **Portal-Ready Monetization (`src/ads.js`):** Auto-detects CrazyGames/Poki/GameDistribution/GameMonetize/Yandex/Google H5 rewarded ads, with a local simulation modal for testing:
  - `+5s Time Boost`
  - `Extra Echo & +5s` on fail
  - `2× Payout` on victory
- **Cosmetic Skin Shop & Persistence:** Earn coins and Intel Chips to unlock 5 agent/echo skins saved in `localStorage`.
- **Procedural Web Audio (`src/audio.js`):** Zero external MP3s to load or license.
- **Desktop & Mobile Controls:** `WASD`/Arrows + `Shift`/`Space` dash + `R` rewind, plus automatic virtual joystick & action buttons on touch devices.

## Release build
`node tools/build-release.mjs` -> `dist/echo-heist.zip` (~258KB, minified,
zero external requests). Portal limits/SDK evidence: `docs/PORTALS.md`.
Tests: `node tests/smoke.mjs`.

## Publishing to CrazyGames / Poki / itch.io
1. Upload `dist/echo-heist.zip` (index.html at zip root).
2. On **itch.io**: Upload the `.zip` as an HTML5 project and check "This file will be played in the browser".
3. On **CrazyGames / Poki**: Include their official `<script>` SDK tag in `index.html` — `src/ads.js` automatically detects `window.CrazyGames.SDK` or `window.PokiSDK` and switches from mock preview mode to live rewarded ads.
