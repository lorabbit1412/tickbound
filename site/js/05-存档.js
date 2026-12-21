// 设置、局内存档、局外存档。

// ═════════ 设置：单独一份，不随存档槽位走 ═════════
const SET_KEY = 'juzhong.settings.v1';
const SET_DEFAULT = { ver: 1, reducedMotion: false };
let SETTINGS = loadSettings();

function loadSettings() {
  try {
    const raw = localStorage.getItem(SET_KEY);
    if (!raw) return { ...SET_DEFAULT };
    const d = JSON.parse(raw) || {};
  return { ver: 1, reducedMotion: !!d.reducedMotion };
  } catch (e) { return { ...SET_DEFAULT }; }
}

function saveSettings() {
  try { localStorage.setItem(SET_KEY, JSON.stringify(SETTINGS)); } catch (e) {}
}

function applySettings() {
  CFG.animMs = SETTINGS.reducedMotion ? 0 : 110;
  if (document.body && document.body.classList) document.body.classList.toggle('no-anim', SETTINGS.reducedMotion);
  const b = document.getElementById('anim');
  if (b) b.textContent = SETTINGS.reducedMotion ? '动效 关' : '动效 开';
}

// ═════════ 局内存档：只在「两轮之间」落盘 ═════════
// 规则：移动中、战斗中不存；切出/关后台时若正处于动态，保留上一次静态快照。
const RUN_KEY = 'juzhong.run.v1';
const RUN_BAK = 'juzhong.run.v1.bak';
const RUN_VER = 1;

function isStaticMoment() {
  return !!S && !S.busy && !S.over && !pendingBattles.length && gameMode !== 'menu';
}

function serializeRun() {
  return {
    saveVersion: RUN_VER,
    savedAt: Date.now(),
    mode: gameMode,
    tutStage: gameMode === 'tutorial' ? tutStage : -1,
    world: {
      seed: S.seed, round: S.round, depth: S.depth,
      collapsed: Array.from(S.collapsed),
      taken: Array.from(S.taken),
      spawned: Array.from(S.spawned),
      boxAnchor: { ...S.boxAnchor }, boxOff: { ...S.boxOff }, lastNet: { ...S.lastNet },
      monsters: S.monsters.map(m => ({
        id: m.id, kind: m.kind, pos: { ...m.pos }, base: m.base,
        chaseLeft: m.chaseLeft || 0, idx: m.idx || 0,
        path: (m.path || []).map(q => ({ ...q })),
      })),
    },
    player: {
      x: S.player.x, y: S.player.y,
      stamina: S.stamina, staminaMax: S.staminaMax,
      hp: S.hp, atk: S.atk, crit: S.crit, dodge: S.dodge, rope: S.rope,
      tools: { ...S.tools }, fx: { ...S.fx },
    },
    progress: { picks: { ...S.picks }, fights: S.fights, calibrated: S.calibrated },
  };
}

function saveRun() {
  if (!isStaticMoment()) return false;
  try {
    const prev = localStorage.getItem(RUN_KEY);
    if (prev) localStorage.setItem(RUN_BAK, prev);
    localStorage.setItem(RUN_KEY, JSON.stringify(serializeRun()));
    return true;
  } catch (e) { return false; }
}

function readRun(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || d.saveVersion !== RUN_VER) return null;
    if (!d.world || typeof d.world.seed !== 'number') return null;
    if (!d.player || typeof d.player.x !== 'number') return null;
    return d;
  } catch (e) { return null; }
}

function loadRun() { return readRun(RUN_KEY) || readRun(RUN_BAK); }
function clearRun() {
  try { localStorage.removeItem(RUN_KEY); localStorage.removeItem(RUN_BAK); } catch (e) {}
}

