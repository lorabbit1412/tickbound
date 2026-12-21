// 地块生成、深度、视野框。

// ═════════════ 世界 ═════════════
function h2(x, y, salt) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const key = p => p.x + ',' + p.y;
const cheb = p => Math.max(Math.abs(p.x), Math.abs(p.y));            // 格数距离（移动/追踪用）
const depthOf = (x, y) => Math.round(Math.hypot(x - ((typeof S !== 'undefined' && S && S.ox) || 0), y - ((typeof S !== 'undefined' && S && S.oy) || 0)));              // 深度：直线距离
const chunkX = x => Math.floor(x / 10);
const chunkY = y => Math.floor(y / 10);
const BIOME_B = 5;

function biomeChunk(cx, cy) {
  const r = h2(cx, cy, S.seed + 31);
  if (r < 0.10) return 'sand';
  if (r < 0.34) return 'ice';
  if (r < 0.54) return 'wind';
  return 'plain';
}

// 5×5 一块，且靠边的格子有三成概率被邻块"啃"一口，边界就不会是直线
function biomeOf(x, y) {
  const cx = Math.floor(x / BIOME_B), cy = Math.floor(y / BIOME_B);
  const lx = x - cx * BIOME_B, ly = y - cy * BIOME_B;
  if (lx === 0 || lx === BIOME_B - 1 || ly === 0 || ly === BIOME_B - 1) {
    if (h2(x, y, S.seed + 33) < 0.32) {
      let nx = cx, ny = cy;
      if (lx === 0) nx--;
      else if (lx === BIOME_B - 1) nx++;
      else if (ly === 0) ny--;
      else ny++;
      return biomeChunk(nx, ny);
    }
  }
  return biomeChunk(cx, cy);
}

function windDirOf(x, y) {
  return ['U','D','L','R'][Math.floor(h2(chunkX(x), chunkY(y), S.seed + 37) * 4)];
}

// ── 墙：每 6×6 块抽一种形态，位置也随机 ──
const WALL_B = 6;
let wallCache = new Map();

function wallPlan(bx, by) {
  const ck = bx + ',' + by;
  if (wallCache.has(ck)) return wallCache.get(ck);
  const B = WALL_B;
  const r = h2(bx, by, S.seed + 301);
  let plan = null;
  if (r >= 0.40) {
    // 位置取 1..B-2：墙永远不贴块边，免得跨块连成一圈把人关死
    const pos = 1 + Math.floor(h2(bx, by, S.seed + 303) * (B - 2));
    const gw = h2(bx, by, S.seed + 305) < 0.35 ? 2 : 1;
    const gap = Math.floor(h2(bx, by, S.seed + 307) * (B - gw + 1));
    const vertical = h2(bx, by, S.seed + 309) < 0.5;
    if (r < 0.66) {
      plan = { kind: 'line', pos, gap, gw, vertical };
    } else if (r < 0.90) {
      const n = h2(bx, by, S.seed + 311) < 0.45 ? 2 : 1;
      const segs = [];
      for (let i = 0; i < n; i++) {
        const salt = S.seed + 313 + i * 9;
        const len = 2 + Math.floor(h2(bx, by, salt) * 3);
        const from = 1 + Math.floor(h2(bx, by, salt + 1) * (B - 1 - len));
        segs.push({
          pos: 1 + Math.floor(h2(bx, by, salt + 2) * (B - 2)),
          from, len,
          vertical: h2(bx, by, salt + 3) < 0.5,
        });
      }
      plan = { kind: 'dash', segs };
    } else {
      // T 形：一条穿块带缺口的墙 + 一段从块边垂下来的短墙
      plan = { kind: 'tee', pos, gap, gw, vertical, armPos: 1 + Math.floor(h2(bx, by, S.seed + 317) * (B - 2)) };
    }
  }
  wallCache.set(ck, plan);
  return plan;
}

