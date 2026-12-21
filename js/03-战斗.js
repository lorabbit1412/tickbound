// 怪物、战斗模拟、战斗播放。

// ═════════════ 怪物 ═════════════
function monsterAt(p) { return S.monsters.find(m => m.pos.x === p.x && m.pos.y === p.y); }

// v1.0：基础面板看种类，另按怪物所在格子的深度缩放（每 10 点：hp+3 atk+1）
function monsterStats(m) {
  // 教程里可以给固定面板：不看深度，打起来一定赢，但也不是一下秒
  if (m && m.fixed) return { hp: m.fixed.hp, atk: m.fixed.atk, crit: m.fixed.crit || 0, dodge: m.fixed.dodge || 0 };
  const b = CFG.monsters[m.kind] || CFG.monsters.chase;
  const scale = Math.floor(depthOf(m.pos.x, m.pos.y) / 10);
  return { hp: b.hp + CFG.scalePer10.hp * scale, atk: b.atk + CFG.scalePer10.atk * scale, crit: b.crit, dodge: b.dodge };
}

function loseCostAt(depth) { return depth >= CFG.deepThreshold ? CFG.loseCostDeep : CFG.loseCostShallow; }

function ensureMonsters() {
  // 教程里只用关卡自带的怪，不自动刷
  if (gameMode === 'tutorial') return;
  const o = boxOrigin(), n = CFG.boxSize;
  const c0x = Math.floor(o.x / 8), c1x = Math.floor((o.x + n - 1) / 8);
  const c0y = Math.floor(o.y / 8), c1y = Math.floor((o.y + n - 1) / 8);
  for (let cx = c0x; cx <= c1x; cx++) {
    for (let cy = c0y; cy <= c1y; cy++) {
      const ck = cx + ':' + cy;
      if (S.spawned.has(ck)) continue;
      S.spawned.add(ck);
      if (h2(cx, cy, S.seed + 99) > CFG.monsterDensity) continue;
      const gx = cx * 8 + Math.floor(h2(cx, cy, S.seed + 101) * 8);
      const gy = cy * 8 + Math.floor(h2(cx, cy, S.seed + 103) * 8);
      const d = Math.max(Math.abs(gx), Math.abs(gy));
      if (d < 5) continue;
      if (cellAt(gx, gy).obstacle) continue;
      if (gx === S.player.x && gy === S.player.y) continue;
      const isChase = h2(cx, cy, S.seed + 107) < (d > 18 ? 0.55 : 0.22);
      const path = [{ x: gx, y: gy }];
      if (!isChase) {
        const w = h2(cx, cy, S.seed + 109) < 0.5 ? 2 : 3;
        for (let i = 1; i <= w; i++) path.push({ x: gx + i, y: gy });
        for (let i = 1; i <= 2; i++) path.push({ x: gx + w, y: gy + i });
        for (let i = w - 1; i >= 0; i--) path.push({ x: gx + i, y: gy + 2 });
        for (let i = 1; i >= 0; i--) path.push({ x: gx, y: gy + i });
      }
      S.monsters.push({
        id: ck, kind: isChase ? 'chase' : 'patrol', pos: { x: gx, y: gy },
        path, idx: 0, base: 1.2 + d * 0.12, chaseLeft: 0,
      });
    }
  }
}

function monstersStep(attackFn) {
  if (S.fx.freeze > 0) return;
  for (const m of S.monsters) {
    // 视野外的怪物完全静止，也不会打你
    if (!inBox(m.pos)) continue;
    if (m.kind === 'patrol' && m.path.length > 1) {
      const dir = S.fx.bait > 0 ? -1 : 1;
      m.idx = (m.idx + dir + m.path.length) % m.path.length;
      const t = m.path[m.idx];
      if (t.x === S.player.x && t.y === S.player.y) { m.idx = (m.idx - dir + m.path.length) % m.path.length; attackFn(m); continue; }
      m.pos = { x: t.x, y: t.y };
    } else if (m.kind === 'chase') {
      if (S.fx.cloak > 0) continue;
      const dx = S.player.x - m.pos.x, dy = S.player.y - m.pos.y;
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      if (S.fx.bait > 0) {
        const step = { x: m.pos.x, y: m.pos.y };
        const sx = -Math.sign(dx), sy = -Math.sign(dy);
        if (Math.abs(dx) >= Math.abs(dy)) step.x += sx; else step.y += sy;
        if (step.x === S.player.x && step.y === S.player.y) { attackFn(m); continue; }
        m.pos = step;
        continue;
      }
      if (m.chaseLeft <= 0) {
        if (dist <= CFG.chaseRadius) m.chaseLeft = CFG.chaseGiveUp;
        else continue;
      }
      m.chaseLeft--;
      const step = { x: m.pos.x, y: m.pos.y };
      if (Math.abs(dx) >= Math.abs(dy)) step.x += Math.sign(dx); else step.y += Math.sign(dy);
      if (step.x === S.player.x && step.y === S.player.y) { attackFn(m); continue; }
      m.pos = step;
    }
  }
}

