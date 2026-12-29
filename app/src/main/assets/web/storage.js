/* =========================================================
 * Rang Arrow — Safe localStorage Persistence ("arw_save_v1")
 * ========================================================= */
(function (global) {
  "use strict";

  const CFG = global.GAME_CONFIG;
  const KEY = CFG.SAVE_KEY || "arw_save_v1";

  function todayStamp() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function yesterdayStamp() {
    const d = new Date(Date.now() - 86400000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function createDefaults() {
    return {
      unlockedLevel: 1,
      levelStars: {},
      coins: CFG.COINS.startingCoins,
      bestRushScore: 0,
      ownedSkins: ["rainbow"],
      activeSkin: "rainbow",
      settings: {
        sound: true,
        music: false,
        vibration: true,
      },
      daily: {
        streak: 0,
        lastClaimDate: "",
      },
      tutorialDone: false,
      ads: {
        completedSinceInterstitial: 0,
        lastInterstitialAt: 0,
      },
    };
  }

  function sanitize(raw) {
    const def = createDefaults();
    if (!raw || typeof raw !== "object") return def;

    const unlockedLevel = Number.isInteger(raw.unlockedLevel) && raw.unlockedLevel >= 1
      ? raw.unlockedLevel
      : def.unlockedLevel;

    const levelStars = {};
    if (raw.levelStars && typeof raw.levelStars === "object") {
      Object.keys(raw.levelStars).forEach((k) => {
        const v = Number(raw.levelStars[k]);
        if (Number.isFinite(v) && v >= 1 && v <= 3) {
          levelStars[k] = Math.floor(v);
        }
      });
    }

    const coins = Number.isFinite(Number(raw.coins)) && Number(raw.coins) >= 0
      ? Math.floor(Number(raw.coins))
      : def.coins;

    const bestRushScore = Number.isFinite(Number(raw.bestRushScore)) && Number(raw.bestRushScore) >= 0
      ? Math.floor(Number(raw.bestRushScore))
      : 0;

    const validSkinIds = new Set(CFG.SKINS.map((s) => s.id));
    let ownedSkins = Array.isArray(raw.ownedSkins)
      ? raw.ownedSkins.filter((id) => typeof id === "string" && validSkinIds.has(id))
      : ["rainbow"];
    if (!ownedSkins.includes("rainbow")) ownedSkins.unshift("rainbow");
    ownedSkins = Array.from(new Set(ownedSkins));

    const activeSkin = typeof raw.activeSkin === "string" && ownedSkins.includes(raw.activeSkin)
      ? raw.activeSkin
      : "rainbow";

    const settings = {
      sound: raw.settings && typeof raw.settings.sound === "boolean" ? raw.settings.sound : true,
      music: raw.settings && typeof raw.settings.music === "boolean" ? raw.settings.music : false,
      vibration: raw.settings && typeof raw.settings.vibration === "boolean" ? raw.settings.vibration : true,
    };

    const daily = {
      streak: raw.daily && Number.isInteger(raw.daily.streak) && raw.daily.streak >= 0 ? raw.daily.streak : 0,
      lastClaimDate: raw.daily && typeof raw.daily.lastClaimDate === "string" ? raw.daily.lastClaimDate : "",
    };

    const ads = {
      completedSinceInterstitial:
        raw.ads && Number.isInteger(raw.ads.completedSinceInterstitial) && raw.ads.completedSinceInterstitial >= 0
          ? raw.ads.completedSinceInterstitial
          : 0,
      lastInterstitialAt:
        raw.ads && Number.isFinite(Number(raw.ads.lastInterstitialAt)) && Number(raw.ads.lastInterstitialAt) >= 0
          ? Number(raw.ads.lastInterstitialAt)
          : 0,
    };

    return {
      unlockedLevel,
      levelStars,
      coins,
      bestRushScore,
      ownedSkins,
      activeSkin,
      settings,
      daily,
      tutorialDone: Boolean(raw.tutorialDone),
      ads,
    };
  }

  let data = createDefaults();

  function load() {
    try {
      const text = global.localStorage.getItem(KEY);
      if (text) {
        data = sanitize(JSON.parse(text));
      } else {
        data = createDefaults();
      }
    } catch (_e) {
      data = createDefaults();
    }
    return data;
  }

  function save() {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (_e) {
      // Ignore quota / privacy mode errors gracefully
    }
  }

  function get() {
    return data;
  }

  function canClaimDaily() {
    return data.daily.lastClaimDate !== todayStamp();
  }

  function getNextDailyStreakIndex() {
    if (!canClaimDaily()) {
      return Math.max(0, Math.min(6, (data.daily.streak - 1) % 7));
    }
    if (data.daily.lastClaimDate === yesterdayStamp()) {
      return data.daily.streak % 7;
    }
    return 0;
  }

  function claimDaily() {
    if (!canClaimDaily()) return 0;
    const idx = getNextDailyStreakIndex();
    const reward = CFG.DAILY_REWARDS[idx] || 25;
    data.daily.streak = idx + 1;
    data.daily.lastClaimDate = todayStamp();
    data.coins += reward;
    save();
    return reward;
  }

  function getTotalStars() {
    let total = 0;
    Object.keys(data.levelStars).forEach((k) => {
      total += data.levelStars[k] || 0;
    });
    return total;
  }

  global.RangStorage = {
    load,
    save,
    get,
    canClaimDaily,
    getNextDailyStreakIndex,
    claimDaily,
    getTotalStars,
    todayStamp,
  };
})(window);