// 每格属于哪条墙体：axis 是它延伸的方向，null 表示不是墙
function wallInfo(x, y) {
  const B = WALL_B;
  const bx = Math.floor(x / B), by = Math.floor(y / B);
  const plan = wallPlan(bx, by);
  if (!plan) return null;
  const lx = ((x % B) + B) % B, ly = ((y % B) + B) % B;
  if (plan.kind === 'dash') {
    for (const s of plan.segs) {
      if (s.vertical) {
        if (lx === s.pos && ly >= s.from && ly < s.from + s.len) return { axis: 'v', kind: 'dash' };
      } else if (ly === s.pos && lx >= s.from && lx < s.from + s.len) return { axis: 'h', kind: 'dash' };
    }
    return null;
  }
  const inGap = a => a >= plan.gap && a < plan.gap + plan.gw;
  if (plan.vertical) {
    if (lx === plan.pos && !inGap(ly)) return { axis: 'v', kind: plan.kind };
    if (plan.kind === 'tee' && ly === plan.armPos && lx < plan.pos) return { axis: 'h', kind: 'dash' };
  } else {
    if (ly === plan.pos && !inGap(lx)) return { axis: 'h', kind: plan.kind };
    if (plan.kind === 'tee' && lx === plan.armPos && ly < plan.pos) return { axis: 'v', kind: 'dash' };
  }
  return null;
}

const WALL_NB = [[0, -1], [0, 1], [-1, 0], [1, 0]];

// ── 死区自检 ──
// 光靠"墙怎么摆"没法保证不围死（四面对角墙也能把一格关住），
// 所以按 12×12 瓦片生成后做一次连通性检查，发现被围住的空地就在瓦片内墙拆一格开口。
const WALL_TILE = 12, WALL_HALO = 2;
let wallFixCache = new Map();

function wallFix(tx, ty) {
  const ck = tx + ',' + ty;
  if (wallFixCache.has(ck)) return wallFixCache.get(ck);
  const N = WALL_TILE + WALL_HALO * 2;
  const x0 = tx * WALL_TILE - WALL_HALO, y0 = ty * WALL_TILE - WALL_HALO;
  const removed = new Set();
  const isWall = (i, j) => {
    const x = x0 + i, y = y0 + j;
    if (removed.has(x + ',' + y)) return false;
    if (wallInfo(x, y)) return true;
    const room = roomAt(x, y);              // 房间墙也算墙，但绝不拆它
    return !!room && room.type === 'wall';
  };
  for (let pass = 0; pass < 3; pass++) {
    const seen = new Set();
    const q = [];
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        if (i !== 0 && j !== 0 && i !== N - 1 && j !== N - 1) continue;
        if (isWall(i, j)) continue;
        const k = i + ',' + j;
        seen.add(k); q.push([i, j]);
      }
    }
    while (q.length) {
      const [i, j] = q.pop();
      for (const [di, dj] of WALL_NB) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const k = ni + ',' + nj;
        if (seen.has(k) || isWall(ni, nj)) continue;
        seen.add(k); q.push([ni, nj]);
      }
    }
    let fixed = 0;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        if (seen.has(i + ',' + j) || isWall(i, j)) continue;

        // 找到一块走不到的空地：在它旁边拆一格墙（只拆本瓦片内的）
        let done = false;
        for (const [di, dj] of WALL_NB) {
          const ni = i + di, nj = j + dj;
          if (ni < WALL_HALO || nj < WALL_HALO) continue;
          if (ni >= WALL_HALO + WALL_TILE || nj >= WALL_HALO + WALL_TILE) continue;
          if (!wallInfo(x0 + ni, y0 + nj)) continue;   // 只拆墙带，房间墙不动
          removed.add((x0 + ni) + ',' + (y0 + nj));
          fixed++;
          done = true;
          break;
        }
        if (!done) { /* 墙不在这块瓦片里，交给隔壁瓦片处理 */ }
      }
    }
    if (!fixed) break;
  }
  wallFixCache.set(ck, removed);
  return removed;
}

function wallBand(x, y) {
  if (!wallInfo(x, y)) return false;
  const tx = Math.floor(x / WALL_TILE), ty = Math.floor(y / WALL_TILE);
  return !wallFix(tx, ty).has(x + ',' + y);
}

const ROOM_B = 12, ROOM_SMALL = 5, ROOM_BIG = 6;
let roomCache = new Map();

