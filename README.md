# ECHO HEIST

A zero-dependency HTML5 time-loop stealth heist game built for **web game portals** (CrazyGames, Poki, itch.io) and mobile browsers.

## Features
- **Time-Loop Co-op Mechanic:** Record your run, press `R` (or tap `ECHO`) to lock in a holographic Echo of yourself, and team up with past runs to hold pressure plates, block lasers, and divert guard vision cones.
- **Real Line-of-Sight AI:** Guards patrol waypoints with raycasted vision cones blocked by walls and closed doors — and Echoes safely distract them.
- **8 Handcrafted Vaults + Daily Vault:** Escalating levels from *The Turnstile* to *Omega Vault*, plus a date-seeded daily vault with bonus coin payouts.
- **Portal-Ready Monetization (`src/ads.js`):** Auto-detects **CrazyGames SDK** or **Poki SDK** rewarded video ads, with a sleek local simulation modal for testing:
  - `+5s Time Boost`
  - `Extra Echo & +5s` on fail
  - `2× Payout` on victory
- **Cosmetic Skin Shop & Persistence:** Earn coins and Intel Chips to unlock 5 agent/echo skins saved in `localStorage`.
- **Procedural Web Audio (`src/audio.js`):** Zero external MP3s to load or license.
- **Desktop & Mobile Controls:** `WASD`/Arrows + `Shift`/`Space` dash + `R` rewind, plus automatic virtual joystick & action buttons on touch devices.

## Publishing to CrazyGames / Poki / itch.io
1. Zip the contents of this folder (`index.html`, `styles.css`, `src/`).
2. On **itch.io**: Upload the `.zip` as an HTML5 project and check "This file will be played in the browser".
3. On **CrazyGames / Poki**: Include their official `<script>` SDK tag in `index.html` — `src/ads.js` automatically detects `window.CrazyGames.SDK` or `window.PokiSDK` and switches from mock preview mode to live rewarded ads.
