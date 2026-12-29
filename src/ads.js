// Universal Multi-Portal Ad SDK Adapter for Echo Heist.
// Automatically detects and delegates to whichever ad SDK is present on the host site:
//   - CrazyGames SDK (v2 / v3)
//   - Poki SDK
//   - GameDistribution (gdsdk)
//   - GameMonetize (sdk)
//   - Yandex Games (YaGames)
//   - Google H5 Games Ads (AdSense adBreak / adConfig) for self-hosted sites
// Falls back cleanly to a local preview modal when no live portal SDK is detected.

const INTERSTITIAL_COOLDOWN_MS = 90_000;

class PortalAdBridge {
  constructor() {
    this.provider = 'mock';
    this.busy = false;
    this.lastInterstitialAt = 0;
    this.ysdk = null;
    this._initDone = false;
    this.refreshProvider();
    this._autoInit();
  }

  refreshProvider() {
    if (typeof window === 'undefined') {
      this.provider = 'mock';
      return this.provider;
    }
    if (window.CrazyGames?.SDK?.ad) {
      this.provider = 'crazygames';
    } else if (window.PokiSDK && typeof window.PokiSDK.rewardedBreak === 'function') {
      this.provider = 'poki';
    } else if (window.gdsdk && typeof window.gdsdk.showAd === 'function') {
      this.provider = 'gamedistribution';
    } else if (window.sdk && typeof window.sdk.showBanner === 'function') {
      this.provider = 'gamemonetize';
    } else if (window.YaGames && typeof window.YaGames.init === 'function') {
      this.provider = 'yandex';
    } else if (typeof window.adBreak === 'function') {
      this.provider = 'google_h5';
    } else {
      this.provider = 'mock';
    }
    return this.provider;
  }

  async _autoInit() {
    if (this._initDone || typeof window === 'undefined') return;
    this._initDone = true;
    try {
      this.refreshProvider();
      if (this.provider === 'crazygames' && window.CrazyGames.SDK.init) {
        await window.CrazyGames.SDK.init();
      } else if (this.provider === 'poki' && window.PokiSDK.init) {
        await window.PokiSDK.init();
      } else if (this.provider === 'yandex') {
        this.ysdk = await window.YaGames.init();
        this.ysdk?.features?.LoadingAPI?.ready?.();
      } else if (this.provider === 'google_h5' && typeof window.adConfig === 'function') {
        window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
      }
    } catch {
      // Never block gameplay if a portal SDK fails to initialize.
    }
  }

  getProviderName() {
    this.refreshProvider();
    return this.provider;
  }

  gameplayStart() {
    this.refreshProvider();
    try {
      if (this.provider === 'crazygames') {
        window.CrazyGames.SDK.game?.gameplayStart?.();
      } else if (this.provider === 'poki') {
        window.PokiSDK.gameplayStart?.();
      } else if (this.provider === 'yandex') {
        this.ysdk?.features?.GameplayAPI?.start?.();
      }
    } catch {
      // Ignore portal hook errors.
    }
  }

  gameplayStop() {
    this.refreshProvider();
    try {
      if (this.provider === 'crazygames') {
        window.CrazyGames.SDK.game?.gameplayStop?.();
      } else if (this.provider === 'poki') {
        window.PokiSDK.gameplayStop?.();
      } else if (this.provider === 'yandex') {
        this.ysdk?.features?.GameplayAPI?.stop?.();
      }
    } catch {
      // Ignore portal hook errors.
    }
  }

  happyTime() {
    this.refreshProvider();
    try {
      if (this.provider === 'crazygames') {
        window.CrazyGames.SDK.game?.happytime?.();
      } else if (this.provider === 'poki') {
        window.PokiSDK.happyTime?.();
      }
    } catch {
      // Ignore portal hook errors.
    }
  }