function roomInfo(bx, by) {
  const ck = bx + ',' + by;
  if (roomCache.has(ck)) return roomCache.get(ck);
  let info = null;
  if (h2(bx, by, S.seed + 111) <= 0.36) {
    // 大小 5 或 6，位置在块内随机漂：锚点不再固定
    const size = h2(bx, by, S.seed + 141) < 0.62 ? ROOM_SMALL : ROOM_BIG;
    const span = ROOM_B - size;
    const ox = bx * ROOM_B + 1 + Math.floor(h2(bx, by, S.seed + 143) * (span - 1));
    const oy = by * ROOM_B + 1 + Math.floor(h2(bx, by, S.seed + 145) * (span - 1));

    // 出生点安全区（3×3 + 十字出口）不盖房子
    const clear = ox + size - 1 < -2 || ox > 2 || oy + size - 1 < -2 || oy > 2;
    if (clear) {
      const n = 2 + Math.floor(h2(bx, by, S.seed + 119) * 3);
      let sv = Math.floor(h2(bx, by, S.seed + 123) * 1e9) >>> 0;
      const sidesAll = [0, 1, 2, 3];
      for (let i = 3; i > 0; i--) {
        sv = (Math.imul(sv, 1664525) + 1013904223) >>> 0;
        const j = sv % (i + 1);
        const t = sidesAll[i]; sidesAll[i] = sidesAll[j]; sidesAll[j] = t;
      }
      const doors = [], outs = [];
      for (let k = 0; k < n; k++) {
        const s = sidesAll[k];
        sv = (Math.imul(sv, 1664525) + 1013904223) >>> 0;
        const off = 1 + (sv % (size - 2));
        if (s === 0) { doors.push({ x: off, y: 0 }); outs.push({ x: off, y: -1 }); }
        else if (s === 1) { doors.push({ x: size - 1, y: off }); outs.push({ x: size, y: off }); }
        else if (s === 2) { doors.push({ x: off, y: size - 1 }); outs.push({ x: off, y: size }); }
        else { doors.push({ x: 0, y: off }); outs.push({ x: -1, y: off }); }
      }
      const c = Math.floor((size - 1) / 2);
      const tr = { x: c, y: c };
      let cut = null;
      if (h2(bx, by, S.seed + 147) < 0.28) {
        const k = Math.floor(h2(bx, by, S.seed + 149) * 4);
        cut = [{ x: 0, y: 0 }, { x: size - 1, y: 0 }, { x: 0, y: size - 1 }, { x: size - 1, y: size - 1 }][k];
      }
      let pillar = null;
      if (h2(bx, by, S.seed + 151) < 0.32) {
        const px = 1 + Math.floor(h2(bx, by, S.seed + 153) * (size - 2));
        const py = 1 + Math.floor(h2(bx, by, S.seed + 155) * (size - 2));
        const nearDoor = doors.some(d => Math.abs(d.x - px) + Math.abs(d.y - py) <= 1);
        if (!(px === tr.x && py === tr.y) && !nearDoor) pillar = { x: px, y: py };
      }
      info = { size, ox, oy, doors, outs, tr, cut, pillar };
    }
  }
  roomCache.set(ck, info);
  return info;
}

function roomAt(x, y) {
  const bx = Math.floor(x / ROOM_B), by = Math.floor(y / ROOM_B);
  const info = roomInfo(bx, by);
  if (!info) return null;
  const SIZE = info.size;
  const lx = x - info.ox, ly = y - info.oy;
  if (lx < -1 || lx > SIZE || ly < -1 || ly > SIZE) return null;
  for (const o of info.outs) if (o.x === lx && o.y === ly) return { type: 'outside', lx, ly };
  if (lx < 0 || lx >= SIZE || ly < 0 || ly >= SIZE) return null;

  // 缺角：那一格不属于房间，是无物资的空地（不然房间区会混进基础版物资）
  if (info.cut && lx === info.cut.x && ly === info.cut.y) return { type: 'outside', lx, ly };
  const edge = lx === 0 || lx === SIZE - 1 || ly === 0 || ly === SIZE - 1;
  if (!edge) {
    if (info.pillar && lx === info.pillar.x && ly === info.pillar.y) return { type: 'wall', lx, ly };
    return { type: 'inside', lx, ly, treasure: lx === info.tr.x && ly === info.tr.y };
  }
  for (const d of info.doors) if (d.x === lx && d.y === ly) return { type: 'door', lx, ly };
  return { type: 'wall', lx, ly };
}

const GEAR_1 = [1, 2, 4, 8], GEAR_2 = [3, 5, 6, 9, 10, 12], GEAR_3 = [7, 11, 13, 14];
const BIT = { U:1, R:2, D:4, L:8 };
const OPP = { U:'D', D:'U', L:'R', R:'L' };

