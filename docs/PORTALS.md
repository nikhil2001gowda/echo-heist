# Echo Heist — portal readiness (checked 2026-12-29)

Three.js/WebGL is supported by all target portals (they host HTML5/WebGL
builds; engine choice is ours). Evidence summaries from portal developer
docs (re-check on submission day, rules change):

| Portal | Size | SDK | External requests |
|---|---|---|---|
| CrazyGames | initial <=50MB (<=20MB mobile homepage), total <=250MB, <=1500 files | optional Basic Launch, required Full Launch (gameplayStart/Stop, Data/User where applicable); ads only via SDK | relative paths; external loads judged by time-to-gameplay |
| Poki | guidance initial <=5MB, total <=8MB (not hard cap); loading <10s | Poki SDK v2 required: init, gameLoadingFinished, gameplayStart/Stop, commercialBreak/rewardedBreak; mute+block input during ads | blocked by CSP — bundle fonts/libraries (done: no Google Fonts, vendored Three.js) |
| GameDistribution | no published size/file limit | GD SDK mandatory, GD_OPTIONS gameId, SDK_READY, pause/mute on SDK_GAME_PAUSE | HTTPS, GD-hosted, no outgoing links |
| itch.io | extracted <=500MB, <=1000 files, single <=200MB, path <=240 chars | none | ZIP with index.html at root |

## This build
- Release: `node tools/build-release.mjs` -> `dist/echo-heist.zip` (~258KB,
  13 files, ~1.07MB extracted). Well inside every limit above.
- Three.js r188 vendored in `vendor/` (MIT, see vendor/THREE-LICENSE.txt),
  lazy-loaded on first level launch; title initial download excludes it.
- 2D canvas fallback: no WebGL / low-end device / `?renderer=2d`.
- Ads adapter (`src/ads.js`) auto-detects CrazyGames/Poki/GameDistribution/
  GameMonetize/Yandex/Google H5; mock preview locally. Portal SDK script
  tags + gameId must be added per-portal at submission (not before, and
  never publish without owner approval).
- Remaining before submission: portal covers/thumbnails, SDK tags per
  portal, Poki gameLoadingFinished wiring check in Inspector, CrazyGames
  QA tool pass, real-device FPS check.
