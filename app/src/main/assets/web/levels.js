/* =========================================================
 * Rang Arrow — Seeded Level Generator & Solver Verifier
 * Guarantees non-overlapping, bendy, 100% solvable boards.
 * ========================================================= */
(function (global) {
  "use strict";

  const CFG = global.GAME_CONFIG;

  const DIRS = [
    { name: "N", dx: 0, dy: -1 },
    { name: "E", dx: 1, dy: 0 },
    { name: "S", dx: 0, dy: 1 },
    { name: "W", dx: -1, dy: 0 },
  ];

  // Fast deterministic seeded PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleInPlace(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function lerp(a, b, t) {
    return a + (b - a) * Math.max(0, Math.min(1, t));
  }

  function getTier(levelNum) {
    for (let i = 0; i < CFG.DIFFICULTY.length; i++) {
      const tier = CFG.DIFFICULTY[i];
      if (levelNum >= tier.minLevel && levelNum <= tier.maxLevel) {
        return tier;
      }
    }
    return CFG.DIFFICULTY[CFG.DIFFICULTY.length - 1];
  }

  // Shaped board mask generator: heart, star, diamond
  function buildMask(cols, rows, shape) {
    const mask = [];
    for (let y = 0; y < rows; y++) {
      const row = new Array(cols).fill(true);
      mask.push(row);
    }
    if (!shape) return mask;

    const cx = (cols - 1) / 2;
    const cy = (rows - 1) / 2;
    const rx = Math.max(1, cols / 2 - 0.15);
    const ry = Math.max(1, rows / 2 - 0.15);

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;

        if (shape === "diamond") {
          mask[y][x] = Math.abs(nx) + Math.abs(ny) <= 1.06;
        } else if (shape === "heart") {
          // Shift slightly upward so heart looks balanced on portrait grid
          const hx = nx * 1.18;
          const hy = -(ny - 0.08) * 1.24;
          const eq = Math.pow(hx * hx + hy * hy - 1, 3) - hx * hx * Math.pow(hy, 3);
          mask[y][x] = eq <= 0.18;
        } else if (shape === "star") {
          // 5-point star polar equation
          const angle = Math.atan2(ny, nx) + Math.PI / 2;
          const r = Math.hypot(nx, ny);
          const sector = ((angle % ((2 * Math.PI) / 5)) + (2 * Math.PI) / 5) % ((2 * Math.PI) / 5);
          const distFromTip = Math.abs(sector - Math.PI / 5) / (Math.PI / 5); // 0 inner, 1 tip
          const boundary = 0.56 + 0.52 * Math.pow(distFromTip, 1.35);
          mask[y][x] = r <= boundary;
        }
      }
    }

    // Safety: ensure generous active cell count
    let count = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (mask[y][x]) count++;
      }
    }
    if (count < Math.floor(cols * rows * 0.45)) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (Math.abs((x - cx) / rx) + Math.abs((y - cy) / ry) <= 1.25) {
            mask[y][x] = true;
          }
        }
      }
    }
    return mask;
  }

  function cellKey(x, y) {
    return y * 100 + x;
  }

  function inBounds(x, y, cols, rows) {
    return x >= 0 && y >= 0 && x < cols && y < rows;
  }

  // Returns blocker info { arrow, x, y, dist } or null if clear to edge
  function getBlocker(arrow, arrows, cols, rows) {
    const head = arrow.path[arrow.path.length - 1];
    const dx = arrow.dir.dx;
    const dy = arrow.dir.dy;

    const map = new Map();
    for (let i = 0; i < arrows.length; i++) {
      const a = arrows[i];
      if (a.removed) continue;
      for (let j = 0; j < a.path.length; j++) {
        const p = a.path[j];
        map.set(cellKey(p.x, p.y), a);
      }
    }

    let x = head.x + dx;
    let y = head.y + dy;
    let dist = 1;
    while (inBounds(x, y, cols, rows)) {
      const hit = map.get(cellKey(x, y));
      if (hit) {
        return { arrow: hit, x, y, dist };
      }
      x += dx;
      y += dy;
      dist += 1;
    }
    return null;
  }

  function canArrowEscape(arrow, arrows, cols, rows) {
    return getBlocker(arrow, arrows, cols, rows) === null;
  }

  function findSolvableArrows(arrows, cols, rows) {
    const result = [];
    for (let i = 0; i < arrows.length; i++) {
      const a = arrows[i];
      if (!a.removed && canArrowEscape(a, arrows, cols, rows)) {
        result.push(a);
      }
    }
    return result;
  }

  // Full simulation solver: verifies NO overlap, valid exit rays, and 100% clearable
  function solveLevel(level) {
    const { cols, rows, arrows, mask } = level;
    if (!arrows || arrows.length === 0) return false;

    const occupied = new Map();
    for (let i = 0; i < arrows.length; i++) {
      const a = arrows[i];
      if (!a.path || a.path.length < 2) return false;
      for (let j = 0; j < a.path.length; j++) {
        const p = a.path[j];
        if (!inBounds(p.x, p.y, cols, rows)) return false;
        if (mask && (!mask[p.y] || !mask[p.y][p.x])) return false;
        const k = cellKey(p.x, p.y);
        if (occupied.has(k)) return false; // Overlap detected
        occupied.set(k, a.id);

        if (j > 0) {
          const prev = a.path[j - 1];
          const manhattan = Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
          if (manhattan !== 1) return false; // Disconnected body
        }
      }
      const head = a.path[a.path.length - 1];
      const neck = a.path[a.path.length - 2];
      if (head.x - neck.x !== a.dir.dx || head.y - neck.y !== a.dir.dy) {
        return false; // Arrowhead direction mismatch
      }
    }

    // Clone minimal state and greedily remove all escapable arrows
    const remaining = arrows.map((a) => ({ id: a.id, path: a.path, dir: a.dir, removed: false }));
    let removedCount = 0;
    let progress = true;
    while (progress) {
      progress = false;
      for (let i = 0; i < remaining.length; i++) {
        const a = remaining[i];
        if (a.removed) continue;
        if (canArrowEscape(a, remaining, cols, rows)) {
          a.removed = true;
          removedCount += 1;
          progress = true;
        }
      }
    }
    return removedCount === remaining.length;
  }

  // Assign vibrant distinct colors so neighboring arrows differ
  function colorArrows(arrows, rng) {
    const palette = CFG.COLORS.arrows;
    const cellOwner = new Map();
    arrows.forEach((a, idx) => {
      a.path.forEach((p) => cellOwner.set(cellKey(p.x, p.y), idx));
    });

    const neighbors = arrows.map(() => new Set());
    arrows.forEach((a, idx) => {
      a.path.forEach((p) => {
        for (let d = 0; d < DIRS.length; d++) {
          const nx = p.x + DIRS[d].dx;
          const ny = p.y + DIRS[d].dy;
          const owner = cellOwner.get(cellKey(nx, ny));
          if (owner !== undefined && owner !== idx) {
            neighbors[idx].add(owner);
          }
        }
      });
    });

    // Color highest-degree nodes first
    const order = arrows.map((_, i) => i).sort((a, b) => neighbors[b].size - neighbors[a].size);
    const usageCount = new Array(palette.length).fill(0);
    const assigned = new Array(arrows.length).fill(-1);
    const offset = Math.floor(rng() * palette.length);

    for (let oi = 0; oi < order.length; oi++) {
      const idx = order[oi];
      const forbidden = new Set();
      neighbors[idx].forEach((nb) => {
        if (assigned[nb] !== -1) forbidden.add(assigned[nb]);
      });

      let bestColor = -1;
      let bestUsage = Infinity;
      for (let c = 0; c < palette.length; c++) {
        const ci = (c + offset) % palette.length;
        if (!forbidden.has(ci) && usageCount[ci] < bestUsage) {
          bestUsage = usageCount[ci];
          bestColor = ci;
        }
      }
      if (bestColor === -1) {
        bestColor = (idx + offset) % palette.length;
      }
      assigned[idx] = bestColor;
      usageCount[bestColor] += 1;
      arrows[idx].colorIndex = bestColor;
      arrows[idx].color = palette[bestColor];
    }
  }

  // Try to grow one valid bendy arrow backward from head (hx, hy) facing dir
  function growArrowFrom(hx, hy, dir, cols, rows, mask, occupied, desiredLen, bendChance, maxBends, rng) {
    // 1. Verify exit ray from head to edge is completely clear of occupied cells
    const raySet = new Set();
    let rx = hx + dir.dx;
    let ry = hy + dir.dy;
    while (inBounds(rx, ry, cols, rows)) {
      const rk = cellKey(rx, ry);
      if (occupied.has(rk)) return null;
      raySet.add(rk);
      rx += dir.dx;
      ry += dir.dy;
    }

    // 2. First cell behind head MUST align with -dir
    const nx = hx - dir.dx;
    const ny = hy - dir.dy;
    if (!inBounds(nx, ny, cols, rows)) return null;
    if (!mask[ny][nx]) return null;
    const nk = cellKey(nx, ny);
    if (occupied.has(nk) || raySet.has(nk)) return null;

    const revPath = [
      { x: hx, y: hy },
      { x: nx, y: ny },
    ];
    const selfSet = new Set([cellKey(hx, hy), nk]);
    let curX = nx;
    let curY = ny;
    let curDx = -dir.dx;
    let curDy = -dir.dy;
    let bends = 0;

    while (revPath.length < desiredLen) {
      const straight = { dx: curDx, dy: curDy, isBend: false };
      const turnA = { dx: -curDy, dy: curDx, isBend: true };
      const turnB = { dx: curDy, dy: -curDx, isBend: true };

      const wantsBend = bends < maxBends && rng() < bendChance;
      const candidates = [];
      if (wantsBend) {
        if (rng() < 0.5) {
          candidates.push(turnA, turnB, straight);
        } else {
          candidates.push(turnB, turnA, straight);
        }
      } else {
        candidates.push(straight);
        if (bends < maxBends) {
          if (rng() < 0.5) candidates.push(turnA, turnB);
          else candidates.push(turnB, turnA);
        }
      }

      let moved = false;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const tx = curX + c.dx;
        const ty = curY + c.dy;
        if (!inBounds(tx, ty, cols, rows)) continue;
        if (!mask[ty][tx]) continue;
        const tk = cellKey(tx, ty);
        if (occupied.has(tk) || selfSet.has(tk) || raySet.has(tk)) continue;

        curX = tx;
        curY = ty;
        curDx = c.dx;
        curDy = c.dy;
        if (c.isBend) bends += 1;
        revPath.push({ x: tx, y: ty });
        selfSet.add(tk);
        moved = true;
        break;
      }
      if (!moved) break;
    }

    if (revPath.length < 2) return null;
    revPath.reverse();
    return { path: revPath, dir: { name: dir.name, dx: dir.dx, dy: dir.dy } };
  }

  function generateFromSpec(spec, seed, shape) {
    const { cols, rows, minArrows, maxArrows, minLen, maxLen, bendChance, maxBends } = spec;
    const rng = mulberry32(seed);
    const mask = buildMask(cols, rows, shape);

    const activeCells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (mask[y][x]) activeCells.push({ x, y });
      }
    }

    const effectiveMaxArrows = shape
      ? Math.max(6, Math.min(maxArrows, Math.floor(activeCells.length * 0.42)))
      : maxArrows;
    const effectiveMinArrows = Math.min(minArrows, effectiveMaxArrows);

    const targetArrows = effectiveMinArrows +
      Math.floor(rng() * Math.max(1, effectiveMaxArrows - effectiveMinArrows + 1));

    let bestArrows = [];

    // Try up to 5 fast attempts if a seed packs slightly shy of minArrows
    for (let attempt = 0; attempt < 5; attempt++) {
      const aRng = attempt === 0 ? rng : mulberry32(seed + attempt * 7919);
      const occupied = new Set();
      const arrows = [];

      // Progressively prefer slightly tighter/shorter arrows on retry attempts
      const lenTrim = attempt >= 2 ? 1 : 0;

      const maxIterations = targetArrows * 3 + 12;
      for (let step = 0; step < maxIterations && arrows.length < targetArrows; step++) {
        const freeHeads = [];
        for (let i = 0; i < activeCells.length; i++) {
          const c = activeCells[i];
          const ck = cellKey(c.x, c.y);
          if (occupied.has(ck)) continue;
          for (let d = 0; d < DIRS.length; d++) {
            const dir = DIRS[d];
            const bx = c.x - dir.dx;
            const by = c.y - dir.dy;
            if (!inBounds(bx, by, cols, rows) || !mask[by][bx] || occupied.has(cellKey(bx, by))) {
              continue;
            }
            let rx = c.x + dir.dx;
            let ry = c.y + dir.dy;
            let clear = true;
            let dist = 0;
            while (inBounds(rx, ry, cols, rows)) {
              if (occupied.has(cellKey(rx, ry))) {
                clear = false;
                break;
              }
              dist += 1;
              rx += dir.dx;
              ry += dir.dy;
            }
            if (clear) {
              freeHeads.push({ x: c.x, y: c.y, dir, dist });
            }
          }
        }

        if (freeHeads.length === 0) break;

        // Prefer shorter exit rays (high packing density + natural outer layering)
        // with playful randomness so arrows bend and interlock naturally.
        const distWeight = attempt === 0 ? -0.55 : -0.85;
        for (let i = 0; i < freeHeads.length; i++) {
          const h = freeHeads[i];
          h.score = h.dist * distWeight + aRng() * (attempt === 0 ? 3.2 : 2.1);
        }
        freeHeads.sort((a, b) => b.score - a.score);

        const remainingSlots = Math.max(1, targetArrows - arrows.length);
        const remainingCells = activeCells.length - occupied.size;
        const idealAvg = remainingCells / remainingSlots;
        const capLen = attempt >= 3 ? Math.max(2, Math.floor(idealAvg)) : maxLen;
        let dynMaxLen = Math.max(2, Math.min(capLen, Math.round(idealAvg + 0.35) - lenTrim));
        let dynMinLen = Math.max(2, Math.min(dynMaxLen, minLen - (idealAvg < 3.4 ? 1 : 0) - lenTrim));

        let placed = null;
        const tryCount = Math.min(freeHeads.length, 16);
        for (let k = 0; k < tryCount; k++) {
          const cand = freeHeads[k];
          const desiredLen = dynMinLen + Math.floor(aRng() * Math.max(1, dynMaxLen - dynMinLen + 1));
          const res = growArrowFrom(
            cand.x,
            cand.y,
            cand.dir,
            cols,
            rows,
            mask,
            occupied,
            desiredLen,
            bendChance,
            maxBends,
            aRng
          );
          if (res && res.path.length >= 2) {
            placed = res;
            break;
          }
        }

        if (!placed) break;
        const arrow = {
          id: arrows.length + 1,
          path: placed.path,
          dir: placed.dir,
          color: "#00D4FF",
          colorIndex: 0,
          removed: false,
        };
        arrow.path.forEach((p) => occupied.add(cellKey(p.x, p.y)));
        arrows.push(arrow);
      }

      if (arrows.length > bestArrows.length) {
        bestArrows = arrows;
      }
      if (arrows.length >= effectiveMinArrows) {
        break;
      }
    }

    // Reassign IDs cleanly and color neighboring arrows differently
    bestArrows.forEach((a, i) => {
      a.id = i + 1;
      a.removed = false;
    });
    colorArrows(bestArrows, mulberry32(seed + 4242));

    const level = {
      cols,
      rows,
      shape: shape || null,
      mask,
      arrows: bestArrows,
      totalArrows: bestArrows.length,
    };

    // Final safety solver check
    if (!solveLevel(level)) {
      // Ultra-safe deterministic fallback (never happens in practice due to construction guarantee)
      return buildEmergencyFallback(spec, shape);
    }
    return level;
  }

  function buildEmergencyFallback(spec, shape) {
    const { cols, rows } = spec;
    const mask = buildMask(cols, rows, shape);
    const arrows = [];
    let id = 1;
    for (let y = 0; y < rows && arrows.length < 8; y++) {
      for (let x = 0; x < cols - 1; x++) {
        if (mask[y][x] && mask[y][x + 1]) {
          arrows.push({
            id: id++,
            path: [{ x, y }, { x: x + 1, y }],
            dir: { name: "E", dx: 1, dy: 0 },
            color: CFG.COLORS.arrows[(id - 2) % CFG.COLORS.arrows.length],
            colorIndex: (id - 2) % CFG.COLORS.arrows.length,
            removed: false,
          });
          break;
        }
      }
    }
    return { cols, rows, shape: shape || null, mask, arrows, totalArrows: arrows.length };
  }

  function generateLevel(levelNumber) {
    const lvlNum = Math.max(1, Math.floor(levelNumber || 1));
    const tier = getTier(lvlNum);
    const span = Math.max(1, tier.maxLevel - tier.minLevel);
    const progress = lvlNum >= 61
      ? Math.min(1, (lvlNum - 61) / 80)
      : (lvlNum - tier.minLevel) / span;

    const minArrows = Math.round(lerp(tier.minArrows, Math.max(tier.minArrows, tier.maxArrows - 3), progress * 0.55));
    const maxArrows = Math.round(lerp(Math.min(tier.maxArrows, tier.minArrows + 3), tier.maxArrows, Math.min(1, progress + 0.25)));

    const spec = {
      cols: tier.cols,
      rows: tier.rows,
      minArrows: Math.min(minArrows, maxArrows),
      maxArrows,
      minLen: tier.minLen,
      maxLen: tier.maxLen,
      bendChance: tier.bendChance,
      maxBends: tier.maxBends,
    };

    const isShaped = lvlNum % 10 === 0;
    const shape = isShaped ? CFG.SHAPES[(Math.floor(lvlNum / 10) - 1) % CFG.SHAPES.length] : null;
    const seed = lvlNum * 2654435761 + 1013904223;

    const level = generateFromSpec(spec, seed, shape);
    level.levelNumber = lvlNum;
    level.mode = "classic";
    return level;
  }

  function generateTimeRushLevel(boardIndex) {
    const seed = 900001 + boardIndex * 104729 + Math.floor(Date.now() / 60000) * 131;
    const level = generateFromSpec(CFG.TIME_RUSH_TIER, seed, null);
    level.levelNumber = boardIndex + 1;
    level.mode = "rush";
    return level;
  }

  function generateZenLevel(zenNumber) {
    const num = Math.max(1, Math.floor(zenNumber || 1));
    // Gentle escalating Zen boards capped nicely for relaxing play
    const effectiveLvl = Math.min(24, 1 + Math.floor((num - 1) * 1.4));
    const level = generateLevel(effectiveLvl);
    level.levelNumber = num;
    level.mode = "zen";
    return level;
  }

  global.RangLevels = {
    generateLevel,
    generateTimeRushLevel,
    generateZenLevel,
    solveLevel,
    getBlocker,
    canArrowEscape,
    findSolvableArrows,
    buildMask,
  };
})(typeof window !== "undefined" ? window : globalThis);