function gearBaseMask(x, y) {
  const c = 1 + Math.floor(h2(x, y, S.seed + 97) * 3);
  const arr = c === 1 ? GEAR_1 : c === 2 ? GEAR_2 : GEAR_3;
  return arr[Math.floor(h2(x, y, S.seed + 98) * arr.length)];
}

function rotMask(base, k) { return ((base << k) | (base >> (4 - k))) & 15; }

function gearMask(x, y, step) {
  const k = ((step % 4) + 4) % 4;

  // 教程里的转齿用固定齿隙：永远至少露一面绿边（让玩家看得出这是能开的门）。
  // 每道门可以带自己的初始开面（base），没写就是 D —— 和原来的 [4,8,1,2] 一致
  if (gameMode === 'tutorial' && tutStage >= 0) {
    const st = TUT_STAGES[tutStage];
    const g = (st.terrain || []).find(c => c.x === x && c.y === y && c.t === 'gear');
    if (g) return rotMask(g.base || 4, k);
  }
  return rotMask(gearBaseMask(x, y), k);
}

// v1.0：物资投放带 [10,40]，密度约每 8×8 区块 1~2 件；淬火件 18% 独立掷骰
function itemChance(depth) {
  if (depth < 10 || depth > 40) return 0;
  return 0.024;
}

function itemCandidate(x, y) {
  const d = depthOf(x, y);
  if (d < 10 || d > 40) return false;
  return h2(x, y, S.seed + 21) < itemChance(d);
}

function survivesAdjacency(x, y) {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      if (!itemCandidate(x + dx, y + dy)) continue;
      if (x + dx < x || (x + dx === x && y + dy < y)) return false;
    }
  }
  return true;
}

function rawItemType(x, y) {
  const t = h2(x, y, S.seed + 23);
  if (t < 0.40) {                       // 回复类占 40%（上弦器:备用发条 = 13:8）
    const r = h2(x, y, S.seed + 24);
    return r < 13 / 21 ? 'stamina' : 'cap';
  }
  const u = h2(x, y, S.seed + 25);      // 其余 60%：攻14 韧14 锐9 油9 爪8 毡5 反3（共62）
  if (u < 14 / 62) return 'atk';
  if (u < 28 / 62) return 'hp';
  if (u < 37 / 62) return 'crit';
  if (u < 46 / 62) return 'dodge';
  if (u < 54 / 62) return 'freeze';
  if (u < 59 / 62) return 'cloak';
  return 'bait';
}

// ═════════════ v1.0 §3 spawn：按 8×8 区块投放物资 ═════════════
// 每块 1~2 件；只在深度带 10~40 内落地；回复类（上弦器/备用发条）占 40%；
// 淬火件 18% 独立掷骰；相邻两格不并排（含跨区块）。
const ITEM_SPAWN = { size: 8, recoveryShare: 0.40, band: [10, 40], quenched: 0.18 };
let itemChunkCache = new Map();
function resetItemChunks() { itemChunkCache = new Map(); }

function rawChunkItems(cx, cy) {
  const SZ = ITEM_SPAWN.size, out = [];
  const cnt = h2(cx, cy, S.seed + 401) < 0.55 ? 1 : 2;
  for (let i = 0; i < cnt; i++) {
    const x = cx * SZ + Math.floor(h2(cx, cy, S.seed + 403 + i * 2) * SZ);
    const y = cy * SZ + Math.floor(h2(cx, cy, S.seed + 404 + i * 2) * SZ);
    const d = depthOf(x, y);
    if (d < ITEM_SPAWN.band[0] || d > ITEM_SPAWN.band[1]) continue;
    let kind;
    if (h2(x, y, S.seed + 411) < ITEM_SPAWN.recoveryShare) {
      kind = h2(x, y, S.seed + 412) < 0.6 ? 'stamina' : 'cap';   // 上弦器 60% / 备用发条 40%
    } else {
      const t = h2(x, y, S.seed + 413);
      kind = t < 0.28 ? 'atk' : t < 0.50 ? 'hp' : t < 0.68 ? 'crit' : t < 0.80 ? 'dodge'
           : t < 0.88 ? 'freeze' : t < 0.95 ? 'cloak' : 'bait';
    }
    out.push({ x, y, kind, rich: h2(x, y, S.seed + 415) < ITEM_SPAWN.quenched });
  }
  return out;
}

