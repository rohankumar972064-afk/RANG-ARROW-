/* =========================================================
 * Rang Arrow — Web Audio API Synthesizer + Haptics
 * 100% procedural, zero remote files.
 * ========================================================= */
(function (global) {
  "use strict";

  let ctx = null;
  let unlocked = false;
  let paused = false;
  let musicTimer = null;
  let musicStep = 0;

  // Warm dreamy pentatonic scale frequencies (C major / A minor sparkle)
  const MUSIC_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
  const MUSIC_PATTERN = [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 6, 5, 4, 2, 1, 2];

  function settings() {
    return global.RangStorage ? global.RangStorage.get().settings : { sound: true, music: false, vibration: true };
  }

  function ensureContext() {
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch (_e) {
        return null;
      }
    }
    if (ctx.state === "suspended" && !paused) {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    unlocked = true;
    ensureContext();
    if (settings().music && !paused) {
      startMusic();
    }
  }

  function tone(freq, duration, type, volume, delay, slideTo) {
    if (!unlocked || paused || !settings().sound) return;
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume || 0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playTap() {
    tone(540, 0.065, "triangle", 0.09, 0, 680);
  }

  function playEscape(combo) {
    const step = Math.min(10, Math.max(0, (combo || 1) - 1));
    const base = 360 * Math.pow(1.06, step);
    tone(base, 0.12, "sine", 0.14, 0, base * 1.48);
    tone(base * 1.5, 0.14, "triangle", 0.09, 0.035, base * 2.05);
  }

  function playComboMilestone(combo) {
    const boost = Math.min(4, Math.floor((combo || 2) / 2));
    const root = 523.25 * Math.pow(1.06, boost);
    tone(root, 0.14, "sine", 0.11, 0);
    tone(root * 1.25, 0.14, "sine", 0.11, 0.055);
    tone(root * 1.5, 0.22, "triangle", 0.12, 0.11);
  }

  function playBlocked() {
    tone(190, 0.11, "sawtooth", 0.11, 0, 120);
    tone(135, 0.16, "triangle", 0.14, 0.05, 82);
  }

  function playRocket() {
    tone(220, 0.22, "sawtooth", 0.08, 0, 880);
    tone(660, 0.14, "sine", 0.13, 0.14, 240);
    tone(980, 0.18, "triangle", 0.1, 0.18, 1320);
  }

  function playHint() {
    tone(740, 0.16, "sine", 0.1, 0);
    tone(988, 0.24, "sine", 0.1, 0.08);
  }

  function playCoin() {
    tone(987.77, 0.09, "sine", 0.11, 0);
    tone(1318.51, 0.18, "sine", 0.11, 0.06);
  }

  function playStar(index) {
    const freqs = [587.33, 739.99, 987.77];
    const f = freqs[Math.min(2, index || 0)];
    tone(f, 0.18, "triangle", 0.13, 0, f * 1.04);
    tone(f * 2, 0.16, "sine", 0.06, 0.03);
  }

  function playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      tone(n, 0.26, "triangle", 0.13, i * 0.085);
      tone(n * 0.5, 0.26, "sine", 0.07, i * 0.085);
    });
  }

  function playLose() {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => {
      tone(n, 0.24, "sine", 0.12, i * 0.11, n * 0.96);
    });
  }

  function startMusic() {
    stopMusic();
    if (!unlocked || paused || !settings().music) return;
    ensureContext();
    musicTimer = global.setInterval(() => {
      if (paused || !settings().music || !unlocked) return;
      const c = ensureContext();
      if (!c || c.state !== "running") return;
      const idx = MUSIC_PATTERN[musicStep % MUSIC_PATTERN.length];
      const freq = MUSIC_NOTES[idx];
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.65);

      if (musicStep % 4 === 0) {
        const bass = c.createOscillator();
        const bGain = c.createGain();
        bass.type = "triangle";
        bass.frequency.setValueAtTime(freq * 0.5, now);
        bGain.gain.setValueAtTime(0.0001, now);
        bGain.gain.linearRampToValueAtTime(0.022, now + 0.08);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
        bass.connect(bGain);
        bGain.connect(c.destination);
        bass.start(now);
        bass.stop(now + 1.15);
      }
      musicStep++;
    }, 480);
  }

  function stopMusic() {
    if (musicTimer !== null) {
      global.clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  function setPaused(nextPaused) {
    paused = Boolean(nextPaused);
    if (paused) {
      if (ctx && ctx.state === "running") {
        ctx.suspend().catch(() => {});
      }
    } else {
      if (unlocked && ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (unlocked && settings().music && musicTimer === null) {
        startMusic();
      }
    }
  }

  function syncMusicSetting() {
    if (settings().music && unlocked && !paused) {
      startMusic();
    } else {
      stopMusic();
    }
  }

  function haptic(ms) {
    if (!settings().vibration) return;
    const dur = Math.max(8, Math.min(40, ms || 15));
    try {
      if (global._AndroidBridge && typeof global._AndroidBridge.vibrate === "function") {
        global._AndroidBridge.vibrate(dur);
        return;
      }
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(dur);
      }
    } catch (_e) {
      // Ignore unsupported vibration APIs
    }
  }

  global.RangAudio = {
    unlock,
    playTap,
    playEscape,
    playComboMilestone,
    playBlocked,
    playRocket,
    playHint,
    playCoin,
    playStar,
    playWin,
    playLose,
    syncMusicSetting,
    setPaused,
    haptic,
  };
})(window);