function resumeRun() {
  const d = loadRun();
  if (!d) return false;
  closeAllSheets();
  gameMode = d.mode === 'tutorial' ? 'tutorial' : 'normal';
  CFG.moonEvery = MOON_NORMAL;
  tutStage = -1;
  logEl.innerHTML = '';
  document.getElementById('tuthint').classList.remove('show');
  document.getElementById('tutbar').classList.remove('show');
  if (gameMode === 'tutorial' && d.tutStage >= 0) {
    beginStage(d.tutStage);
    return true;
  }
  newRun(d.world.seed);
  S.round = d.world.round;
  S.depth = d.world.depth;
  S.collapsed = new Map(d.world.collapsed || []);
  S.taken = new Set(d.world.taken || []);
  S.spawned = new Set(d.world.spawned || []);
  S.boxAnchor = { ...(d.world.boxAnchor || { x: 0, y: 0 }) };
  S.boxOff = { ...(d.world.boxOff || { x: 0, y: 0 }) };
  S.lastNet = { ...(d.world.lastNet || { x: 0, y: 0 }) };
  S.monsters = (d.world.monsters || []).map(m => ({ ...m, pos: { ...m.pos }, path: (m.path || []).map(q => ({ ...q })) }));
  S.player.x = d.player.x; S.player.y = d.player.y;
  S.stamina = d.player.stamina; S.staminaMax = d.player.staminaMax;
  S.hp = d.player.hp; S.atk = d.player.atk; S.crit = d.player.crit; S.dodge = d.player.dodge;
  S.rope = d.player.rope;
  S.tools = { ...(d.player.tools || { freeze: 0, cloak: 0, bait: 0 }) };
  S.fx = { ...(d.player.fx || { freeze: 0, cloak: 0, bait: 0 }) };
  S.picks = { ...(d.progress.picks || { normal: 0, rich: 0 }) };
  S.fights = d.progress.fights || 0;
  S.calibrated = !!d.progress.calibrated;
  S.phase = 'plan';
  S.queue = [];
  S.stepInRound = 0;
  S.cmdInRound = 0;
  S.busy = false;
  updateBox();
  render();
  setBusy(false);
  checkExtract();
  log('接着上一趟：第 ' + S.round + ' 轮，深度 ' + S.depth + '。');
  return true;
}

// ═════════ 局外：零件、起手、排行榜 ═════════
const META_KEY = 'juzhong.meta.v3';
const META_BAK = 'juzhong.meta.v3.bak';
const META_OLD = 'juzhong.meta.v2';
const META_OLD2 = 'juzhong.meta.v1';
const META_VER = 3;

// 工坊货架：单价 = base × 1.6^n，可买次数有上限
const PERKS = {
  tension: { base: 30, max: 3, label: '张力上限 +5' },
  rope:    { base: 50, max: 2, label: '刻位上限 +1' },
  atk:     { base: 40, max: 3, label: '起手攻击 +1' },
  item:    { base: 50, max: 1, label: '开局带一件淬火件' },
};
const PERK_COST = { sta: 30, atk: 40, item: 50 };   // 旧接口保留，新逻辑用 PERKS

const META_DEFAULT = {
  ver: META_VER, savedAt: 0, parts: 0, best: [], runsPlayed: 0,
  perks: { tension: 0, rope: 0, atk: 0, item: 0 },
};
let META_STATUS = 'fresh';   // fresh | ok | recovered | reset
let META = loadMeta();

// 把任意版本的原始数据归一成当前结构；字段缺就补默认
function normalizeMeta(m) {
  if (!m || typeof m !== 'object') throw new Error('不是对象');
  const from = Number(m.ver);
  if (Number.isFinite(from) && from > META_VER) throw new Error('来自更高版本');
  return {
    ver: META_VER,
    savedAt: Math.max(0, Number(m.savedAt) || 0),
    parts: Math.max(0, Math.floor(Number(m.parts) || 0)),
    best: (Array.isArray(m.best) ? m.best : [])
      .filter(r => r && typeof r === 'object')
      .map(r => ({
        parts: Math.max(0, Math.floor(Number(r.parts) || 0)),
        depth: Math.max(0, Math.floor(Number(r.depth) || 0)),
        maxDepth: Math.max(0, Math.floor(Number(r.maxDepth != null ? r.maxDepth : r.depth) || 0)),
        cal: !!r.cal, t: Number(r.t) || 0,
        seed: String(r.seed || ''), rounds: Math.max(0, Math.floor(Number(r.rounds) || 0)),
        items: Math.max(0, Math.floor(Number(r.items) || 0)), quenched: Math.max(0, Math.floor(Number(r.quenched) || 0)),
        ending: r.ending || (r.cal ? 'calibrated' : 'retreat'), stepUsed: !!r.stepUsed,
      }))
      .sort((a, b) => b.parts - a.parts).slice(0, 10),
    runsPlayed: Math.max(0, Math.floor(Number(m.runsPlayed) || 0)),
    perks: (() => {
      const pm = m.perks || {};
      const cl = (v, hi) => Math.max(0, Math.min(hi, Math.floor(Number(v) || 0)));
      // 旧版 perks {sta,atk,item} 迁移：买过的 sta 折成 tension 1 次
      return {
        tension: cl(pm.tension != null ? pm.tension : (pm.sta ? 1 : 0), PERKS.tension.max),
        rope: cl(pm.rope, PERKS.rope.max),
        atk: cl(pm.atk, PERKS.atk.max),
        item: cl(pm.item, PERKS.item.max),
      };
    })(),
  };
}