function chunkItems(cx, cy) {
  const k = cx + ':' + cy;
  if (itemChunkCache.has(k)) return itemChunkCache.get(k);
  const mine = rawChunkItems(cx, cy);
  // 与相邻区块的物资保持不相邻（8 邻域只留一个）
  const near = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    for (const it of rawChunkItems(cx + dx, cy + dy)) near.push(it);
  }
  const adj = (a, o) => Math.abs(o.x - a.x) <= 1 && Math.abs(o.y - a.y) <= 1 && !(o.x === a.x && o.y === a.y);
  const kept = [];
  for (const it of mine) {
    if (near.some(o => adj(it, o))) continue;
    if (kept.some(o => adj(it, o))) continue;
    kept.push(it);
  }
  itemChunkCache.set(k, kept);
  return kept;
}

function itemAt(x, y) {
  const SZ = ITEM_SPAWN.size;
  const list = chunkItems(Math.floor(x / SZ), Math.floor(y / SZ));
  for (const it of list) if (it.x === x && it.y === y) return { kind: it.kind, rich: it.rich };
  return null;
}

const ITEM_INFO = {
  atk:     { sym:'攻', color:'#ff7b54' },
  stamina: { sym:'体', color:'#63d28a' },
  cap:     { sym:'囊', color:'#a8e063' },
  hp:      { sym:'韧', color:'#ff8fa3' },
  crit:    { sym:'锐', color:'#ffd24a' },
  dodge:   { sym:'迅', color:'#7fd4ff' },
  freeze:  { sym:'定', color:'#9bb8ff' },
  cloak:   { sym:'隐', color:'#b28cff' },
  bait:    { sym:'饵', color:'#ffb84a' },
};

// 每件物资都有基础版和升级版：沙地的「宝藏」和房间战利品一律走升级版
// v1.0 物资：硬齿 缓冲簧 锋口 上弦器 备用发条 是数值件；润滑油 棘爪 消音毡 反向齿 是功能件（两档相同）
const ITEM_TIERS = {
  atk:     { base: { atk: 1 },                      rich: { atk: 2 } },
  hp:      { base: { hp: 6 },                       rich: { hp: 12 } },
  crit:    { base: { crit: 0.06 },                  rich: { crit: 0.12 } },
  dodge:   { base: { oilImmune: true },             rich: { oilImmune: true } },
  stamina: { base: { tension: 18 },                 rich: { tension: 30 } },
  cap:     { base: { maxUp: 15, tension: 15 },      rich: { maxUp: 30, tension: 30 } },
  freeze:  { base: { burrImmune: true, emptyToothImmune: true }, rich: { burrImmune: true, emptyToothImmune: true } },
  cloak:   { base: { aggroRange: 2 },               rich: { aggroRange: 2 } },
  bait:    { base: { windImmune: true },            rich: { windImmune: true } },
};

// ═════════════ 全屏风 ═════════════
// v1.0：摆轮风向是种子派生的 8 向序列，每 3 条指令换一个
function globalWindDir() {
  const st = (gameMode === 'tutorial' && tutStage >= 0) ? TUT_STAGES[tutStage] : null;
  if (st && st.windDir) return st.windDir;
  const seq = (S && S.windSeq) || ['U','D','L','R','U','D','L','R'];
  return seq[Math.floor(((S && S.cmdTotal) || 0) / 3) % 8];
}

// 距离下一次全屏风还有几条指令
function ticksToWind() {
  return 3 - ((S.cmdTotal || 0) % 3);
}

// 世界走一步：门转、怪动。风不在这里，风按指令表算。
async function worldTick() {
  S.stepInRound++;
  monstersStep(m => { fight(m); });
  if (typeof tutCheckEvent === 'function' && gameMode === 'tutorial') {
    for (const m of S.monsters) {
      if (m.kind !== 'chase') tutCheckEvent('patrolMove');
      else if (Math.max(Math.abs(m.pos.x - S.player.x), Math.abs(m.pos.y - S.player.y)) <= 4) tutCheckEvent('chaseSeen');
    }
  }
  await flushBattles();
  render();
  await sleep(CFG.animMs);
  tickFx();
}

