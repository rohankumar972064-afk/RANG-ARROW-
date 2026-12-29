/* =========================================================
 * Rang Arrow — Main Game Controller & UI State Machine
 * Handles screens, Classic/Time Rush/Zen modes, combos,
 * boosters, ads contract events, back button, pause/resume.
 * ========================================================= */
(function (global) {
  "use strict";

  const CFG = global.GAME_CONFIG;
  const Storage = global.RangStorage;
  const Audio = global.RangAudio;
  const Ads = global.RangAds;
  const Levels = global.RangLevels;
  const RendererMod = global.RangRenderer;

  // TV-with-play-triangle SVG for rewarded ad tags
  const TV_ICON_HTML = `<svg viewBox="0 0 24 24" style="width:14px;height:14px;flex-shrink:0" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M10 8l5.5 3L10 14V8z" fill="currentColor"/><path d="M8 21h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

  const HEART_SVG = `<svg viewBox="0 0 24 24" class="heart-icon" aria-hidden="true"><path d="M12 21s-8-4.7-9.6-9.6C1.1 7.4 3.5 3.5 7.4 3.5c2 0 3.7 1.1 4.6 2.6.9-1.5 2.6-2.6 4.6-2.6 3.9 0 6.3 3.9 5 7.9C20 16.3 12 21 12 21z" fill="#FF3B5C" stroke="#FFFFFF" stroke-width="1.4"/></svg>`;
  const HEART_LOST_SVG = `<svg viewBox="0 0 24 24" class="heart-icon heart-lost" aria-hidden="true"><path d="M12 21s-8-4.7-9.6-9.6C1.1 7.4 3.5 3.5 7.4 3.5c2 0 3.7 1.1 4.6 2.6.9-1.5 2.6-2.6 4.6-2.6 3.9 0 6.3 3.9 5 7.9C20 16.3 12 21 12 21z" fill="#3b2669" stroke="rgba(255,255,255,0.4)" stroke-width="1.4"/></svg>`;

  function $(id) {
    return document.getElementById(id);
  }

  // Runtime state
  let currentScreen = "splash";
  let screenHistory = [];
  let mode = "classic"; // classic | rush | zen
  let currentLevelNum = 1;
  let currentLevel = null;
  let hearts = CFG.MAX_HEARTS;
  let mistakes = 0;
  let clearedArrows = 0;
  let comboCount = 0;
  let lastEscapeAt = 0;
  let bumpCooldownUntil = 0;
  let roundEnded = false;
  let winCoinsEarned = 0;
  let doubleCoinsUsed = false;
  let rocketMode = false;
  let pendingBooster = null; // "hint" | "rocket"

  // Time Rush state
  let rushTimerId = null;
  let rushSecondsLeft = CFG.TIME_RUSH_SECONDS;
  let rushBoardsCleared = 0;
  let isAppPaused = false;
  let toastTimer = null;

  let renderer = null;

  const modals = [
    "modal-win",
    "modal-lose",
    "modal-booster",
    "modal-settings",
    "modal-daily",
    "modal-shop",
    "modal-exit",
  ];

  // ================= TOAST =================
  function showToast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.remove("hidden");
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(() => {
      el.classList.add("hidden");
    }, 2200);
  }

  // ================= MODAL HELPERS =================
  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove("hidden");
  }
  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add("hidden");
  }
  function closeAllModals() {
    modals.forEach(closeModal);
  }
  function getOpenModalId() {
    for (let i = modals.length - 1; i >= 0; i--) {
      const el = $(modals[i]);
      if (el && !el.classList.contains("hidden")) return modals[i];
    }
    return null;
  }

  // ================= NAVIGATION =================
  function showScreen(name, pushHistory) {
    if (pushHistory && currentScreen !== name && currentScreen !== "splash") {
      screenHistory.push(currentScreen);
    }
    currentScreen = name;
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    const target = $("screen-" + name);
    if (target) target.classList.add("active");

    if (name === "home") {
      stopRushTimer();
      rocketMode = false;
      updateHomeUI();
      Ads.showBannerOnce();
    } else if (name === "map") {
      stopRushTimer();
      renderLevelMap();
    } else if (name === "game") {
      if (renderer) {
        global.setTimeout(() => renderer.resize(), 40);
      }
      updateBoosterLabels();
    }
  }

  function goBack() {
    const openId = getOpenModalId();
    if (openId) {
      if (openId === "modal-win" || openId === "modal-lose") {
        // Go cleanly back to Home from result screens
        closeAllModals();
        showScreen("home", false);
        return;
      }
      closeModal(openId);
      return;
    }

    if (currentScreen === "game") {
      if (rocketMode) {
        setRocketMode(false);
        return;
      }
      stopRushTimer();
      showScreen(mode === "classic" && screenHistory[screenHistory.length - 1] === "map" ? "map" : "home", false);
      screenHistory = [];
      return;
    }

    if (currentScreen === "map") {
      showScreen("home", false);
      screenHistory = [];
      return;
    }

    if (currentScreen === "home") {
      openModal("modal-exit");
    }
  }

  // ================= HUD & HOME UI =================
  function updateCoinsUI() {
    const coins = Storage.get().coins;
    $("home-coins-val").textContent = String(coins);
    $("game-coins-val").textContent = String(coins);
    $("shop-coins-val").textContent = String(coins);
  }

  function updateHomeUI() {
    const save = Storage.get();
    updateCoinsUI();
    $("play-main-label").textContent = `PLAY · LVL ${save.unlockedLevel}`;
    $("home-stars-label").textContent = `${Storage.getTotalStars()} ★`;
    $("home-rush-best").textContent = `Best: ${save.bestRushScore}`;
    const dot = $("daily-badge");
    if (Storage.canClaimDaily()) {
      dot.classList.remove("hidden");
    } else {
      dot.classList.add("hidden");
    }
  }

  function updateBoosterLabels() {
    const adsOn = Ads.isEnabled();
    const hintTag = $("hint-cost-tag");
    const rocketTag = $("rocket-cost-tag");
    if (adsOn) {
      hintTag.innerHTML = `${CFG.COINS.hintCost} / ${TV_ICON_HTML}`;
      rocketTag.innerHTML = `${CFG.COINS.rocketCost} / ${TV_ICON_HTML}`;
    } else {
      hintTag.textContent = `${CFG.COINS.hintCost}c`;
      rocketTag.textContent = `${CFG.COINS.rocketCost}c`;
    }
  }

  function updateHeartsOrModeUI() {
    const row = $("game-hearts-row");
    const pill = $("game-level-pill");
    if (mode === "classic") {
      const meta = currentLevel && currentLevel.shape && CFG.SHAPE_META && CFG.SHAPE_META[currentLevel.shape];
      const shapeTag = meta ? ` · ${meta.badge} ${meta.label}` : "";
      pill.textContent = `LVL ${currentLevelNum}${shapeTag}`;
      let html = "";
      for (let i = 0; i < CFG.MAX_HEARTS; i++) {
        html += i < hearts ? HEART_SVG : HEART_LOST_SVG;
      }
      row.innerHTML = html;
    } else if (mode === "rush") {
      const meta = currentLevel && currentLevel.shape && CFG.SHAPE_META && CFG.SHAPE_META[currentLevel.shape];
      const shapeTag = meta ? ` · ${meta.badge}` : "";
      pill.textContent = `RUSH · LVL ${rushBoardsCleared + 1}${shapeTag}`;
      const urgent = rushSecondsLeft <= 10 ? " urgent" : "";
      row.innerHTML = `<span class="timer-badge${urgent}">⏱ ${rushSecondsLeft}s</span>`;
    } else {
      const meta = currentLevel && currentLevel.shape && CFG.SHAPE_META && CFG.SHAPE_META[currentLevel.shape];
      const shapeTag = meta ? ` · ${meta.badge} ${meta.label}` : "";
      pill.textContent = `ZEN · #${currentLevelNum}${shapeTag}`;
      row.innerHTML = `<span class="timer-badge" style="color:#b9ffea">∞ Relax Mode</span>`;
    }
  }

  function updateProgressUI() {
    const total = currentLevel ? currentLevel.totalArrows : 1;
    const pct = Math.min(100, Math.round((clearedArrows / Math.max(1, total)) * 100));
    $("game-progress-fill").style.width = `${pct}%`;
    $("game-progress-text").textContent = `${clearedArrows} / ${total}`;
  }

  function setRocketMode(active) {
    rocketMode = Boolean(active);
    if (renderer) renderer.setRocketMode(rocketMode);
    const btn = $("btn-booster-rocket");
    const banner = $("rocket-banner");
    if (rocketMode) {
      btn.classList.add("armed");
      banner.classList.remove("hidden");
    } else {
      btn.classList.remove("armed");
      banner.classList.add("hidden");
    }
  }

  // ================= LEVEL LOADING =================
  function startClassicLevel(lvlNum, fromMap) {
    mode = "classic";
    currentLevelNum = Math.max(1, lvlNum);
    hearts = CFG.MAX_HEARTS;
    mistakes = 0;
    clearedArrows = 0;
    comboCount = 0;
    lastEscapeAt = 0;
    bumpCooldownUntil = 0;
    roundEnded = false;
    doubleCoinsUsed = false;
    stopRushTimer();
    setRocketMode(false);

    currentLevel = Levels.generateLevel(currentLevelNum);
    setupBoardAndShow(fromMap);
  }

  function startTimeRush() {
    mode = "rush";
    rushBoardsCleared = 0;
    startNextTimeRushLevel();
  }

  function startNextTimeRushLevel() {
    mode = "rush";
    rushSecondsLeft = CFG.TIME_RUSH_SECONDS;
    currentLevelNum = rushBoardsCleared + 1;
    hearts = 99;
    mistakes = 0;
    clearedArrows = 0;
    comboCount = 0;
    lastEscapeAt = 0;
    bumpCooldownUntil = 0;
    roundEnded = false;
    doubleCoinsUsed = false;
    setRocketMode(false);

    currentLevel = Levels.generateTimeRushLevel(rushBoardsCleared);
    setupBoardAndShow(false);
    startRushTimer();
  }

  function startZenLevel(zenNum) {
    mode = "zen";
    currentLevelNum = Math.max(1, zenNum || 1);
    hearts = 99;
    mistakes = 0;
    clearedArrows = 0;
    comboCount = 0;
    lastEscapeAt = 0;
    bumpCooldownUntil = 0;
    roundEnded = false;
    doubleCoinsUsed = false;
    stopRushTimer();
    setRocketMode(false);

    currentLevel = Levels.generateZenLevel(currentLevelNum);
    setupBoardAndShow(false);
  }

  function setupBoardAndShow(fromMap) {
    const save = Storage.get();
    renderer.setSkin(save.activeSkin);
    renderer.setLevel(currentLevel);

    // Level 1 finger tutorial
    const showTut = mode === "classic" && currentLevelNum === 1 && !save.tutorialDone;
    if (showTut) {
      const solvable = Levels.findSolvableArrows(currentLevel.arrows, currentLevel.cols, currentLevel.rows);
      renderer.setTutorial(true, solvable[0] ? solvable[0].id : null);
    } else {
      renderer.setTutorial(false, null);
    }

    updateCoinsUI();
    updateHeartsOrModeUI();
    updateProgressUI();
    closeAllModals();
    showScreen("game", fromMap);
  }

  function restartCurrentLevel() {
    if (mode === "classic") startClassicLevel(currentLevelNum, false);
    else if (mode === "rush") startTimeRush();
    else startZenLevel(currentLevelNum);
  }

  // ================= TIME RUSH TIMER =================
  function startRushTimer() {
    stopRushTimer();
    rushTimerId = global.setInterval(() => {
      if (isAppPaused || currentScreen !== "game" || mode !== "rush" || roundEnded) return;
      rushSecondsLeft -= 1;
      updateHeartsOrModeUI();
      if (rushSecondsLeft <= 0) {
        stopRushTimer();
        handleTimeRushEnd();
      }
    }, 1000);
  }

  function stopRushTimer() {
    if (rushTimerId !== null) {
      global.clearInterval(rushTimerId);
      rushTimerId = null;
    }
  }

  // ================= CORE ARROW TAP LOGIC =================
  function onArrowTap(arrow) {
    if (roundEnded || !currentLevel) return;
    if (arrow.removed || arrow.animState !== "idle") return;

    // Rocket booster blasts ANY arrow cleanly
    if (rocketMode) {
      setRocketMode(false);
      Audio.playRocket();
      Audio.haptic(25);
      renderer.triggerExplode(arrow);
      onArrowCleared(arrow, false);
      return;
    }

    const now = performance.now();
    // Prevent fast double taps from penalizing two hearts for one mistake
    if (now < bumpCooldownUntil) return;

    const blocker = Levels.getBlocker(arrow, currentLevel.arrows, currentLevel.cols, currentLevel.rows);
    if (!blocker) {
      // Clear escape!
      const save = Storage.get();
      if (mode === "classic" && currentLevelNum === 1 && !save.tutorialDone) {
        save.tutorialDone = true;
        Storage.save();
        renderer.setTutorial(false, null);
      }

      if (now - lastEscapeAt <= CFG.COMBO_WINDOW_MS) {
        comboCount += 1;
      } else {
        comboCount = 1;
      }
      lastEscapeAt = now;

      Audio.playEscape(comboCount);
      Audio.haptic(14);
      renderer.triggerEscape(arrow);

      // Check combo milestone callout & bonus coins
      let milestone = null;
      for (let i = CFG.COMBO_LABELS.length - 1; i >= 0; i--) {
        if (comboCount >= CFG.COMBO_LABELS[i].min) {
          milestone = CFG.COMBO_LABELS[i];
          break;
        }
      }
      if (milestone && (comboCount === milestone.min || comboCount % 3 === 0)) {
        renderer.spawnComboText(milestone.text, milestone.color);
        Audio.playComboMilestone(comboCount);
        save.coins += milestone.bonus;
        Storage.save();
        updateCoinsUI();
      }

      onArrowCleared(arrow, true);
    } else {
      // Blocked! Bump forward, flash red, bounce back
      comboCount = 0;
      bumpCooldownUntil = now + CFG.BUMP_COOLDOWN_MS;
      Audio.playBlocked();
      Audio.haptic(28);
      renderer.triggerBump(arrow, blocker.dist);
      renderer.triggerBlockerPulse(blocker.x, blocker.y);

      if (mode === "classic") {
        mistakes += 1;
        hearts = Math.max(0, hearts - 1);
        updateHeartsOrModeUI();
        if (hearts <= 0) {
          roundEnded = true;
          global.setTimeout(() => showLoseModal(), 380);
        }
      }
    }
  }

  function onArrowCleared(arrow, countProgress) {
    // Mark logically removed immediately for zero-lag chain tapping
    // Renderer still plays escape/explode animation using its animState
    arrow.removed = false; // keep visible while animating; check remaining logically
    clearedArrows += 1;
    updateProgressUI();

    const remainingActive = currentLevel.arrows.filter(
      (a) => !a.removed && a.animState !== "escaping" && a.animState !== "exploding"
    ).length;

    if (remainingActive === 0 && !roundEnded) {
      roundEnded = true;
      if (mode === "rush") {
        // Stop timer immediately so it cannot hit 0 during the escape animation
        stopRushTimer();
      }
      global.setTimeout(() => handleWin(), 440);
    }
  }

  // Wait — ensure getBlocker skips arrows currently escaping or exploding so fast chain taps feel awesome!
  const origGetBlocker = Levels.getBlocker;
  Levels.getBlocker = function (arrow, arrows, cols, rows) {
    const filtered = arrows.map((a) =>
      a.animState === "escaping" || a.animState === "exploding"
        ? Object.assign({}, a, { removed: true })
        : a
    );
    return origGetBlocker(arrow, filtered, cols, rows);
  };

  // ================= WIN / LOSE / REVIVE =================
  function handleWin() {
    const save = Storage.get();
    Audio.playWin();
    Audio.haptic(30);
    renderer.triggerConfetti(100);

    let stars;
    if (mode === "zen") {
      stars = 3;
      winCoinsEarned = CFG.COINS.winBase + stars * CFG.COINS.perStar;
    } else if (mode === "rush") {
      rushBoardsCleared += 1;
      if (rushBoardsCleared > save.bestRushScore) {
        save.bestRushScore = rushBoardsCleared;
      }
      const timeRatio = rushSecondsLeft / Math.max(1, CFG.TIME_RUSH_SECONDS);
      stars = timeRatio >= 0.5 ? 3 : timeRatio >= 0.25 ? 2 : 1;
      winCoinsEarned = CFG.COINS.timeRushPerBoard + stars * CFG.COINS.perStar;
    } else {
      stars = Math.max(1, 3 - mistakes);
      winCoinsEarned = CFG.COINS.winBase + stars * CFG.COINS.perStar;
    }
    save.coins += winCoinsEarned;

    if (mode === "classic") {
      const prev = save.levelStars[String(currentLevelNum)] || 0;
      if (stars > prev) save.levelStars[String(currentLevelNum)] = stars;
      if (currentLevelNum >= save.unlockedLevel) {
        save.unlockedLevel = currentLevelNum + 1;
      }
      Ads.recordLevelCompleted();
    }
    Storage.save();
    updateCoinsUI();

    if (mode === "zen") {
      $("win-badge").textContent = `ZEN #${currentLevelNum} CLEAR!`;
    } else if (mode === "rush") {
      $("win-badge").textContent = `LEVEL ${currentLevelNum} COMPLETE! (${rushSecondsLeft}s LEFT)`;
    } else {
      $("win-badge").textContent = `LEVEL ${currentLevelNum} CLEAR!`;
    }
    $("win-coins-earned").textContent = `+${winCoinsEarned} Coins`;

    const dblBtn = $("btn-win-double");
    if (Ads.isEnabled() && !doubleCoinsUsed) {
      dblBtn.classList.remove("hidden");
      dblBtn.disabled = false;
      $("win-double-label").textContent = `Double Coins (+${winCoinsEarned})`;
    } else {
      dblBtn.classList.add("hidden");
    }

    // Pop stars one by one
    const starEls = document.querySelectorAll("#win-stars .win-star");
    starEls.forEach((s) => s.classList.remove("earned"));
    openModal("modal-win");
    for (let i = 0; i < stars; i++) {
      global.setTimeout(() => {
        if (starEls[i]) starEls[i].classList.add("earned");
        Audio.playStar(i);
      }, 220 + i * 240);
    }
  }

  function showLoseModal() {
    Audio.playLose();
    Audio.haptic(30);

    $("lose-title").textContent = "OUT OF HEARTS";
    $("lose-sub").textContent = "Revive with 3 hearts and finish this board!";
    $("lose-icon-wrap").classList.remove("hidden");
    $("rush-summary-stats").classList.add("hidden");

    const reviveAdBtn = $("btn-lose-revive-ad");
    const reviveCoinBtn = $("btn-lose-revive-coins");
    if (Ads.isEnabled()) {
      reviveAdBtn.classList.remove("hidden");
    } else {
      reviveAdBtn.classList.add("hidden");
    }
    reviveCoinBtn.classList.remove("hidden");
    $("revive-coins-label").textContent = `Revive · ${CFG.COINS.reviveCost} Coins`;
    openModal("modal-lose");
  }

  function handleTimeRushEnd() {
    roundEnded = true;
    Audio.playLose();
    Audio.haptic(28);
    const save = Storage.get();
    if (rushBoardsCleared > save.bestRushScore) {
      save.bestRushScore = rushBoardsCleared;
      Storage.save();
    }

    $("lose-title").textContent = "TIME'S UP!";
    $("lose-sub").textContent = `Time ended before clearing Level ${currentLevelNum}.`;
    $("lose-icon-wrap").classList.add("hidden");
    $("rush-summary-stats").classList.remove("hidden");
    $("rush-cleared-val").textContent = String(rushBoardsCleared);
    $("rush-best-val").textContent = String(save.bestRushScore);
    $("btn-lose-revive-ad").classList.add("hidden");
    $("btn-lose-revive-coins").classList.add("hidden");
    openModal("modal-lose");
  }

  function grantRevive() {
    hearts = CFG.MAX_HEARTS;
    roundEnded = false;
    bumpCooldownUntil = 0;
    closeModal("modal-lose");
    updateHeartsOrModeUI();
    showToast("Revived with 3 hearts!");
    Audio.playCoin();
  }

  // ================= BOOSTERS =================
  function executeHint() {
    if (!currentLevel) return false;
    const active = currentLevel.arrows.filter(
      (a) => !a.removed && a.animState === "idle"
    );
    const solvable = active.filter(
      (a) => Levels.getBlocker(a, currentLevel.arrows, currentLevel.cols, currentLevel.rows) === null
    );
    if (solvable.length === 0) {
      showToast("No arrows left!");
      return false;
    }
    renderer.setHintArrow(solvable[0].id);
    Audio.playHint();
    Audio.haptic(16);
    showToast("Tap the glowing arrow!");
    return true;
  }

  function executeRocket() {
    setRocketMode(true);
    Audio.playTap();
    showToast("Tap any arrow to blast it!");
  }

  function openBoosterPrompt(type) {
    if (roundEnded || !currentLevel) return;
    if (type === "rocket" && rocketMode) {
      setRocketMode(false);
      return;
    }
    pendingBooster = type;
    const isHint = type === "hint";
    const cost = isHint ? CFG.COINS.hintCost : CFG.COINS.rocketCost;

    $("booster-modal-title").textContent = isHint ? "HINT BOOSTER" : "ROCKET BOOSTER";
    $("booster-modal-sub").textContent = isHint
      ? "Highlights one arrow that can escape right now!"
      : "Blasts any single arrow straight off the board!";
    $("btn-booster-buy-coins").textContent = `Use ${cost} Coins`;

    const adBtn = $("btn-booster-buy-ad");
    if (Ads.isEnabled()) {
      adBtn.classList.remove("hidden");
    } else {
      adBtn.classList.add("hidden");
    }
    openModal("modal-booster");
  }

  // ================= LEVEL MAP =================
  function renderLevelMap() {
    const save = Storage.get();
    $("map-total-stars").textContent = String(Storage.getTotalStars());
    const grid = $("map-grid");
    const count = Math.max(40, Math.ceil((save.unlockedLevel + 16) / 10) * 10);
    let html = "";
    for (let i = 1; i <= count; i++) {
      const unlocked = i <= save.unlockedLevel;
      const isCurrent = i === save.unlockedLevel;
      const stars = save.levelStars[String(i)] || 0;
      const shapeName = Levels.getLevelShape(i);
      const isShaped = Boolean(shapeName);
      const meta = isShaped && CFG.SHAPE_META && CFG.SHAPE_META[shapeName];
      const shapeBadge = meta ? meta.badge : "";
      const cls = `map-node ${unlocked ? "unlocked" : "locked"}${isCurrent ? " current" : ""}${isShaped ? " shaped" : ""}`;
      const starsHtml = unlocked
        ? `<div class="map-stars">${[0, 1, 2].map((s) => `<span class="${s < stars ? "map-star-on" : "map-star-off"}">★</span>`).join("")}</div>`
        : `<div class="map-stars"><span class="map-star-off">🔒</span></div>`;
      html += `<button class="${cls}" type="button" data-lvl="${i}" ${unlocked ? "" : "disabled"} ${isShaped ? `data-shape-icon="${shapeBadge}"` : ""}><span class="map-num">${i}</span>${starsHtml}</button>`;
    }
    grid.innerHTML = html;
    grid.querySelectorAll(".map-node.unlocked").forEach((btn) => {
      btn.addEventListener("click", () => {
        Audio.unlock();
        Audio.playTap();
        Audio.haptic(12);
        const lvl = Number(btn.getAttribute("data-lvl"));
        startClassicLevel(lvl, true);
      });
    });
  }

  // ================= DAILY REWARD =================
  function renderDailyModal() {
    const canClaim = Storage.canClaimDaily();
    const activeIdx = Storage.getNextDailyStreakIndex();
    const grid = $("daily-grid");
    grid.innerHTML = CFG.DAILY_REWARDS.map((amt, i) => {
      const claimed = (!canClaim && i <= activeIdx) || (canClaim && i < activeIdx);
      const isToday = canClaim && i === activeIdx;
      const cls = `daily-card${i === 6 ? " day-7" : ""}${claimed ? " claimed" : ""}${isToday ? " today" : ""}`;
      return `<div class="${cls}"><span class="daily-day">DAY ${i + 1}</span><span class="daily-amt">+${amt}</span><span style="font-size:0.75rem">${claimed ? "✓" : "🪙"}</span></div>`;
    }).join("");

    const claimBtn = $("btn-daily-claim");
    if (canClaim) {
      claimBtn.disabled = false;
      claimBtn.textContent = `CLAIM +${CFG.DAILY_REWARDS[activeIdx]} COINS`;
    } else {
      claimBtn.disabled = true;
      claimBtn.textContent = "Come back tomorrow!";
    }
  }

  // ================= SKINS SHOP =================
  function renderShopModal() {
    const save = Storage.get();
    updateCoinsUI();
    const grid = $("shop-grid");
    grid.innerHTML = CFG.SKINS.map((skin) => {
      const owned = save.ownedSkins.includes(skin.id);
      const equipped = save.activeSkin === skin.id;
      const btnCls = equipped
        ? "btn-3d btn-secondary skin-btn"
        : owned
        ? "btn-3d btn-nav-map skin-btn"
        : "btn-3d btn-play skin-btn";
      const btnText = equipped ? "EQUIPPED" : owned ? "EQUIP" : `${skin.price} Coins`;
      return `
        <div class="skin-card${equipped ? " equipped" : ""}">
          <canvas class="skin-preview-canvas" data-skin-preview="${skin.id}"></canvas>
          <div class="skin-name">${skin.name}</div>
          <div class="skin-desc">${skin.desc}</div>
          <button class="${btnCls}" type="button" data-skin-id="${skin.id}" ${equipped ? "disabled" : ""}>${btnText}</button>
        </div>
      `;
    }).join("");

    // Render crisp live Canvas previews of each skin
    global.requestAnimationFrame(() => {
      grid.querySelectorAll("[data-skin-preview]").forEach((canvas) => {
        RendererMod.drawSkinPreview(canvas, canvas.getAttribute("data-skin-preview"));
      });
    });

    grid.querySelectorAll("[data-skin-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        Audio.unlock();
        const id = btn.getAttribute("data-skin-id");
        const skin = CFG.SKINS.find((s) => s.id === id);
        if (!skin) return;
        const s = Storage.get();
        if (s.ownedSkins.includes(id)) {
          s.activeSkin = id;
          Storage.save();
          if (renderer) renderer.setSkin(id);
          Audio.playCoin();
          Audio.haptic(14);
          showToast(`${skin.name} equipped!`);
          renderShopModal();
        } else if (s.coins >= skin.price) {
          s.coins -= skin.price;
          s.ownedSkins.push(id);
          s.activeSkin = id;
          Storage.save();
          if (renderer) renderer.setSkin(id);
          Audio.playWin();
          Audio.haptic(25);
          showToast(`${skin.name} unlocked!`);
          renderShopModal();
          updateHomeUI();
        } else {
          Audio.playBlocked();
          showToast("Not enough coins!");
        }
      });
    });
  }

  // ================= SETTINGS =================
  function syncSettingsUI() {
    const st = Storage.get().settings;
    $("toggle-sound").checked = st.sound;
    $("toggle-music").checked = st.music;
    $("toggle-vibration").checked = st.vibration;
    $("settings-version").textContent = `${CFG.GAME_NAME} v${CFG.VERSION} · 100% Offline`;
  }

  // ================= WIRE EVENTS =================
  function bindEvents() {
    // Unlock Web Audio on very first pointer gesture anywhere
    document.addEventListener("pointerdown", () => Audio.unlock(), { once: true, passive: true });

    // Home
    $("btn-play-main").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      Audio.haptic(12);
      startClassicLevel(Storage.get().unlockedLevel, false);
    });
    $("btn-mode-classic").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      showScreen("map", true);
    });
    $("btn-mode-rush").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      Audio.haptic(14);
      startTimeRush();
    });
    $("btn-mode-zen").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      Audio.haptic(14);
      startZenLevel(1);
    });
    $("btn-open-map").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      showScreen("map", true);
    });
    $("btn-open-shop").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      renderShopModal();
      openModal("modal-shop");
    });
    $("btn-home-coins").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      renderShopModal();
      openModal("modal-shop");
    });
    $("btn-open-daily").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      renderDailyModal();
      openModal("modal-daily");
    });
    $("btn-open-settings").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      syncSettingsUI();
      openModal("modal-settings");
    });

    // Map
    $("btn-map-back").addEventListener("click", () => {
      Audio.playTap();
      showScreen("home", false);
    });

    // Game HUD
    $("btn-game-back").addEventListener("click", () => {
      Audio.playTap();
      goBack();
    });
    $("btn-game-restart").addEventListener("click", () => {
      Audio.playTap();
      Audio.haptic(14);
      restartCurrentLevel();
    });
    $("btn-booster-hint").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      openBoosterPrompt("hint");
    });
    $("btn-booster-rocket").addEventListener("click", () => {
      Audio.unlock();
      Audio.playTap();
      openBoosterPrompt("rocket");
    });

    // Booster modal
    $("btn-booster-cancel").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-booster");
    });
    $("btn-booster-buy-coins").addEventListener("click", () => {
      const isHint = pendingBooster === "hint";
      const cost = isHint ? CFG.COINS.hintCost : CFG.COINS.rocketCost;
      const save = Storage.get();
      if (save.coins < cost) {
        Audio.playBlocked();
        showToast("Not enough coins!");
        return;
      }
      save.coins -= cost;
      Storage.save();
      updateCoinsUI();
      closeModal("modal-booster");
      if (isHint) executeHint();
      else executeRocket();
    });
    $("btn-booster-buy-ad").addEventListener("click", async () => {
      const isHint = pendingBooster === "hint";
      closeModal("modal-booster");
      const ok = await Ads.watchRewarded();
      if (ok) {
        if (isHint) executeHint();
        else executeRocket();
      } else {
        showToast("Ad not ready, try again");
      }
    });

    // Win modal
    $("btn-win-double").addEventListener("click", async () => {
      if (doubleCoinsUsed) return;
      const btn = $("btn-win-double");
      btn.disabled = true;
      const ok = await Ads.watchRewarded();
      if (ok) {
        doubleCoinsUsed = true;
        const save = Storage.get();
        save.coins += winCoinsEarned;
        Storage.save();
        updateCoinsUI();
        Audio.playCoin();
        Audio.haptic(24);
        $("win-coins-earned").textContent = `+${winCoinsEarned * 2} Coins (2x!)`;
        btn.classList.add("hidden");
        showToast(`Bonus +${winCoinsEarned} coins earned!`);
      } else {
        btn.disabled = false;
        showToast("Ad not ready, try again");
      }
    });

    $("btn-win-next").addEventListener("click", async () => {
      Audio.playTap();
      const finishedLvl = currentLevelNum;
      closeModal("modal-win");
      if (mode === "classic") {
        await Ads.maybeShowInterstitialAfterWin(finishedLvl);
        startClassicLevel(finishedLvl + 1, false);
      } else if (mode === "rush") {
        startNextTimeRushLevel();
      } else {
        startZenLevel(finishedLvl + 1);
      }
    });

    $("btn-win-home").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-win");
      showScreen("home", false);
    });

    // Lose modal
    $("btn-lose-revive-ad").addEventListener("click", async () => {
      const ok = await Ads.watchRewarded();
      if (ok) {
        grantRevive();
      } else {
        showToast("Ad not ready, try again");
      }
    });
    $("btn-lose-revive-coins").addEventListener("click", () => {
      const save = Storage.get();
      if (save.coins < CFG.COINS.reviveCost) {
        Audio.playBlocked();
        showToast("Not enough coins!");
        return;
      }
      save.coins -= CFG.COINS.reviveCost;
      Storage.save();
      updateCoinsUI();
      grantRevive();
    });
    $("btn-lose-retry").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-lose");
      restartCurrentLevel();
    });
    $("btn-lose-home").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-lose");
      showScreen("home", false);
    });

    // Settings
    $("btn-settings-close").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-settings");
    });
    $("toggle-sound").addEventListener("change", (e) => {
      Storage.get().settings.sound = e.target.checked;
      Storage.save();
      Audio.unlock();
      if (e.target.checked) Audio.playTap();
    });
    $("toggle-music").addEventListener("change", (e) => {
      Storage.get().settings.music = e.target.checked;
      Storage.save();
      Audio.unlock();
      Audio.syncMusicSetting();
    });
    $("toggle-vibration").addEventListener("change", (e) => {
      Storage.get().settings.vibration = e.target.checked;
      Storage.save();
      if (e.target.checked) Audio.haptic(18);
    });
    $("btn-privacy-link").addEventListener("click", () => {
      Audio.playTap();
      const url = CFG.PRIVACY_URL;
      if (global._AndroidBridge && typeof global._AndroidBridge.openPrivacy === "function") {
        global._AndroidBridge.openPrivacy(url);
      } else {
        showToast(`Privacy: ${url}`);
      }
    });

    // Daily
    $("btn-daily-close").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-daily");
    });
    $("btn-daily-claim").addEventListener("click", () => {
      const reward = Storage.claimDaily();
      if (reward > 0) {
        Audio.playWin();
        Audio.haptic(26);
        showToast(`Claimed +${reward} coins!`);
        renderDailyModal();
        updateHomeUI();
      }
    });

    // Shop
    $("btn-shop-close").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-shop");
    });

    // Exit dialog
    $("btn-exit-no").addEventListener("click", () => {
      Audio.playTap();
      closeModal("modal-exit");
    });
    $("btn-exit-yes").addEventListener("click", () => {
      closeModal("modal-exit");
      if (global.GameBridge && typeof global.GameBridge.exitApp === "function") {
        global.GameBridge.exitApp();
      }
    });

    // Native Android wrapper lifecycle & back events
    global.addEventListener("gamebridge:back", () => {
      goBack();
    });

    function setAppPaused(paused) {
      isAppPaused = Boolean(paused);
      document.body.classList.toggle("bg-paused", isAppPaused);
      Audio.setPaused(isAppPaused);
      if (renderer) renderer.setPaused(isAppPaused);
    }

    global.addEventListener("gamebridge:pause", () => setAppPaused(true));
    global.addEventListener("gamebridge:resume", () => setAppPaused(false));
    document.addEventListener("visibilitychange", () => {
      setAppPaused(document.hidden);
    });
  }

  // ================= BOOTSTRAP =================
  function init() {
    Storage.load();
    renderer = new RendererMod.BoardRenderer($("game-canvas"), onArrowTap);
    renderer.start();
    bindEvents();
    updateHomeUI();
    updateBoosterLabels();

    // Smooth splash → Home transition
    global.setTimeout(() => {
      showScreen("home", false);
    }, 1200);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