// 三级降级：主档 → 备份档 → 旧版档 → 提示并重新开始（绝不静默清空）
function loadMeta() {
  const tryKey = (k) => {
    const raw = localStorage.getItem(k);
    if (!raw) return null;
    return normalizeMeta(JSON.parse(raw));
  };
  try {
    const m = tryKey(META_KEY);
    if (m) { META_STATUS = 'ok'; return m; }
  } catch (e) {}
  try {
    const m = tryKey(META_BAK);
    if (m) { META_STATUS = 'recovered'; return m; }
  } catch (e) {}
  try {
    const m = tryKey(META_OLD);      // v2 → v3 迁移
    if (m) { META_STATUS = 'recovered'; return m; }
  } catch (e) {}
  try {
    const m = tryKey(META_OLD2);
    if (m) { META_STATUS = 'recovered'; return m; }
  } catch (e) {}
  META_STATUS = localStorage.getItem(META_KEY) ? 'reset' : 'fresh';
  return JSON.parse(JSON.stringify(META_DEFAULT));
}

function saveMeta() {
  try {
    const prev = localStorage.getItem(META_KEY);
    if (prev) localStorage.setItem(META_BAK, prev);   // 写前先留备份
    META.savedAt = Date.now();
    localStorage.setItem(META_KEY, JSON.stringify(META));
  } catch (e) {}
}

function perkCost(k) {
  const p = PERKS[k]; if (!p) return 0;
  return Math.round(p.base * Math.pow(1.6, META.perks[k] || 0));
}

function lastPlayText() {
  const t = META.savedAt || 0;
  if (!t) return '';
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return '上次游玩：刚刚';
  if (min < 60) return '上次游玩：' + min + ' 分钟前';
  const hr = Math.floor(min / 60);
  if (hr < 24) return '上次游玩：' + hr + ' 小时前';
  return '上次游玩：' + Math.floor(hr / 24) + ' 天前';
}

function renderMenu() {
  document.getElementById('m-parts').textContent = META.parts;
  const note = document.getElementById('m-perk-note');
  if (note) {
    if (META_STATUS === 'recovered') note.textContent = '上次的进度从备份恢复了。';
    else if (META_STATUS === 'reset') note.textContent = '存档读不出来，已按新玩家开始；损坏的那份没删。';
    else note.textContent = '点一下买，下一趟开局生效';
  }
  document.querySelectorAll('#m-perks button').forEach(b => {
    const k = b.dataset.perk; const p = PERKS[k]; if (!p) return;
    const n = META.perks[k] || 0;
    const maxed = n >= p.max;
    const cost = maxed ? 0 : perkCost(k);
    b.classList.toggle('owned', n > 0);
    b.disabled = maxed || META.parts < cost;
    b.textContent = p.label + '（' + n + '/' + p.max + '）' + (maxed ? ' · 已满' : ' · ' + cost + ' 零件');
  });
  const cont = document.getElementById('m-continue');
  if (cont) {
    const d = loadRun();
    if (d && d.mode !== 'tutorial') {
      cont.style.display = '';
      cont.textContent = '继续上一趟（第 ' + d.world.round + ' 轮 · 深度 ' + d.world.depth + '）';
    } else if (d) {
      cont.style.display = '';
      cont.textContent = '继续教程（第 ' + (d.tutStage + 1) + ' 幕）';
    } else {
      cont.style.display = 'none';
    }
  }
  const cont2 = document.getElementById('m-last');
  if (cont2) cont2.textContent = lastPlayText();
  const best = document.getElementById('m-best');
  if (!META.best.length) { best.textContent = ''; return; }
  best.innerHTML = '排行榜<br>' + META.best.slice(0, 5).map((r, i) => {
    const end = r.ending === 'calibrated' ? '校准' : r.ending === 'broken' ? '断弦' : '收线';
    return `${i + 1}. ${r.parts} 零件　最深 ${r.maxDepth}　${end}　种子 ${r.seed}`;
  }).join('<br>');
}

// 结算：落盘 + 记榜，返回本趟零件
function bankRun(total, calibrated) {
  const got = Math.max(0, Math.round(total));
  META.parts += got;
  const ending = S.broken ? 'broken' : (calibrated ? 'calibrated' : 'retreat');
  META.best.push({
    parts: got, depth: S.maxDepth || S.depth, cal: !!calibrated, t: Date.now(),
    seed: S.seed, maxDepth: S.maxDepth || 0, rounds: S.round,
    items: S.picks.normal, quenched: S.picks.rich,
    ending, stepUsed: !!S.stepUsed,
  });
  META.best.sort((a, b) => b.parts - a.parts);
  META.best = META.best.slice(0, 10);
  saveMeta();
  return got;
}