  // Cooldown-gated midgame interstitial between vaults / retries (never spams players).
  async showInterstitial(placement = 'next_level') {
    this.refreshProvider();
    if (this.busy || this.provider === 'mock') return false;
    const now = Date.now();
    if (now - this.lastInterstitialAt < INTERSTITIAL_COOLDOWN_MS) return false;

    this.busy = true;
    this.gameplayStop();
    try {
      if (this.provider === 'crazygames') {
        await new Promise((resolve) => {
          window.CrazyGames.SDK.ad.requestAd('midgame', {
            adStarted: () => {},
            adFinished: () => resolve(true),
            adError: () => resolve(false),
          });
        });
      } else if (this.provider === 'poki' && typeof window.PokiSDK.commercialBreak === 'function') {
        await window.PokiSDK.commercialBreak();
      } else if (this.provider === 'gamedistribution') {
        await window.gdsdk.showAd();
      } else if (this.provider === 'gamemonetize') {
        await window.sdk.showBanner();
      } else if (this.provider === 'yandex' && this.ysdk?.adv?.showFullscreenAdv) {
        await new Promise((resolve) => {
          this.ysdk.adv.showFullscreenAdv({
            callbacks: { onClose: () => resolve(true), onError: () => resolve(false) },
          });
        });
      } else if (this.provider === 'google_h5') {
        await new Promise((resolve) => {
          window.adBreak({
            type: 'next',
            name: placement,
            adBreakDone: () => resolve(true),
          });
        });
      }
      this.lastInterstitialAt = Date.now();
      return true;
    } catch {
      return false;
    } finally {
      this.busy = false; // caller calls gameplayStart() when play actually resumes
    }
  }

  // Rewarded video placement (+5s Time, Extra Echo, 2x Payout, Free Upgrade).
  async showRewarded(label, { onStart, onProgress, onComplete } = {}) {
    this.refreshProvider();
    if (this.busy) return false;
    this.busy = true;
    this.gameplayStop();

    try {
      if (this.provider === 'crazygames') {
        return await new Promise((resolve) => {
          window.CrazyGames.SDK.ad.requestAd('rewarded', {
            adStarted: () => onStart?.(label),
            adFinished: () => {
              onComplete?.(true);
              resolve(true);
            },
            adError: () => {
              onComplete?.(false);
              resolve(false);
            },
          });
        });
      }

      if (this.provider === 'poki') {
        onStart?.(label);
        const ok = await window.PokiSDK.rewardedBreak();
        onComplete?.(Boolean(ok));
        return Boolean(ok);
      }

      if (this.provider === 'gamedistribution') {
        onStart?.(label);
        try {
          await window.gdsdk.showAd(window.gdsdk.AdType?.Rewarded || 'rewarded');
          onComplete?.(true);
          return true;
        } catch {
          onComplete?.(false);
          return false;
        }
      }

      if (this.provider === 'gamemonetize') {
        onStart?.(label);
        try {
          await window.sdk.showBanner();
          onComplete?.(true);
          return true;
        } catch {
          onComplete?.(false);
          return false;
        }
      }

      if (this.provider === 'yandex' && this.ysdk?.adv?.showRewardedVideo) {
        return await new Promise((resolve) => {
          let rewarded = false;
          this.ysdk.adv.showRewardedVideo({
            callbacks: {
              onOpen: () => onStart?.(label),
              onRewarded: () => {
                rewarded = true;
              },
              onClose: () => {
                onComplete?.(rewarded);
                resolve(rewarded);
              },
              onError: () => {
                onComplete?.(false);
                resolve(false);
              },
            },
          });
        });
      }

      if (this.provider === 'google_h5') {
        return await new Promise((resolve) => {
          let rewarded = false;
          window.adBreak({
            type: 'reward',
            name: label || 'reward',
            beforeReward: (showAdFn) => {
              onStart?.(label);
              showAdFn();
            },
            adViewed: () => {
              rewarded = true;
            },
            adDismissed: () => {
              rewarded = false;
            },
            adBreakDone: () => {
              onComplete?.(rewarded);
              resolve(rewarded);
            },
          });
        });
      }

      // Simulated preview when running locally with no live portal SDK.
      onStart?.(label);
      const durationMs = 1900;
      const start = performance.now();
      await new Promise((resolve) => {
        const tick = () => {
          const pct = Math.min(1, (performance.now() - start) / durationMs);
          onProgress?.(pct, Math.ceil(((1 - pct) * durationMs) / 1000));
          if (pct >= 1) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      onComplete?.(true);
      return true;
    } finally {
      this.busy = false; // caller resumes gameplay lifecycle
    }
  }
}

export const adBridge = new PortalAdBridge();
