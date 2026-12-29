/* =========================================================
 * Rang Arrow — High-DPI 60fps HTML5 Canvas 2D Renderer
 * Draws the dot grid, glossy rounded arrows, skins, snake
 * escape trails, bump bounce, hint shimmer, rocket blasts,
 * tutorial finger, floating combo callouts, and confetti.
 * ========================================================= */
(function (global) {
  "use strict";

  const CFG = global.GAME_CONFIG;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  }

  function easeInCubic(t) {
    const c = clamp(t, 0, 1);
    return c * c * c;
  }

  function easeInOutQuad(t) {
    const c = clamp(t, 0, 1);
    return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
  }

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    const num = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function adjustHex(hex, factor) {
    const { r, g, b } = hexToRgb(hex);
    const nr = clamp(Math.round(r * factor + (factor > 1 ? 255 * (factor - 1) * 0.4 : 0)), 0, 255);
    const ng = clamp(Math.round(g * factor + (factor > 1 ? 255 * (factor - 1) * 0.4 : 0)), 0, 255);
    const nb = clamp(Math.round(b * factor + (factor > 1 ? 255 * (factor - 1) * 0.4 : 0)), 0, 255);
    return `rgb(${nr},${ng},${nb})`;
  }

  function rgba(hex, a) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }

  // Convert polyline points to sub-sampled cumulative length for smooth snake sliding
  function polylineLength(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    return total;
  }

  function samplePolyline(pts, dist) {
    if (dist <= 0) return { x: pts[0].x, y: pts[0].y, angle: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) };
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const x1 = pts[i - 1].x;
      const y1 = pts[i - 1].y;
      const x2 = pts[i].x;
      const y2 = pts[i].y;
      const seg = Math.hypot(x2 - x1, y2 - y1);
      if (acc + seg >= dist || i === pts.length - 1) {
        const t = seg > 0 ? clamp((dist - acc) / seg, 0, 1) : 1;
        return {
          x: x1 + (x2 - x1) * t,
          y: y1 + (y2 - y1) * t,
          angle: Math.atan2(y2 - y1, x2 - x1),
        };
      }
      acc += seg;
    }
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    return { x: last.x, y: last.y, angle: Math.atan2(last.y - prev.y, last.x - prev.x) };
  }

  // Slice polyline between distance [dStart, dEnd]
  function slicePolyline(pts, dStart, dEnd) {
    const out = [];
    const total = polylineLength(pts);
    const a = clamp(dStart, 0, total);
    const b = clamp(dEnd, 0, total);
    if (b <= a + 0.001) return out;

    let acc = 0;
    out.push(samplePolyline(pts, a));
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      acc += seg;
      if (acc > a + 0.001 && acc < b - 0.001) {
        out.push({ x: pts[i].x, y: pts[i].y });
      }
    }
    out.push(samplePolyline(pts, b));
    return out;
  }

  function strokeRoundedPolyline(ctx, pts) {
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  }

  function distanceToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function drawRoundedHead(ctx, tipX, tipY, angle, headLen, headWidth, fillStyle, highlightColor, glowColor, isBlocked) {
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);

    // Bold rounded arrowhead silhouette (slightly pulled back so body merges seamlessly)
    const back = -headLen * 0.92;
    const wing = headWidth * 0.56;
    const notch = -headLen * 0.68;

    ctx.beginPath();
    ctx.moveTo(headLen * 0.14, 0);
    ctx.lineTo(back, -wing);
    ctx.lineTo(notch, 0);
    ctx.lineTo(back, wing);
    ctx.closePath();

    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2.5, headLen * 0.24);
    ctx.strokeStyle = isBlocked ? CFG.COLORS.blockedFlash : fillStyle;
    if (glowColor) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = headLen * 0.65;
    }
    ctx.stroke();
    ctx.fillStyle = isBlocked ? CFG.COLORS.blockedFlash : fillStyle;
    ctx.fill();

    // Subtle crisp bright highlight on upper cheek of arrowhead
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(headLen * 0.04, -headWidth * 0.05);
    ctx.lineTo(back * 0.78, -wing * 0.58);
    ctx.strokeStyle = highlightColor || "rgba(255,255,255,0.68)";
    ctx.lineWidth = Math.max(1.4, headLen * 0.11);
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.restore();
  }

  function getSkinColors(baseColor, skinId) {
    if (skinId === "gold") {
      return {
        body: "#FFC837",
        bodyDark: "#B87A00",
        glow: "rgba(255, 215, 0, 0.75)",
        highlight: "rgba(255, 252, 220, 0.85)",
        stripe: "rgba(255, 248, 190, 0.55)",
      };
    }
    if (skinId === "neon") {
      return {
        body: baseColor,
        bodyDark: adjustHex(baseColor, 0.85),
        glow: rgba(baseColor, 0.95),
        highlight: "rgba(255, 255, 255, 0.95)",
        stripe: null,
      };
    }
    if (skinId === "candy") {
      return {
        body: baseColor,
        bodyDark: adjustHex(baseColor, 0.72),
        glow: rgba(baseColor, 0.55),
        highlight: "rgba(255, 255, 255, 0.72)",
        stripe: "rgba(255, 255, 255, 0.42)",
      };
    }
    // Rainbow (default)
    return {
      body: baseColor,
      bodyDark: adjustHex(baseColor, 0.7),
      glow: rgba(baseColor, 0.58),
      highlight: "rgba(255, 255, 255, 0.62)",
      stripe: null,
    };
  }

  // Draw one complete arrow along pixel polyline pts
  function drawArrowGeometry(ctx, pts, thickness, headAngle, baseColor, skinId, opts) {
    if (!pts || pts.length < 2) return;
    const o = opts || {};
    const skin = getSkinColors(baseColor, skinId);
    const isBlocked = Boolean(o.blockedFlash);
    const mainColor = isBlocked ? CFG.COLORS.blockedFlash : skin.body;
    const headLen = thickness * 1.42;
    const headW = thickness * 1.80;

    // Trim body slightly before head tip so arrowhead sits cleanly out front
    const totalLen = polylineLength(pts);
    const bodyEnd = Math.max(0.05, totalLen - thickness * 0.34);
    const bodyPts = slicePolyline(pts, 0, bodyEnd);
    const tip = pts[pts.length - 1];

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Optional rocket / hint aura
    if (o.hintPulse > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 224, 71, ${0.4 + 0.45 * o.hintPulse})`;
      ctx.lineWidth = thickness * (1.58 + 0.28 * o.hintPulse);
      ctx.shadowColor = CFG.COLORS.hintGlow;
      ctx.shadowBlur = thickness * 1.1;
      strokeRoundedPolyline(ctx, bodyPts);
      ctx.restore();
    } else if (o.rocketTarget) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 107, 53, ${0.5 + 0.35 * o.rocketPulse})`;
      ctx.lineWidth = thickness * 1.5;
      ctx.shadowColor = CFG.COLORS.rocketGlow;
      ctx.shadowBlur = thickness * 0.9;
      strokeRoundedPolyline(ctx, bodyPts);
      ctx.restore();
    }

    // 3D soft drop shadow beneath arrow
    ctx.save();
    ctx.translate(0, Math.max(2, thickness * 0.16));
    ctx.strokeStyle = "rgba(8, 2, 28, 0.42)";
    ctx.lineWidth = thickness * 1.06;
    strokeRoundedPolyline(ctx, bodyPts);
    ctx.restore();

    // Base glow + main body fill
    ctx.save();
    ctx.shadowColor = isBlocked ? "rgba(255, 46, 84, 0.95)" : skin.glow;
    ctx.shadowBlur = skinId === "neon" ? thickness * 1.15 : thickness * 0.58;

    let bodyStroke = mainColor;
    if (!isBlocked && skinId === "gold") {
      const p0 = pts[0];
      const pN = pts[pts.length - 1];
      const grad = ctx.createLinearGradient(p0.x, p0.y, pN.x, pN.y);
      grad.addColorStop(0, "#FFE875");
      grad.addColorStop(0.5, "#FFB300");
      grad.addColorStop(1, "#FFF1A8");
      bodyStroke = grad;
    } else if (!isBlocked && skinId === "rainbow") {
      const p0 = pts[0];
      const pN = pts[pts.length - 1];
      const grad = ctx.createLinearGradient(p0.x, p0.y, pN.x, pN.y);
      grad.addColorStop(0, adjustHex(baseColor, 0.88));
      grad.addColorStop(1, adjustHex(baseColor, 1.2));
      bodyStroke = grad;
    }

    ctx.strokeStyle = bodyStroke;
    ctx.lineWidth = thickness;
    strokeRoundedPolyline(ctx, bodyPts);
    ctx.restore();

    // Candy Stripes skin overlay
    if (!isBlocked && skinId === "candy") {
      ctx.save();
      ctx.setLineDash([thickness * 0.48, thickness * 0.52]);
      ctx.lineDashOffset = -(o.animTime || 0) * thickness * 0.4;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
      ctx.lineWidth = thickness * 0.86;
      ctx.lineCap = "butt";
      strokeRoundedPolyline(ctx, bodyPts);
      ctx.restore();
    }

    // Inner white-hot core for Neon Glow skin
    if (!isBlocked && skinId === "neon") {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.86)";
      ctx.lineWidth = Math.max(2, thickness * 0.28);
      strokeRoundedPolyline(ctx, bodyPts);
      ctx.restore();
    } else {
      // Crisp specular highlight line slightly offset upward
      ctx.save();
      ctx.translate(-thickness * 0.05, -thickness * 0.14);
      ctx.strokeStyle = isBlocked ? "rgba(255,220,220,0.8)" : skin.highlight;
      ctx.lineWidth = Math.max(1.5, thickness * 0.2);
      const hiPts = slicePolyline(bodyPts, thickness * 0.18, Math.max(0.25, polylineLength(bodyPts) - thickness * 0.1));
      if (hiPts.length >= 2) {
        strokeRoundedPolyline(ctx, hiPts);
      }
      ctx.restore();
    }

    // Arrowhead (always crisp & unmistakable)
    drawRoundedHead(
      ctx,
      tip.x,
      tip.y,
      headAngle,
      headLen,
      headW,
      skinId === "gold" && !isBlocked ? "#FFD700" : mainColor,
      skin.highlight,
      isBlocked ? "rgba(255,46,84,0.9)" : skin.glow,
      isBlocked
    );

    // Subtle tail dot cap for polish
    if (bodyPts.length > 0 && !isBlocked) {
      ctx.beginPath();
      ctx.arc(bodyPts[0].x, bodyPts[0].y, thickness * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fill();
    }

    ctx.restore();
  }

  // Draw mini preview canvas for Skins Shop
  function drawSkinPreview(canvas, skinId) {
    if (!canvas) return;
    const dpr = Math.min(3, global.devicePixelRatio || 1);
    const w = canvas.clientWidth || 120;
    const h = canvas.clientHeight || 64;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const skinObj = CFG.SKINS.find((s) => s.id === skinId) || CFG.SKINS[0];
    const t = Math.max(5.5, Math.min(8.5, h * 0.13));

    const pts1 = [
      { x: w * 0.14, y: h * 0.72 },
      { x: w * 0.42, y: h * 0.72 },
      { x: w * 0.42, y: h * 0.30 },
      { x: w * 0.76, y: h * 0.30 },
    ];
    drawArrowGeometry(ctx, pts1, t, 0, skinObj.previewColors[0], skinId, { animTime: 0.4 });

    const pts2 = [
      { x: w * 0.60, y: h * 0.72 },
      { x: w * 0.85, y: h * 0.72 },
    ];
    drawArrowGeometry(ctx, pts2, t * 0.92, 0, skinObj.previewColors[1], skinId, { animTime: 0.4 });
  }

  class BoardRenderer {
    constructor(canvas, onArrowTap) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.onArrowTap = onArrowTap;

      this.level = null;
      this.skinId = "rainbow";
      this.rocketMode = false;
      this.hintArrowId = null;
      this.showTutorial = false;
      this.tutorialArrowId = null;
      this.paused = false;

      // Layout metrics computed on resize / level load
      this.width = 320;
      this.height = 420;
      this.dpr = 1;
      this.cellSize = 36;
      this.originX = 0;
      this.originY = 0;
      this.boardW = 0;
      this.boardH = 0;

      // Active FX
      this.particles = [];
      this.trails = [];
      this.floaters = [];
      this.confetti = [];
      this.blockerPulse = null; // { x, y, t }
      this.shakeTime = 0;
      this.animTime = 0;
      this.lastFrame = 0;
      this.rafId = null;

      this.handlePointerDown = this.handlePointerDown.bind(this);
      this.handleResize = this.handleResize.bind(this);
      this.loop = this.loop.bind(this);

      this.canvas.addEventListener("pointerdown", this.handlePointerDown, { passive: false });
      global.addEventListener("resize", this.handleResize);
      this.resize();
    }

    destroy() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
      global.removeEventListener("resize", this.handleResize);
    }

    start() {
      if (this.rafId) return;
      this.lastFrame = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }

    setPaused(p) {
      this.paused = Boolean(p);
      if (!this.paused) {
        this.lastFrame = performance.now();
      }
    }

    setLevel(level) {
      this.level = level;
      this.hintArrowId = null;
      this.blockerPulse = null;
      this.particles = [];
      this.trails = [];
      this.floaters = [];
      this.shakeTime = 0;
      if (level) {
        level.arrows.forEach((a) => {
          a.animState = "idle"; // idle | escaping | bumping | exploding
          a.animT = 0;
          a.bumpDist = 0;
        });
      }
      this.computeLayout();
    }

    setSkin(skinId) {
      this.skinId = skinId || "rainbow";
    }

    setRocketMode(active) {
      this.rocketMode = Boolean(active);
    }

    setHintArrow(arrowId) {
      this.hintArrowId = arrowId;
    }

    setTutorial(show, arrowId) {
      this.showTutorial = Boolean(show);
      this.tutorialArrowId = arrowId || null;
    }

    resize() {
      const rect = this.canvas.parentElement
        ? this.canvas.parentElement.getBoundingClientRect()
        : this.canvas.getBoundingClientRect();
      this.width = Math.max(240, rect.width || 320);
      this.height = Math.max(240, rect.height || 400);
      this.dpr = Math.min(3, global.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.computeLayout();
    }

    handleResize() {
      this.resize();
    }

    computeLayout() {
      if (!this.level) return;
      const padX = Math.max(12, Math.min(24, this.width * 0.04));
      const padY = Math.max(12, Math.min(22, this.height * 0.03));
      const innerPad = Math.max(12, Math.min(20, this.width * 0.035));

      const availW = this.width - padX * 2 - innerPad * 2;
      const availH = this.height - padY * 2 - innerPad * 2;

      this.cellSize = Math.max(14, Math.min(58, Math.floor(Math.min(availW / this.level.cols, availH / this.level.rows))));
      this.boardW = this.cellSize * this.level.cols + innerPad * 2;
      this.boardH = this.cellSize * this.level.rows + innerPad * 2;
      this.boardX = (this.width - this.boardW) / 2;
      this.boardY = (this.height - this.boardH) / 2;
      this.originX = this.boardX + innerPad;
      this.originY = this.boardY + innerPad;
    }

    cellCenter(cx, cy) {
      return {
        x: this.originX + (cx + 0.5) * this.cellSize,
        y: this.originY + (cy + 0.5) * this.cellSize,
      };
    }

    arrowToPixels(arrow) {
      return arrow.path.map((p) => this.cellCenter(p.x, p.y));
    }

    spawnSparks(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (60 + Math.random() * 190) * (this.cellSize / 36);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 20,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.32,
          size: Math.max(2.5, this.cellSize * (0.08 + Math.random() * 0.11)),
          color: Math.random() < 0.25 ? "#FFFFFF" : color,
        });
      }
    }

    spawnRocketBurst(arrow) {
      const pts = this.arrowToPixels(arrow);
      pts.forEach((p, idx) => {
        if (idx % 1 === 0) {
          this.spawnSparks(p.x, p.y, "#FF8A00", 8);
          this.spawnSparks(p.x, p.y, arrow.color, 6);
        }
      });
      const head = pts[pts.length - 1];
      this.addFloater(head.x, head.y - 10, "BOOM!", "#FFD60A", 1.15);
    }

    addFloater(x, y, text, color, scale) {
      this.floaters.push({
        x,
        y,
        text,
        color: color || "#FFD60A",
        scale: scale || 1,
        life: 0,
        maxLife: 0.85,
      });
    }

    spawnComboText(text, color) {
      const cx = this.width / 2;
      const cy = Math.max(this.boardY + 46, this.height * 0.24);
      this.addFloater(cx, cy, text, color, 1.32);
    }

    triggerBlockerPulse(bx, by) {
      const pos = this.cellCenter(bx, by);
      this.blockerPulse = { x: pos.x, y: pos.y, t: 0 };
      this.shakeTime = 0.26;
    }

    triggerConfetti(count) {
      const palette = CFG.COLORS.arrows;
      for (let i = 0; i < (count || 90); i++) {
        this.confetti.push({
          x: this.width * (0.1 + Math.random() * 0.8),
          y: -10 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 200,
          vy: 140 + Math.random() * 240,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          w: 7 + Math.random() * 7,
          h: 4 + Math.random() * 5,
          color: palette[Math.floor(Math.random() * palette.length)],
          life: 0,
          maxLife: 2.2 + Math.random() * 1.3,
        });
      }
    }

    triggerEscape(arrow) {
      const head = this.cellCenter(arrow.path[arrow.path.length - 1].x, arrow.path[arrow.path.length - 1].y);
      this.spawnSparks(head.x, head.y, arrow.color, 12);
      arrow.animState = "escaping";
      arrow.animT = 0;
      if (this.hintArrowId === arrow.id) this.hintArrowId = null;
      if (this.tutorialArrowId === arrow.id) this.tutorialArrowId = null;
    }

    triggerBump(arrow, blockerCellDist) {
      arrow.animState = "bumping";
      arrow.animT = 0;
      arrow.bumpDist = Math.max(0.22, (blockerCellDist - 0.82) * this.cellSize);
    }

    triggerExplode(arrow) {
      arrow.animState = "exploding";
      arrow.animT = 0;
      this.spawnRocketBurst(arrow);
      if (this.hintArrowId === arrow.id) this.hintArrowId = null;
      if (this.tutorialArrowId === arrow.id) this.tutorialArrowId = null;
    }

    hitTest(clientX, clientY) {
      if (!this.level) return null;
      const rect = this.canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      // Generous tap radius so small phones feel effortless
      const maxDist = Math.max(24, this.cellSize * 0.72);
      let bestArrow = null;
      let bestDist = maxDist;

      for (let i = 0; i < this.level.arrows.length; i++) {
        const a = this.level.arrows[i];
        if (a.removed || a.animState === "escaping" || a.animState === "exploding") continue;
        const pts = this.arrowToPixels(a);
        for (let j = 1; j < pts.length; j++) {
          const d = distanceToSegment(px, py, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y);
          if (d < bestDist) {
            bestDist = d;
            bestArrow = a;
          }
        }
        // Slight extra bonus for tapping directly on the arrowhead
        const head = pts[pts.length - 1];
        const hd = Math.hypot(px - head.x, py - head.y) * 0.85;
        if (hd < bestDist) {
          bestDist = hd;
          bestArrow = a;
        }
      }
      return bestArrow;
    }

    handlePointerDown(e) {
      if (this.paused || !this.level) return;
      e.preventDefault();
      if (global.RangAudio) global.RangAudio.unlock();
      const arrow = this.hitTest(e.clientX, e.clientY);
      if (arrow && this.onArrowTap) {
        this.onArrowTap(arrow);
      }
    }

    update(dt) {
      this.animTime += dt;
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.blockerPulse) {
        this.blockerPulse.t += dt;
        if (this.blockerPulse.t > 0.55) this.blockerPulse = null;
      }

      if (this.level) {
        for (let i = 0; i < this.level.arrows.length; i++) {
          const a = this.level.arrows[i];
          if (a.animState === "escaping") {
            a.animT += dt / 0.42;
            const pts = this.arrowToPixels(a);
            const pathLen = polylineLength(pts);
            const travelDist = pathLen + Math.max(this.boardW, this.boardH) * 0.72;
            const headPos = a.path[a.path.length - 1];
            const headPx = this.cellCenter(headPos.x, headPos.y);
            const prog = easeInCubic(a.animT);
            const tipDist = pathLen + travelDist * prog;
            const extPts = pts.concat([
              {
                x: headPx.x + a.dir.dx * travelDist * 1.35,
                y: headPx.y + a.dir.dy * travelDist * 1.35,
              },
            ]);
            const trailHead = samplePolyline(extPts, Math.min(polylineLength(extPts), tipDist));
            if (Math.random() < 0.75) {
              this.trails.push({
                x: trailHead.x,
                y: trailHead.y,
                r: Math.max(3, this.cellSize * 0.24),
                color: a.color,
                life: 0,
                maxLife: 0.28,
              });
            }
            if (a.animT >= 1) {
              a.removed = true;
              a.animState = "idle";
            }
          } else if (a.animState === "bumping") {
            a.animT += dt / 0.34;
            if (a.animT >= 1) {
              a.animState = "idle";
              a.animT = 0;
            }
          } else if (a.animState === "exploding") {
            a.animT += dt / 0.24;
            if (a.animT >= 1) {
              a.removed = true;
              a.animState = "idle";
            }
          }
        }
      }

      // Trails
      for (let i = this.trails.length - 1; i >= 0; i--) {
        this.trails[i].life += dt;
        if (this.trails[i].life >= this.trails[i].maxLife) this.trails.splice(i, 1);
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 320 * dt;
        if (p.life >= p.maxLife) this.particles.splice(i, 1);
      }

      // Floaters
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.life += dt;
        f.y -= 52 * dt;
        if (f.life >= f.maxLife) this.floaters.splice(i, 1);
      }

      // Confetti
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        c.life += dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vx *= 0.99;
        c.rot += c.vrot * dt;
        if (c.life >= c.maxLife || c.y > this.height + 60) {
          this.confetti.splice(i, 1);
        }
      }
    }

    drawBoardCard(ctx) {
      const x = this.boardX;
      const y = this.boardY;
      const w = this.boardW;
      const h = this.boardH;
      const r = 24;

      ctx.save();
      // Soft outer glow shadow
      ctx.shadowColor = "rgba(18, 4, 52, 0.55)";
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;

      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = CFG.COLORS.boardBg;
      ctx.fill();

      // Subtle glossy rim
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = this.rocketMode ? 2.5 : 1.5;
      ctx.strokeStyle = this.rocketMode
        ? `rgba(255, 107, 53, ${0.6 + 0.35 * Math.sin(this.animTime * 8)})`
        : CFG.COLORS.boardBorder;
      ctx.stroke();

      // Shaped board glowing silhouette tiles + perimeter outline so heart/star/crown/etc. pop unmistakably
      if (this.level) {
        if (this.level.shape && this.level.mask) {
          const meta = (CFG.SHAPE_META && CFG.SHAPE_META[this.level.shape]) || { tint: "#FF4D9D" };
          const cs = this.cellSize;
          ctx.save();
          // 1. Soft filled cells forming the exact shape silhouette
          ctx.fillStyle = rgba(meta.tint, 0.16);
          for (let gy = 0; gy < this.level.rows; gy++) {
            for (let gx = 0; gx < this.level.cols; gx++) {
              if (!this.level.mask[gy] || !this.level.mask[gy][gx]) continue;
              const px = this.originX + gx * cs + 1;
              const py = this.originY + gy * cs + 1;
              ctx.beginPath();
              ctx.roundRect(px, py, cs - 2, cs - 2, Math.max(4, cs * 0.22));
              ctx.fill();
            }
          }
          // 2. Crisp glowing perimeter border around the outer edge of the shape
          ctx.strokeStyle = rgba(meta.tint, 0.56);
          ctx.lineWidth = Math.max(2, cs * 0.065);
          ctx.lineCap = "round";
          ctx.shadowColor = rgba(meta.tint, 0.65);
          ctx.shadowBlur = 8;
          ctx.beginPath();
          for (let gy = 0; gy < this.level.rows; gy++) {
            for (let gx = 0; gx < this.level.cols; gx++) {
              if (!this.level.mask[gy] || !this.level.mask[gy][gx]) continue;
              const x0 = this.originX + gx * cs;
              const y0 = this.originY + gy * cs;
              const x1 = x0 + cs;
              const y1 = y0 + cs;
              const has = (tx, ty) =>
                ty >= 0 && ty < this.level.rows && tx >= 0 && tx < this.level.cols &&
                this.level.mask[ty] && this.level.mask[ty][tx];
              if (!has(gx, gy - 1)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
              if (!has(gx, gy + 1)) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
              if (!has(gx - 1, gy)) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
              if (!has(gx + 1, gy)) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
            }
          }
          ctx.stroke();
          ctx.restore();
        }

        // Dot grid (only active mask cells on shaped boards)
        const dotR = Math.max(1.8, this.cellSize * 0.085);
        for (let gy = 0; gy < this.level.rows; gy++) {
          for (let gx = 0; gx < this.level.cols; gx++) {
            const active = !this.level.mask || (this.level.mask[gy] && this.level.mask[gy][gx]);
            if (!active) continue;
            const c = this.cellCenter(gx, gy);
            ctx.beginPath();
            ctx.arc(c.x, c.y, dotR, 0, Math.PI * 2);
            ctx.fillStyle = this.level.shape ? CFG.COLORS.dotActiveColor : CFG.COLORS.dotColor;
            ctx.fill();
          }
        }
      }

      ctx.restore();
    }

    drawArrow(ctx, arrow) {
      if (arrow.removed) return;
      const basePts = this.arrowToPixels(arrow);
      const thickness = Math.max(5, Math.min(15, this.cellSize * 0.30));
      const headAngle = Math.atan2(arrow.dir.dy, arrow.dir.dx);

      if (arrow.animState === "exploding") {
        const s = 1 - easeInCubic(arrow.animT);
        ctx.save();
        ctx.globalAlpha = Math.max(0, s);
        drawArrowGeometry(ctx, basePts, thickness * (0.4 + 0.6 * s), headAngle, arrow.color, this.skinId, {
          animTime: this.animTime,
          blockedFlash: arrow.animT < 0.3,
        });
        ctx.restore();
        return;
      }

      if (arrow.animState === "escaping") {
        // Snake slides strictly along its own path & extends forward off the board
        const pathLen = polylineLength(basePts);
        const travel = pathLen + Math.max(this.boardW, this.boardH) * 0.72;
        const headPx = basePts[basePts.length - 1];
        const extPts = basePts.concat([
          {
            x: headPx.x + arrow.dir.dx * travel * 1.4,
            y: headPx.y + arrow.dir.dy * travel * 1.4,
          },
        ]);
        const shift = travel * easeInCubic(arrow.animT);
        const sliced = slicePolyline(extPts, shift, shift + pathLen);
        if (sliced.length >= 2) {
          ctx.save();
          // Clip softly inside expanded viewport margin so it slides smoothly past card edge
          ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (arrow.animT - 0.7) / 0.3));
          drawArrowGeometry(ctx, sliced, thickness, headAngle, arrow.color, this.skinId, {
            animTime: this.animTime,
          });
          ctx.restore();
        }
        return;
      }

      if (arrow.animState === "bumping") {
        const t = arrow.animT;
        // Quick forward bump then elastic bounce back + perpendicular jitter
        let push = 0;
        if (t < 0.28) {
          push = arrow.bumpDist * easeOutCubic(t / 0.28);
        } else {
          const back = (t - 0.28) / 0.72;
          push = arrow.bumpDist * (1 - easeInOutQuad(back));
        }
        const shakeAmp = t < 0.75 ? Math.sin(t * Math.PI * 10) * (1 - t) * 4.5 : 0;
        const perpX = -arrow.dir.dy * shakeAmp;
        const perpY = arrow.dir.dx * shakeAmp;

        const shiftedPts = basePts.map((p) => ({
          x: p.x + arrow.dir.dx * push + perpX,
          y: p.y + arrow.dir.dy * push + perpY,
        }));
        const flashOn = t > 0.08 && t < 0.72;
        drawArrowGeometry(ctx, shiftedPts, thickness, headAngle, arrow.color, this.skinId, {
          animTime: this.animTime,
          blockedFlash: flashOn,
        });
        return;
      }

      const isHint = this.hintArrowId === arrow.id;
      const isTut = this.showTutorial && this.tutorialArrowId === arrow.id;
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 6.5);

      ctx.save();
      if (this.rocketMode) {
        ctx.globalAlpha = 0.96;
      }
      drawArrowGeometry(ctx, basePts, thickness, headAngle, arrow.color, this.skinId, {
        animTime: this.animTime,
        hintPulse: isHint || isTut ? pulse : 0,
        rocketTarget: this.rocketMode,
        rocketPulse: pulse,
      });
      ctx.restore();
    }

    drawTutorialFinger(ctx) {
      if (!this.showTutorial || !this.tutorialArrowId || !this.level) return;
      const arrow = this.level.arrows.find((a) => a.id === this.tutorialArrowId && !a.removed);
      if (!arrow || arrow.animState !== "idle") return;

      const midIdx = Math.floor(arrow.path.length / 2);
      const target = this.cellCenter(arrow.path[midIdx].x, arrow.path[midIdx].y);
      const cycle = (this.animTime % 1.45) / 1.45;
      const tapDip = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI) : 0;

      ctx.save();
      // Expanding tap ripple ring
      if (cycle > 0.12 && cycle < 0.72) {
        const rp = (cycle - 0.12) / 0.6;
        ctx.beginPath();
        ctx.arc(target.x, target.y, this.cellSize * (0.3 + rp * 0.78), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 224, 71, ${(1 - rp) * 0.9})`;
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      // Stylized clean vector pointing hand
      const hx = target.x + 12 + (1 - tapDip) * 4;
      const hy = target.y + 18 + (1 - tapDip) * 10;
      ctx.translate(hx, hy);
      ctx.scale(1 - tapDip * 0.12, 1 - tapDip * 0.12);
      ctx.rotate(-0.32);

      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = "#2B0F77";
      ctx.lineWidth = 2.6;
      ctx.lineJoin = "round";

      ctx.beginPath();
      ctx.roundRect(-8, -28, 16, 30, 8);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.roundRect(-16, -6, 34, 28, 12);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    draw() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      if (!this.level) return;

      ctx.save();
      if (this.shakeTime > 0) {
        const mag = (this.shakeTime / 0.26) * 5.5;
        ctx.translate(Math.sin(this.animTime * 68) * mag, Math.cos(this.animTime * 54) * mag * 0.5);
      }

      // 1. Board Card + Dot Grid
      this.drawBoardCard(ctx);

      // 2. Escape Trails
      for (let i = 0; i < this.trails.length; i++) {
        const tr = this.trails[i];
        const a = 1 - tr.life / tr.maxLife;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r * a, 0, Math.PI * 2);
        ctx.fillStyle = rgba(tr.color, a * 0.58);
        ctx.fill();
      }

      // 3. Arrows (draw escaping arrows last so they glide on top)
      for (let i = 0; i < this.level.arrows.length; i++) {
        const a = this.level.arrows[i];
        if (a.animState !== "escaping" && a.animState !== "bumping") this.drawArrow(ctx, a);
      }
      for (let i = 0; i < this.level.arrows.length; i++) {
        const a = this.level.arrows[i];
        if (a.animState === "escaping" || a.animState === "bumping") this.drawArrow(ctx, a);
      }

      // 4. Blocker red ring feedback
      if (this.blockerPulse) {
        const bp = this.blockerPulse.t / 0.55;
        ctx.beginPath();
        ctx.arc(this.blockerPulse.x, this.blockerPulse.y, this.cellSize * (0.38 + bp * 0.55), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 46, 84, ${(1 - bp) * 0.95})`;
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      // 5. Tutorial Finger
      this.drawTutorialFinger(ctx);

      ctx.restore();

      // 6. Sparks
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const a = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Confetti
      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (c.life - 1.4) / 1.8));
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      // 8. Floating Combo Callouts
      for (let i = 0; i < this.floaters.length; i++) {
        const f = this.floaters[i];
        const p = f.life / f.maxLife;
        const pop = p < 0.16 ? 0.65 + (p / 0.16) * 0.48 : 1.13 - Math.min(0.18, (p - 0.16) * 0.4);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (p - 0.55) / 0.45));
        ctx.font = `900 ${Math.round(28 * f.scale * pop)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 6;
        ctx.strokeStyle = "#1B084D";
        ctx.lineJoin = "round";
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }
    }

    loop(now) {
      this.rafId = requestAnimationFrame(this.loop);
      if (this.paused) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      this.update(dt);
      this.draw();
    }
  }

  global.RangRenderer = {
    BoardRenderer,
    drawSkinPreview,
  };
})(window);
