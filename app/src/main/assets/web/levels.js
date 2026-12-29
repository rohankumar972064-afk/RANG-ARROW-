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

  // Shaped board mask generator: 12 crisp, recognizable silhouettes
  function buildMask(cols, rows, shape) {
    const mask = [];
    for (let y = 0; y < rows; y++) {
      mask.push(new Array(cols).fill(true));
    }
    if (!shape) return mask;

    const cx = (cols - 1) / 2;
    const cy = (rows - 1) / 2;
    const rx = Math.max(1, cols / 2 - 0.12);
    const ry = Math.max(1, rows / 2 - 0.12);
    // Use uniform aspect ratio scale for symmetric shapes like heart, star, flower, circle
    const scale = Math.max(1, Math.min(cols, rows) / 2 - 0.15);

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        // nx, ny in [-1..1] stretched to fit board
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        // ux, uy preserve true aspect ratio
        const ux = (x - cx) / scale;
        const uy = (y - cy) / scale;
        const ax = Math.abs(nx);

        let inside = true;
        if (shape === "diamond") {
          inside = ax + Math.abs(ny) <= 1.08;
        } else if (shape === "heart") {
          // Bold classic plump heart silhouette
          const hx = nx * 1.16;
          const hy = -(ny - 0.06) * 1.24;
          const eq = Math.pow(hx * hx + hy * hy - 1, 3) - hx * hx * Math.pow(hy, 3);
          inside = eq <= 0.22;
        } else if (shape === "star") {
          // 5-point bold star
          const angle = Math.atan2(ny, nx) + Math.PI / 2;
          const r = Math.hypot(nx, ny);
          const sector = ((angle % ((2 * Math.PI) / 5)) + (2 * Math.PI) / 5) % ((2 * Math.PI) / 5);
          const tip = Math.abs(sector - Math.PI / 5) / (Math.PI / 5);
          const boundary = 0.56 + 0.54 * Math.pow(tip, 1.25);
          inside = r <= boundary;
        } else if (shape === "circle") {
          inside = nx * nx + ny * ny <= 1.02;
        } else if (shape === "butterfly") {
          // Symmetrical top + bottom wings with clear outer pinch between upper and lower wings
          const topWing = Math.pow((ax - 0.58) / 0.44, 2) + Math.pow((ny + 0.44) / 0.44, 2) <= 1.0;
          const botWing = Math.pow((ax - 0.50) / 0.38, 2) + Math.pow((ny - 0.46) / 0.38, 2) <= 1.0;
          const body = ax <= 0.22 && ny >= -0.78 && ny <= 0.80;
          inside = topWing || botWing || body;
        } else if (shape === "crown") {
          // Solid royal crown base + 3 bold peaks (left, center, right)
          const base = ax <= 0.96 && ny >= 0.14 && ny <= 0.92;
          const centerPeak = ax <= 0.36 * (1 - (ny - 0.2) / -1.12) + 0.08 && ny >= -0.92 && ny <= 0.28;
          const sidePeak = ax >= 0.42 && ax <= 0.96 && ny >= -0.62 + (0.94 - ax) * 1.45 && ny <= 0.32;
          inside = base || centerPeak || sidePeak;
        } else if (shape === "flower") {
          // 5 plump blooming petals + generous center
          const angle = Math.atan2(ny, nx) - Math.PI / 2;
          const r = Math.hypot(nx, ny);
          const petal = 0.78 + 0.26 * Math.cos(5 * angle);
          inside = r <= petal;
        } else if (shape === "house") {
          // Bold triangular pitched roof + cozy square house walls
          const roof = ny <= 0.04 && ny >= -0.96 && ax <= 1.08 * ((ny + 0.98) / 1.02) + 0.06;
          const walls = ny >= -0.02 && ny <= 0.94 && ax <= 0.78;
          inside = roof || walls;
        } else if (shape === "tree") {
          // 2-tier pine/evergreen tree + sturdy trunk
          const topTier = ny >= -0.96 && ny <= -0.05 && ax <= 0.82 * ((ny + 0.98) / 0.96) + 0.08;
          const botTier = ny >= -0.25 && ny <= 0.56 && ax <= 1.04 * ((ny + 0.32) / 0.92) + 0.06;
          const trunk = ny >= 0.52 && ny <= 0.96 && ax <= 0.28;
          inside = topTier || botTier || trunk;
        } else if (shape === "moon") {
          // Thick crescent moon facing right
          const outer = nx * nx + ny * ny <= 1.04;
          const bite = Math.pow(nx - 0.54, 2) + Math.pow(ny + 0.06, 2) <= 0.52;
          inside = outer && !bite;
        } else if (shape === "plus") {
          // Bold rounded medical/arcade plus cross
          const horiz = ax <= 0.98 && Math.abs(ny) <= 0.42;
          const vert = ax <= 0.44 && Math.abs(ny) <= 0.96;
          inside = horiz || vert;
        } else if (shape === "cat") {
          // Cute round cat head + two pointed ears
          const head = Math.pow(nx / 0.94, 2) + Math.pow((ny - 0.2) / 0.76, 2) <= 1.0;
          const earH = (ny + 0.96) / 0.82;
          const leftEar = ny <= -0.14 && ny >= -0.96 && nx <= -0.18 && nx >= -0.94 &&
            Math.abs(nx + 0.58) <= 0.44 * earH + 0.05;
          const rightEar = ny <= -0.14 && ny >= -0.96 && nx >= 0.18 && nx <= 0.94 &&
            Math.abs(nx - 0.58) <= 0.44 * earH + 0.05;
          inside = head || leftEar || rightEar;
        } else {
          inside = Math.hypot(ux, uy) <= 1.1;
        }
        mask[y][x] = inside;
      }
    }

    // Safety fallback only if a tiny grid leaves too few cells
    let count = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (mask[y][x]) count++;
      }
    }
    if (count < 16) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (Math.abs((x - cx) / rx) + Math.abs((y - cy) / ry) <= 1.2) {
            mask[y][x] = true;
          }
        }
      }
    }
    return mask;
  }

  // Deterministic schedule: Level 1 classic tutorial, Level 2+ rich shapes!
  function getLevelShape(levelNumber) {
    const n = Math.max(1, Math.floor(levelNumber || 1));
    if (n === 1) return null; // Clean classic rectangle tutorial
    // Showcase favorite shapes right away:
    if (n === 2) return "heart";
    if (n === 3) return "star";
    if (n === 4) return "diamond";
    if (n === 5) return "crown";
    if (n === 6) return "butterfly";
    if (n === 7) return "flower";
    if (n === 8) return "house";
    if (n === 9) return "tree";
    if (n === 10) return "heart";
    // After level 10: every 6th level is a full dense grid; all others rotate through 12 shapes
    if (n % 6 === 0) return null;
    const shapes = CFG.SHAPES;
    return shapes[(n - 2) % shapes.length];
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

  function countBends(arrows) {
    let total = 0;
    for (let i = 0; i < arrows.length; i++) {
      const p = arrows[i].path;
      for (let k = 2; k < p.length; k++) {
        if (p[k - 1].x - p[k - 2].x !== p[k].x - p[k - 1].x || p[k - 1].y - p[k - 2].y !== p[k].y - p[k - 1].y) {
          total += 1;
        }
      }
    }
    return total;
  }

  // Score how valuable a cell is for trapping earlier arrows (huge bonus for trapping a currently-free arrow!)
  function cellTrapScore(tk, arrowRayMap, blockedByCount, trappedSet) {
    const owners = arrowRayMap ? arrowRayMap.get(tk) : null;
    if (!owners || owners.length === 0) return 0;
    let score = 0;
    for (let i = 0; i < owners.length; i++) {
      const id = owners[i];
      if (trappedSet && trappedSet.has(id)) {
        score += 0.35;
      } else if (blockedByCount[id] === 0) {
        score += 7.5; // Immediately traps a currently-FREE arrow!
      } else {
        score += 1.4; // Adds another layer to the blocking chain
      }
    }
    return score;
  }

  // Try to grow one valid bendy arrow backward from head (hx, hy) facing dir,
  // actively weaving across cells inside arrowRayMap to create multi-layer blocking chains.
  function growArrowFrom(hx, hy, dir, cols, rows, mask, occupied, arrowRayMap, blockedByCount, desiredLen, bendChance, maxBends, rng) {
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
    // Track which previously-free arrows this arrow already traps so it hunts NEW ones!
    const trappedSet = new Set();
    const recordTrapped = (tk) => {
      const owners = arrowRayMap ? arrowRayMap.get(tk) : null;
      if (!owners) return;
      for (let i = 0; i < owners.length; i++) trappedSet.add(owners[i]);
    };
    recordTrapped(cellKey(hx, hy));
    recordTrapped(nk);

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
      const options = [];
      if (wantsBend) {
        options.push(turnA, turnB, straight);
      } else {
        options.push(straight);
        if (bends < maxBends) options.push(turnA, turnB);
      }

      // Score valid steps: strongly prefer trapping unblocked earlier arrows + bending smoothly
      const scored = [];
      for (let i = 0; i < options.length; i++) {
        const c = options[i];
        const tx = curX + c.dx;
        const ty = curY + c.dy;
        if (!inBounds(tx, ty, cols, rows)) continue;
        if (!mask[ty][tx]) continue;
        const tk = cellKey(tx, ty);
        if (occupied.has(tk) || selfSet.has(tk) || raySet.has(tk)) continue;

        const trapScore = cellTrapScore(tk, arrowRayMap, blockedByCount, trappedSet);
        const bendBonus = c.isBend && wantsBend ? 2.6 : (c.isBend && bends < maxBends ? 0.8 : 0);
        // Slightly prefer keeping arrows curled compactly near the board center/neighbors
        let adjOcc = 0;
        for (let d = 0; d < DIRS.length; d++) {
          if (occupied.has(cellKey(tx + DIRS[d].dx, ty + DIRS[d].dy))) adjOcc += 1;
        }
        scored.push({
          c,
          tx,
          ty,
          tk,
          s: trapScore + bendBonus + adjOcc * 0.35 + rng() * 1.2,
        });
      }
      if (scored.length === 0) break;
      scored.sort((a, b) => b.s - a.s);

      const pick = scored[0];
      curX = pick.tx;
      curY = pick.ty;
      curDx = pick.c.dx;
      curDy = pick.c.dy;
      if (pick.c.isBend) bends += 1;
      revPath.push({ x: pick.tx, y: pick.ty });
      selfSet.add(pick.tk);
      recordTrapped(pick.tk);
    }

    if (revPath.length < 2) return null;
    revPath.reverse();
    return { path: revPath, dir: { name: dir.name, dx: dir.dx, dy: dir.dy }, raySet, bends };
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

    // Keep density around ~0.26 on shaped boards so arrows stay long, bendy, and interlocking
    const effectiveMaxArrows = shape
      ? Math.max(5, Math.min(maxArrows, Math.floor(activeCells.length * 0.26)))
      : maxArrows;
    const effectiveMinArrows = Math.min(minArrows, effectiveMaxArrows);

    const targetArrows = effectiveMinArrows +
      Math.floor(rng() * Math.max(1, effectiveMaxArrows - effectiveMinArrows + 1));

    let bestArrows = [];
    let bestPuzzleScore = -Infinity;

    // Run up to 6 fast attempts and pick the most tangled, solvable puzzle!
    for (let attempt = 0; attempt < 6; attempt++) {
      const aRng = attempt === 0 ? rng : mulberry32(seed + attempt * 7919);
      const occupied = new Set();
      // Maps cellKey -> array of arrow indices whose exit ray passes through that cell
      const arrowRayMap = new Map();
      // Number of later arrows blocking each arrow index (0 = currently FREE!)
      const blockedByCount = [];
      const arrows = [];

      const maxIterations = targetArrows * 3 + 16;
      for (let step = 0; step < maxIterations && arrows.length < targetArrows; step++) {
        const freeHeads = [];
        for (let i = 0; i < activeCells.length; i++) {
          const c = activeCells[i];
          const ck = cellKey(c.x, c.y);
          if (occupied.has(ck)) continue;
          const headTrap = cellTrapScore(ck, arrowRayMap, blockedByCount, null);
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
              const neckTrap = cellTrapScore(cellKey(bx, by), arrowRayMap, blockedByCount, null);
              freeHeads.push({ x: c.x, y: c.y, dir, dist, trap: headTrap + neckTrap * 0.7 });
            }
          }
        }

        if (freeHeads.length === 0) break;

        // First ~25%: favor longer interior exit rays so later snaking arrows can trap them!
        // Remaining 75%: aggressively pick heads & necks that trap currently-FREE earlier arrows!
        const fillRatio = occupied.size / Math.max(1, activeCells.length);
        const distWeight = fillRatio < 0.25 ? 0.75 : 0.12;
        for (let i = 0; i < freeHeads.length; i++) {
          const h = freeHeads[i];
          h.score = h.trap * 1.35 + h.dist * distWeight + aRng() * 2.2;
        }
        freeHeads.sort((a, b) => b.score - a.score);

        // Allow full winding length for most arrows; trim gently only when space gets tight
        const remainingSlots = Math.max(1, targetArrows - arrows.length);
        const remainingCells = activeCells.length - occupied.size;
        const idealAvg = remainingCells / remainingSlots;
        const isTight = idealAvg < 3.6 || fillRatio > 0.68;
        const dynMaxLen = isTight
          ? Math.max(3, Math.min(maxLen, Math.round(idealAvg + 1.1)))
          : maxLen;
        const dynMinLen = isTight
          ? Math.max(2, Math.min(dynMaxLen, minLen - 1))
          : Math.min(dynMaxLen, minLen);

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
            arrowRayMap,
            blockedByCount,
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
        const arrowIdx = arrows.length;
        const arrow = {
          id: arrowIdx + 1,
          path: placed.path,
          dir: placed.dir,
          color: "#00D4FF",
          colorIndex: 0,
          removed: false,
        };
        // Mark which earlier arrows this new arrow traps (for fast O(len) tracking)
        const newlyBlocked = new Set();
        arrow.path.forEach((p) => {
          const pk = cellKey(p.x, p.y);
          occupied.add(pk);
          const owners = arrowRayMap.get(pk);
          if (owners) {
            for (let oi = 0; oi < owners.length; oi++) newlyBlocked.add(owners[oi]);
          }
        });
        newlyBlocked.forEach((ownerIdx) => {
          blockedByCount[ownerIdx] += 1;
        });

        // Record this arrow's exit ray so later arrows try to weave across & trap it
        blockedByCount.push(0);
        placed.raySet.forEach((rk) => {
          let list = arrowRayMap.get(rk);
          if (!list) {
            list = [];
            arrowRayMap.set(rk, list);
          }
          list.push(arrowIdx);
        });
        arrows.push(arrow);
      }

      if (arrows.length > 0) {
        let freeNow = 0;
        for (let bi = 0; bi < blockedByCount.length; bi++) {
          if (blockedByCount[bi] === 0) freeNow += 1;
        }
        const freeRatio = freeNow / arrows.length;
        const bends = countBends(arrows);
        const avgBends = bends / arrows.length;
        const fillPct = occupied.size / Math.max(1, activeCells.length);
        const meetsMin = arrows.length >= effectiveMinArrows ? 100 : 0;
        // Strongly reward meeting arrow count, FEWER free arrows at start, MORE bends, and dense packing!
        const puzzleScore = meetsMin + arrows.length * 1.1 - freeRatio * 120 + avgBends * 28 + fillPct * 35;
        if (puzzleScore > bestPuzzleScore) {
          bestPuzzleScore = puzzleScore;
          bestArrows = arrows;
        }
        // Fast early exit when we already got a deeply tangled board
        if (meetsMin > 0 && freeRatio <= 0.22 && avgBends >= 1.25 && fillPct >= 0.72) {
          break;
        }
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

    const shape = getLevelShape(lvlNum);
    const seed = lvlNum * 2654435761 + 1013904223;

    const level = generateFromSpec(spec, seed, shape);
    level.levelNumber = lvlNum;
    level.mode = "classic";
    return level;
  }

  function generateTimeRushLevel(boardIndex) {
    const seed = 900001 + boardIndex * 104729 + Math.floor(Date.now() / 60000) * 131;
    const shape = CFG.SHAPES[boardIndex % CFG.SHAPES.length];
    const level = generateFromSpec(CFG.TIME_RUSH_TIER, seed, shape);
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
    getLevelShape,
    solveLevel,
    getBlocker,
    canArrowEscape,
    findSolvableArrows,
    buildMask,
  };
})(typeof window !== "undefined" ? window : globalThis);
