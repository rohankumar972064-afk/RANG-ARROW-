/* =========================================================
 * Rang Arrow — Centralized Configuration
 * Change game name, URLs, colors, difficulty, prices, and
 * ad defaults in this single file.
 * ========================================================= */
(function (global) {
  "use strict";

  const GAME_CONFIG = {
    GAME_NAME: "Rang Arrow",
    VERSION: "1.0.0",
    PRIVACY_URL: "https://example.github.io/privacy.html",
    SAVE_KEY: "arw_save_v1",

    // Visual Palette
    COLORS: {
      bgStops: ["#2B0F77", "#7B2FF7", "#FF4D9D"],
      boardBg: "rgba(22, 11, 63, 0.85)",
      boardBorder: "rgba(255, 255, 255, 0.16)",
      dotColor: "rgba(255, 255, 255, 0.18)",
      dotActiveColor: "rgba(255, 255, 255, 0.30)",
      blockedFlash: "#FF2E54",
      hintGlow: "#FFE047",
      rocketGlow: "#FF6B35",
      arrows: [
        "#FF3B5C", // Coral Red
        "#FF8A00", // Tangerine
        "#FFD60A", // Sunny Yellow
        "#32E875", // Mint Lime
        "#00D4FF", // Electric Cyan
        "#4D7CFF", // Cobalt Blue
        "#B44CFF", // Vivid Violet
        "#FF5FCB", // Hot Pink
      ],
    },

    // Gameplay Rules
    MAX_HEARTS: 3,
    TIME_RUSH_SECONDS: 60,
    BUMP_COOLDOWN_MS: 360,
    COMBO_WINDOW_MS: 1900,
    COMBO_LABELS: [
      { min: 2, text: "Nice!", bonus: 2, color: "#00D4FF" },
      { min: 3, text: "Great!", bonus: 4, color: "#32E875" },
      { min: 5, text: "Super!", bonus: 6, color: "#FFD60A" },
      { min: 7, text: "WOW!", bonus: 10, color: "#FF5FCB" },
      { min: 10, text: "LEGEND!", bonus: 15, color: "#FF8A00" },
    ],

    // Economy & Prices
    COINS: {
      startingCoins: 120,
      winBase: 10,
      perStar: 1,
      timeRushPerBoard: 15,
      hintCost: 50,
      rocketCost: 80,
      reviveCost: 100,
    },

    // 7-Day Daily Reward Streak
    DAILY_REWARDS: [25, 40, 60, 80, 110, 150, 250],

    // Skins Shop
    SKINS: [
      {
        id: "rainbow",
        name: "Rainbow",
        desc: "Classic vivid colors",
        price: 0,
        previewColors: ["#FF3B5C", "#00D4FF", "#32E875"],
      },
      {
        id: "neon",
        name: "Neon Glow",
        desc: "Electric arcade bloom",
        price: 180,
        previewColors: ["#FF2E97", "#00F5FF", "#39FF14"],
      },
      {
        id: "candy",
        name: "Candy Stripes",
        desc: "Sweet striped glossy arrows",
        price: 320,
        previewColors: ["#FF4D8D", "#FFA600", "#5EE7DF"],
      },
      {
        id: "gold",
        name: "Gold",
        desc: "Pure metallic luxury sheen",
        price: 500,
        previewColors: ["#FFD700", "#FFB300", "#FFF1A8"],
      },
    ],

    // Difficulty Curve Table (used by levels.js)
    // Every 10th level uses a shaped board: heart, star, diamond
    DIFFICULTY: [
      {
        minLevel: 1,
        maxLevel: 3,
        cols: 6,
        rows: 8,
        minArrows: 6,
        maxArrows: 10,
        minLen: 2,
        maxLen: 4,
        bendChance: 0.45,
        maxBends: 1,
      },
      {
        minLevel: 4,
        maxLevel: 10,
        cols: 8,
        rows: 10,
        minArrows: 12,
        maxArrows: 18,
        minLen: 3,
        maxLen: 5,
        bendChance: 0.62,
        maxBends: 2,
      },
      {
        minLevel: 11,
        maxLevel: 25,
        cols: 10,
        rows: 13,
        minArrows: 20,
        maxArrows: 35,
        minLen: 3,
        maxLen: 6,
        bendChance: 0.72,
        maxBends: 3,
      },
      {
        minLevel: 26,
        maxLevel: 60,
        cols: 12,
        rows: 16,
        minArrows: 35,
        maxArrows: 55,
        minLen: 3,
        maxLen: 7,
        bendChance: 0.78,
        maxBends: 3,
      },
      {
        minLevel: 61,
        maxLevel: 999999,
        cols: 14,
        rows: 18,
        minArrows: 55,
        maxArrows: 75,
        minLen: 3,
        maxLen: 8,
        bendChance: 0.82,
        maxBends: 4,
      },
    ],

    TIME_RUSH_TIER: {
      cols: 6,
      rows: 7,
      minArrows: 6,
      maxArrows: 10,
      minLen: 2,
      maxLen: 4,
      bendChance: 0.5,
      maxBends: 1,
    },

    SHAPES: ["heart", "star", "diamond"],

    // Default Ad Settings (overridden by window.GameBridge.config when present)
    AD_DEFAULTS: {
      adsEnabled: true,
      interstitialEvery: 3,
      interstitialMinGapSec: 90,
      firstInterstitialLevel: 3,
    },
  };

  global.GAME_CONFIG = GAME_CONFIG;
})(typeof window !== "undefined" ? window : globalThis);