// ═════════════ 战斗 ═════════════
// 战斗随机：只由「本局种子 + salt」决定，保证同种子同指令 → 同结果
function makeRng(salt) {
  let s = (((S.seed >>> 0) ^ Math.imul(((salt | 0) + 0x9e3779b9) | 0, 2654435761)) >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 怪物这一战的盐：位置 + 轮次，同一只怪在同一轮结果固定
function battleSalt(m) {
  return ((m && m.pos ? m.pos.x * 131 + m.pos.y * 17 : 0) + S.round * 7) | 0;
}

function battleSim(ps, ms, rng) {
  let php = ps.hp, mhp = ms.hp;
  const ex = [];
  // v1.0：无浮动、无防御，暴击 ×2，最小伤害 1；回合上限 60，超时判负
  for (let t = 0; t < CFG.maxExchanges && php > 0 && mhp > 0; t++) {
    let crit = rng() < ps.crit, dodge = rng() < ms.dodge;
    let dmg = dodge ? 0 : Math.max(1, Math.round(ps.atk * (crit ? 2 : 1)));
    mhp = Math.max(0, mhp - dmg);
    ex.push({ who: 'p', crit, dodge, dmg, php, mhp });
    if (mhp <= 0) break;
    crit = rng() < ms.crit; dodge = rng() < ps.dodge;
    dmg = dodge ? 0 : Math.max(1, Math.round(ms.atk * (crit ? 2 : 1)));
    php = Math.max(0, php - dmg);
    ex.push({ who: 'm', crit, dodge, dmg, php, mhp });
  }
  return { win: mhp <= 0 && php > 0, ex, php, mhp };
}

const winCache = new Map();

// 分数 = 基础分 × 倍率
//   基础分 = 深度×10 + 普通件×20 + 淬火件×40 + 胜场×60
//   倍率只在「校准」时生效：1 + min(2, (深度-60)×0.05)，深度 60 为 1.0、80 为 2.0、100 封顶 3.0
// v1.0 计分：最深×2 + 普通×3 + 淬火×8 − 轮数 + 校准 120；断弦 ×0.4
function scoreOf() {
  const depthPts = (S.maxDepth || 0) * 2;
  const itemPts = S.picks.normal * 3 + S.picks.rich * 8;
  const roundPts = S.round * 1;
  const calibPts = S.calibrated ? 120 : 0;
  const base = depthPts + itemPts - roundPts + calibPts;
  const broken = !!S.broken;
  const mult = broken ? 0.4 : 1;
  return { depthPts, itemPts, roundPts, calibPts, base, mult, total: Math.floor(Math.max(0, base) * mult) };
}

function scoreLine() {
  const sc = scoreOf();
  const m = sc.mult !== 1 ? ` × <b>${sc.mult}</b>` : '';
  return `最深 ${sc.depthPts}　物资 ${sc.itemPts}　轮数 −${sc.roundPts}` + (sc.calibPts ? `　校准 +${sc.calibPts}` : '') +
    `<br>合计 <b>${sc.base}</b>${m}<br>获得 <b>${sc.total}</b> 个零件`;
}

function playerStats() { return { hp: S.hp, atk: S.atk, crit: S.crit, dodge: S.dodge }; }

function winRateOf(m) {
  const ms = monsterStats(m);
  const ck = [m.id, S.round, S.hp, S.atk, S.crit, S.dodge].join('|');
  if (winCache.has(ck)) return winCache.get(ck);
  let wins = 0;
  let hs = 2166136261;
  for (let i = 0; i < ck.length; i++) hs = Math.imul(hs ^ ck.charCodeAt(i), 16777619);
  for (let i = 0; i < CFG.simSamples; i++) {
    if (battleSim(playerStats(), ms, makeRng((hs + i * 2654435761) | 0)).win) wins++;
  }
  const r = wins / CFG.simSamples;
  winCache.set(ck, r);
  return r;
}

function fight(m) {
  const ps = playerStats(), ms = monsterStats(m);
  const res = battleSim(ps, ms, makeRng(battleSalt(m)));
  const cost = res.win ? 0 : loseCostAt(depthOf(m.pos.x, m.pos.y));
  if (res.win) {
    S.monsters = S.monsters.filter(x => x !== m);
  } else {
    S.stamina -= cost;
  }
  pendingBattles.push({
    label: m.kind === 'chase' ? '巡游机' : '大摆锤',
    ps, ms, ex: res.ex, win: res.win,
    cost,
    drop: res.win ? dropFor(m) : null,
  });
  return res.win;
}

// 掉落：按「怪物位置 + 本局种子」取值，同一只怪只会掉同一样东西
function dropFor(m) {
  const r = h2(m && m.pos ? m.pos.x : 0, m && m.pos ? m.pos.y : 0, S.seed + 313);
  for (const [edge, kind] of CFG.dropTable) if (r < edge) return kind;
  return CFG.dropTable[CFG.dropTable.length - 1][1];
}

function moonIn() { return Math.ceil(S.round / CFG.moonEvery) * CFG.moonEvery - S.round; }

function moonBattle() {
  tutSay('moon');
  // v1.0：按历史最深缩放的巡游机，血量额外 ×1.2
  const d = S.maxDepth || 0;
  const scale = Math.floor(d / 10);
  const b = CFG.monsters.chase;
  const ms = {
    hp: Math.round((b.hp + CFG.scalePer10.hp * scale) * 1.2),
    atk: b.atk + CFG.scalePer10.atk * scale,
    crit: b.crit, dodge: b.dodge,
  };
  const res = battleSim(playerStats(), ms, makeRng(S.round * 7919));
  const cost = res.win ? 0 : loseCostAt(d);
  if (!res.win) S.stamina -= cost;
  pendingBattles.push({
    label: '报时', ps: playerStats(), ms, ex: res.ex, win: res.win,
    cost,
    drop: res.win ? dropFor({ pos: { x: 0, y: 0 } }) : null,
  });
}

// v1.0：守卫基础面板 + 按所在表冠的格子深度缩放
function extractGuardStats() {
  const scale = Math.floor((S.depth || 0) / 10);
  const b = CFG.monsters.guard;
  return { hp: b.hp + CFG.scalePer10.hp * scale, atk: b.atk + CFG.scalePer10.atk * scale, crit: b.crit, dodge: b.dodge };
}

// ═════════════ 战斗播放 ═════════════
const sleep = ms => new Promise(r => setTimeout(r, ms));

function setBattleSpeed(v) { battleSpeed = v; }

function setSpeedLabel() {
  document.getElementById('s-speed').textContent = battleSpeed === 0 ? '跳过' : battleSpeed === 2 ? '2 倍' : '原速';
  document.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('on', Number(b.dataset.sp) === battleSpeed));
}

async function playBattle(b) {
  if (b.win) S.fights++;
  tutSay(b.win ? 'battle:win' : 'battle:lose');
  if (battleSpeed === 0) {
    if (b.win) log(`击败「${b.label}」。`, 'good');
    else log(`败了。张力 -${b.cost}。`, 'bad');
    if (b.drop) pickItem(b.drop, false, true);
    return;
  }
  const el = document.getElementById('battle');
  document.getElementById('b-fname').textContent = b.label;
  const map = document.getElementById('bmap');
  map.innerHTML = '';
  document.getElementById('bresult').classList.remove('show');
  document.getElementById('b-php').style.width = '100%';
  document.getElementById('b-mhp').style.width = '100%';
  document.getElementById('b-phpn').textContent = `${b.ps.hp} / ${b.ps.hp}`;
  document.getElementById('b-mhpn').textContent = `${b.ms.hp} / ${b.ms.hp}`;
  el.classList.add('show');
  for (const e of b.ex) {
    if (battleSpeed === 0) break;
    const mine = e.who === 'p';
    const line = document.createElement('div');
    if (e.dodge) { line.className = 'miss'; line.textContent = `${mine ? b.label : '你'} 闪开了`; }
    else if (e.crit) { line.className = 'crit'; line.textContent = `暴击！${mine ? '你' : b.label} 打出 ${e.dmg} 点`; }
    else { line.className = 'hit'; line.textContent = `${mine ? '你' : b.label} 攻击，造成 ${e.dmg} 点`; }
    map.appendChild(line);
    map.scrollTop = map.scrollHeight;
    document.getElementById('b-php').style.width = (e.php / b.ps.hp * 100) + '%';
    document.getElementById('b-mhp').style.width = (e.mhp / b.ms.hp * 100) + '%';
    document.getElementById('b-phpn').textContent = `${e.php} / ${b.ps.hp}`;
    document.getElementById('b-mhpn').textContent = `${e.mhp} / ${b.ms.hp}`;
    await sleep(360 / (battleSpeed || 1));
  }
  const last = b.ex[b.ex.length - 1];
  if (last) {
    document.getElementById('b-php').style.width = (last.php / b.ps.hp * 100) + '%';
    document.getElementById('b-mhp').style.width = (last.mhp / b.ms.hp * 100) + '%';
    document.getElementById('b-phpn').textContent = `${last.php} / ${b.ps.hp}`;
    document.getElementById('b-mhpn').textContent = `${last.mhp} / ${b.ms.hp}`;
  }
  const rt = document.getElementById('b-rt');
  rt.textContent = b.win ? '胜利' : '失败';
  rt.className = 'rt ' + (b.win ? 'win' : 'lose');
  let txt = b.cost ? `张力 -${b.cost}` : '';
  if (b.drop) txt += `<br>掉落「${ITEM_INFO[b.drop].sym}」`;
  document.getElementById('b-rs').innerHTML = txt;
  document.getElementById('bresult').classList.add('show');
  if (b.drop) pickItem(b.drop, false, true);
  await waitClick();
  el.classList.remove('show');
}

function waitClick() {
  return new Promise(resolve => {
    const el = document.getElementById('battle');
    const done = (e) => {
      if (e && e.target && e.target.closest && e.target.closest('[data-sp]')) return;
      el.removeEventListener('click', done);
      resolve();
    };
    setTimeout(() => el.addEventListener('click', done), 60);
  });
}

async function flushBattles() {
  while (pendingBattles.length) {
    const b = pendingBattles.shift();
    await playBattle(b);
  }
}

