/* =========================================================
 * Rang Arrow — GameBridge Contract & Browser Preview Mock
 * Talks to ads & native host ONLY through window.GameBridge.
 * ========================================================= */
(function (global) {
  "use strict";

  const CFG = global.GAME_CONFIG;

  function setBannerHeight(px) {
    const h = Math.max(0, Number(px) || 0);
    document.documentElement.style.setProperty("--ad-h", h + "px");
  }

  // Listen for banner height events from native wrapper or mock
  global.addEventListener("gamebridge:banner", (e) => {
    const height = e && e.detail && typeof e.detail.height === "number" ? e.detail.height : 0;
    setBannerHeight(height);
  });

  // Callback registry for native @JavascriptInterface async ad promises
  const pendingCallbacks = {};
  let cbCounter = 1;
  global.__rangBridgeResolve = function (id, result) {
    const fn = pendingCallbacks[id];
    if (fn) {
      delete pendingCallbacks[id];
      fn(result);
    }
  };

  function createNativeAdapter(nativeObj) {
    let parsedConfig = Object.assign({}, CFG.AD_DEFAULTS);
    try {
      if (typeof nativeObj.getConfigJson === "function") {
        const remote = JSON.parse(nativeObj.getConfigJson());
        if (remote && typeof remote === "object") {
          parsedConfig = Object.assign({}, CFG.AD_DEFAULTS, remote);
        }
      }
    } catch (_e) {
      // Keep default config
    }

    return {
      isNative: true,
      config: parsedConfig,
      showBanner() {
        if (!this.config.adsEnabled) return;
        try {
          nativeObj.showBanner();
        } catch (_e) {}
      },
      hideBanner() {
        try {
          nativeObj.hideBanner();
        } catch (_e) {}
      },
      showInterstitial() {
        if (!this.config.adsEnabled) return Promise.resolve();
        return new Promise((resolve) => {
          const id = "int_" + cbCounter++;
          pendingCallbacks[id] = () => resolve();
          try {
            nativeObj.showInterstitial(id);
          } catch (_e) {
            delete pendingCallbacks[id];
            resolve();
          }
        });
      },
      showRewarded() {
        if (!this.config.adsEnabled) return Promise.resolve(false);
        return new Promise((resolve) => {
          const id = "rew_" + cbCounter++;
          pendingCallbacks[id] = (earned) => resolve(Boolean(earned));
          try {
            nativeObj.showRewarded(id);
          } catch (_e) {
            delete pendingCallbacks[id];
            resolve(false);
          }
        });
      },
      exitApp() {
        try {
          nativeObj.exitApp();
        } catch (_e) {}
      },
    };
  }

  function createMockBridge() {
    let bannerEl = null;

    function ensureBannerEl() {
      if (bannerEl) return bannerEl;
      bannerEl = document.createElement("div");
      bannerEl.id = "mock-banner-ad";
      bannerEl.className = "mock-banner-ad";
      bannerEl.textContent = "Test Banner Ad";
      document.body.appendChild(bannerEl);
      return bannerEl;
    }

    return {
      isNative: false,
      config: Object.assign({}, CFG.AD_DEFAULTS),
      showBanner() {
        if (!this.config.adsEnabled) return;
        const el = ensureBannerEl();
        el.style.display = "flex";
        global.dispatchEvent(new CustomEvent("gamebridge:banner", { detail: { height: 60 } }));
      },
      hideBanner() {
        if (bannerEl) bannerEl.style.display = "none";
        global.dispatchEvent(new CustomEvent("gamebridge:banner", { detail: { height: 0 } }));
      },
      showInterstitial() {
        if (!this.config.adsEnabled) return Promise.resolve();
        return new Promise((resolve) => {
          const overlay = document.createElement("div");
          overlay.className = "mock-ad-overlay";
          overlay.innerHTML = `
            <div class="mock-ad-card">
              <div class="mock-ad-badge">AD</div>
              <div class="mock-ad-title">Test Interstitial Ad</div>
              <div class="mock-ad-sub">Preview overlay for browser testing</div>
              <button class="mock-ad-btn" disabled>Close in 2s</button>
            </div>
          `;
          document.body.appendChild(overlay);
          const btn = overlay.querySelector(".mock-ad-btn");
          let left = 2;
          const timer = global.setInterval(() => {
            left -= 1;
            if (left <= 0) {
              global.clearInterval(timer);
              btn.disabled = false;
              btn.textContent = "Close Ad";
            } else {
              btn.textContent = `Close in ${left}s`;
            }
          }, 1000);
          btn.addEventListener("click", () => {
            if (btn.disabled) return;
            global.clearInterval(timer);
            overlay.remove();
            resolve();
          });
        });
      },
      showRewarded() {
        if (!this.config.adsEnabled) return Promise.resolve(false);
        return new Promise((resolve) => {
          let settled = false;
          let left = 3;
          const overlay = document.createElement("div");
          overlay.className = "mock-ad-overlay";
          overlay.innerHTML = `
            <div class="mock-ad-card">
              <div class="mock-ad-badge mock-ad-badge-gold">REWARDED AD</div>
              <div class="mock-ad-title">Test Rewarded Ad</div>
              <div class="mock-ad-count">3</div>
              <div class="mock-ad-sub">Watch to earn your reward</div>
              <button class="mock-ad-btn mock-ad-btn-ghost">Close Early</button>
            </div>
          `;
          document.body.appendChild(overlay);
          const countEl = overlay.querySelector(".mock-ad-count");
          const closeBtn = overlay.querySelector(".mock-ad-btn");

          function finish(result) {
            if (settled) return;
            settled = true;
            global.clearInterval(timer);
            overlay.remove();
            resolve(result);
          }

          const timer = global.setInterval(() => {
            left -= 1;
            if (left <= 0) {
              countEl.textContent = "Done!";
              finish(true);
            } else {
              countEl.textContent = String(left);
            }
          }, 1000);

          closeBtn.addEventListener("click", () => finish(false));
        });
      },
      exitApp() {
        // Browser preview no-op
      },
    };
  }

  // Initialize GameBridge contract
  if (!global.GameBridge) {
    if (global._AndroidBridge) {
      global.GameBridge = createNativeAdapter(global._AndroidBridge);
    } else {
      global.GameBridge = createMockBridge();
    }
  }

  // Interstitial gating controller
  let justWatchedRewarded = false;
  let bannerShownOnce = false;

  const AdsHelper = {
    getConfig() {
      const c = global.GameBridge && global.GameBridge.config;
      return Object.assign({}, CFG.AD_DEFAULTS, c || {});
    },
    isEnabled() {
      return Boolean(this.getConfig().adsEnabled);
    },
    showBannerOnce() {
      if (bannerShownOnce || !this.isEnabled()) return;
      bannerShownOnce = true;
      global.GameBridge.showBanner();
    },
    markRewardedUsed() {
      justWatchedRewarded = true;
    },
    recordLevelCompleted() {
      const save = global.RangStorage.get();
      save.ads.completedSinceInterstitial += 1;
      global.RangStorage.save();
    },
    async maybeShowInterstitialAfterWin(levelNumber) {
      const cfg = this.getConfig();
      if (!cfg.adsEnabled) return;
      if (justWatchedRewarded) {
        justWatchedRewarded = false;
        return;
      }
      if (levelNumber < cfg.firstInterstitialLevel) return;

      const save = global.RangStorage.get();
      if (save.ads.completedSinceInterstitial < cfg.interstitialEvery) return;

      const now = Date.now();
      const gapMs = (cfg.interstitialMinGapSec || 0) * 1000;
      if (save.ads.lastInterstitialAt > 0 && now - save.ads.lastInterstitialAt < gapMs) return;

      save.ads.completedSinceInterstitial = 0;
      save.ads.lastInterstitialAt = now;
      global.RangStorage.save();

      if (global.RangAudio) global.RangAudio.setPaused(true);
      try {
        await global.GameBridge.showInterstitial();
      } finally {
        if (global.RangAudio) global.RangAudio.setPaused(false);
      }
    },
    async watchRewarded() {
      if (!this.isEnabled()) return false;
      if (global.RangAudio) global.RangAudio.setPaused(true);
      let earned = false;
      try {
        earned = Boolean(await global.GameBridge.showRewarded());
      } catch (_e) {
        earned = false;
      } finally {
        if (global.RangAudio) global.RangAudio.setPaused(false);
      }
      if (earned) {
        justWatchedRewarded = true;
      }
      return earned;
    },
  };

  global.RangAds = AdsHelper;
})(window);
