// 渲染、输入、主菜单、启动。

// ═════════════ 渲染 ═════════════
const camEl = document.getElementById('cam');
const gridEl = document.getElementById('grid');
const grid2El = document.getElementById('grid2');
const skelEl = document.getElementById('skel');
const cells = [];
const cells2 = [];

function initLayer(el, arr, cls) {
  el.style.setProperty('--n', CFG.boxSize);
  for (let i = 0; i < CFG.boxSize * CFG.boxSize; i++) {
    const d = document.createElement('div');
    d.className = cls;
    el.appendChild(d);
    if (arr) arr.push(d);
  }
}
initLayer(gridEl, cells, 'cell');
initLayer(grid2El, cells2, 'cell');
if (skelEl) initLayer(skelEl, null, 'skel-cell');

// 棋盘尺寸按幕变化时重建格子（毕业局 13×13，其余 9×9）
function ensureBoardSize(n) {
  if (cells.length === n * n) return;
  for (const [el, arr, cls] of [[gridEl, cells, 'cell'], [grid2El, cells2, 'cell'], [skelEl, null, 'skel-cell']]) {
    if (!el) continue;
    el.innerHTML = '';
    el.style.setProperty('--n', n);
    if (arr) arr.length = 0;
    for (let i = 0; i < n * n; i++) {
      const d = document.createElement('div');
      d.className = cls;
      el.appendChild(d);
      if (arr) arr.push(d);
    }
  }
}

let FP = null;          // 足迹回放：Map<key,{n,bad}>，非空时 paint 会把编号画到格子上
let fpTimer = null;

function render() {
  paint(cells, boxOrigin());
  updateHud();
}


function paint(arr, o) {
  const n = CFG.boxSize;
  const pathNum = new Map(), awareSet = new Set(), chaseNext = new Set();
  if (telegraph) {
    for (const m of S.monsters) {
      if (!inBox(m.pos)) continue;
      if (m.kind === 'patrol') {
        const len = m.path.length;
        for (let k = 0; k <= 9 && k < len; k++) {
          const p = m.path[(m.idx + k) % len];
          if (p.x < o.x || p.x >= o.x + n || p.y < o.y || p.y >= o.y + n) continue;
          const kk = key(p);
          if (!pathNum.has(kk) || pathNum.get(kk) > k) pathNum.set(kk, k);
        }
      } else {
        for (let dx = -CFG.chaseRadius; dx <= CFG.chaseRadius; dx++) {
          for (let dy = -CFG.chaseRadius; dy <= CFG.chaseRadius; dy++) {
            const p = { x: m.pos.x + dx, y: m.pos.y + dy };
            if (p.x >= o.x && p.x < o.x + n && p.y >= o.y && p.y < o.y + n) awareSet.add(key(p));
          }
        }
        const nx2 = chaseNextCell(m);
        if (nx2) chaseNext.add(key(nx2));
      }
    }
  }
  const guarded = S.depth >= CFG.guardDepth;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = o.x + i, y = o.y + j;
      const el = arr[j * n + i];
      const p = { x, y };
      const cell = cellAt(x, y);
      const isCollapsed = S.collapsed.has(key(p));
      const isPlayer = S.player.x === x && S.player.y === y;
      let cls = 'cell ' + cell.terrain;
      if (isCollapsed && !isPlayer) cls += ' collapsed';
      if (cell.extract && !isCollapsed) cls += guarded ? ' guarded' : ' extract';
      if (awareSet.has(key(p)) && !isCollapsed && !isPlayer) cls += ' aware';
      // 重绘会覆盖 className，正在高亮的那格要保留标记
      el.className = cls + (talkHlEl && el === talkHlEl ? ' talk-hl' : '');
      el.textContent = '';
      el.style.color = '';
      el.style.boxShadow = '';
      if (cell.terrain === 'gear') {
        const mask = gearMask(x, y, S.stepInRound);
        const o2 = v => (mask & v) !== 0;
        el.style.boxShadow = [
          o2(1) ? 'inset 0 4px 0 0 #63d28a' : 'inset 0 8px 0 0 #06080b',
          o2(2) ? 'inset -4px 0 0 0 #63d28a' : 'inset -8px 0 0 0 #06080b',
          o2(4) ? 'inset 0 -4px 0 0 #63d28a' : 'inset 0 -8px 0 0 #06080b',
          o2(8) ? 'inset 4px 0 0 0 #63d28a' : 'inset 8px 0 0 0 #06080b',
        ].join(',');
      }
      if (isPlayer) {
        el.classList.add('p');
        // 站在终点 / 表冠上时，别把图标盖掉：显示图标本身，用玩家色标出"你在这"
        if (cell.extract || cell.goal) { el.textContent = cell.extract ? '⊛' : '◎'; continue; }
        el.textContent = '●';
        continue;
      }
      if (cell.goal) { el.textContent = '◎'; el.style.color = '#63d28a'; el.classList.add('goal'); continue; }
      const m = monsterAt(p);
      if (m) {
        el.textContent = m.kind === 'chase' ? '追' : '巡';
        el.classList.add(m.kind === 'chase' ? 'mc' : 'm');
        if (S.fx.freeze > 0) el.classList.add('frozen');
        const wr = document.createElement('i');
        wr.textContent = Math.round(winRateOf(m) * 100);
        el.appendChild(wr);
        continue;
      }
      if (cell.extract && !isCollapsed) {
        el.textContent = guarded ? '守' : '★';
        el.classList.add(guarded ? 'g' : 'e');
        continue;
      }
      if (cell.item && !S.taken.has(key(p)) && !isCollapsed) {
        el.textContent = ITEM_INFO[cell.item.kind].sym;
        el.style.color = ITEM_INFO[cell.item.kind].color;
        if (cell.item.rich) el.classList.add('rich');
        continue;
      }
      if (cell.terrain === 'tide') {
        el.textContent = cell.tideSealed ? '封' : '汐';
        el.style.color = cell.tideSealed ? '#4a5666' : '#8fd8ff';
        if (cell.tideSealed) el.classList.add('sealed');
        continue;
      }
      if (cell.terrain === 'echo') { el.textContent = '回'; el.style.color = '#c9a6ff'; continue; }
      if (cell.terrain === 'sticky') { el.textContent = '粘'; el.style.color = '#e8c47a'; continue; }
      if (cell.terrain === 'empty') {
        const cd = S.collapsed.get(key(p));
        el.textContent = cd ? ('空' + cd) : '空';
        el.style.color = cd ? '#ff8b6b' : '#8b97a8';
        continue;
      }
      if (chaseNext.has(key(p))) { el.textContent = '!'; el.style.color = '#ff8a3d'; continue; }
      if (pathNum.has(key(p))) {
        const pn = pathNum.get(key(p));
        if (pn > 0) { el.textContent = String(pn); el.style.color = '#e09090'; continue; }
      }
      if (cell.terrain === 'wind' && cell.windDir) {
        el.textContent = ARROW[cell.windDir];
        el.style.color = '#9fe0c4';
      }
    }
  }
}

// ── 视野搬家动画 ──
// 换视野分两段：
// ① 镜头平移：旧视野整体滑走，新视野此刻还没"显影"，空出来的地方露出静态骨架，不闪白。
// ② 交接：重合区保持不动，旧视野以玩家格为圆心由外向内挖掉，
//    新视野同样以玩家格为圆心由内向外长出来，两块同时进行、互相咬合。
function animateView(oldO, newO) {
  return new Promise(resolve => {
    const canAnimate = CFG.animMs > 0 && typeof requestAnimationFrame === 'function' && camEl;
    if (!canAnimate) { render(); resolve(); return; }
    const n = CFG.boxSize;
    const cell = (gridEl.clientWidth || 320) / n;
    const dX = (newO.x - oldO.x) * cell;      // 镜头位移（世界坐标差）
    const dY = (newO.y - oldO.y) * cell;

    // 裁切圆心：玩家分别在「新视野」和「旧视野」里的像素位置
    const cx = (S.player.x - newO.x + 0.5) * cell;
    const cy = (S.player.y - newO.y + 0.5) * cell;
    const oxOld = (S.player.x - oldO.x + 0.5) * cell;
    const oyOld = (S.player.y - oldO.y + 0.5) * cell;
    const FULL = '160%';
    paint(cells2, newO);
    grid2El.style.transition = 'none';
    grid2El.style.transform = `translate(${dX}px, ${dY}px)`;   // 起手与旧视野世界对齐
    grid2El.style.clipPath = `circle(0% at ${cx}px ${cy}px)`;
    gridEl.style.transition = 'none';
    gridEl.style.transform = 'translate(0px, 0px)';
    gridEl.style.clipPath = 'none';
    const finish = () => {
      paint(cells, newO);
      gridEl.style.transition = 'none';
      gridEl.style.transform = 'translate(0px, 0px)';
      gridEl.style.clipPath = 'none';
      grid2El.style.transition = 'none';
      grid2El.style.transform = 'translate(0px, 0px)';
      grid2El.style.clipPath = `circle(0% at ${cx}px ${cy}px)`;
      render();
      resolve();
    };
    const PAN = 140, BLOOM = 260, ERODE_DELAY = 70;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // ① 平移：两层同步滑到终点，世界始终连贯
      gridEl.style.transition = `transform ${PAN}ms cubic-bezier(.33,.7,.4,1)`;
      gridEl.style.transform = `translate(${-dX}px, ${-dY}px)`;
      grid2El.style.transition = `transform ${PAN}ms cubic-bezier(.33,.7,.4,1)`;
      grid2El.style.transform = 'translate(0px, 0px)';
      setTimeout(() => {
        // ② 交接：新视野由内向外长出来…
        grid2El.style.transition = `clip-path ${BLOOM}ms cubic-bezier(.2,.7,.4,1)`;
        grid2El.style.clipPath = `circle(${FULL} at ${cx}px ${cy}px)`;

        // …旧视野稍晚一点由外向内挖掉，保证任何一帧都有画面接着
        setTimeout(() => {
          gridEl.style.transition = `clip-path ${BLOOM - ERODE_DELAY}ms cubic-bezier(.55,.1,.7,.4)`;
          gridEl.style.clipPath = `circle(0% at ${oxOld}px ${oyOld}px)`;
        }, ERODE_DELAY);
        setTimeout(finish, BLOOM + 40);
      }, PAN);
    }));
  });
}

function chaseNextCell(m) {
  if (S.fx.cloak > 0) return null;
  const dx = S.player.x - m.pos.x, dy = S.player.y - m.pos.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > CFG.chaseRadius) return null;
  const step = { x: m.pos.x, y: m.pos.y };
  if (Math.abs(dx) >= Math.abs(dy)) step.x += Math.sign(dx); else step.y += Math.sign(dy);
  return step;
}

function updateHud() {
  const staEl = document.getElementById('s-sta');
  staEl.textContent = Math.round(S.stamina);
  staEl.classList.toggle('bad', S.stamina < 0);
  document.getElementById('s-atk').textContent = S.atk;
  document.getElementById('s-hp').textContent = S.hp;
  document.getElementById('s-crit').textContent = Math.round(S.crit * 100) + '%';
  document.getElementById('s-dodge').textContent = Math.round(S.dodge * 100) + '%';
  document.getElementById('s-round').textContent = S.round;
  document.getElementById('s-depth').textContent = S.maxDepth;
  document.getElementById('s-rope').textContent = S.rope;
  document.getElementById('s-tick').textContent = S.stepInRound;
  document.getElementById('barfill').style.width = Math.max(0, Math.min(100, S.stamina / S.staminaMax * 100)) + '%';
  const b = cellAt(S.player.x, S.player.y).biome;
  document.getElementById('zone-name').textContent = ZONE_NAME[b];
  document.getElementById('zone-wind').innerHTML =
    `摆轮风 <b class="key">${ARROW[globalWindDir()]}</b> · ${ticksToWind()} 条后`;
  const ex = nearestBy(p => cellAt(p.x, p.y).extract);
  document.getElementById('zone-exit').textContent = ex ? `表冠 ${ex.dist.toFixed(1)}` : '表冠 · 附近没有';
  const st = nearestBy(p => { const c = cellAt(p.x, p.y); return c.item && c.item.kind === 'stamina' && !S.taken.has(key(p)); });
  document.getElementById('zone-stam').innerHTML = st
    ? `<span class="key">补给点 ${st.dist.toFixed(1)}</span>`
    : '<span class="key">补给点 · 附近没有</span>';
  document.getElementById('zone-step').textContent = `还能走 ${Math.round(S.stamina)} 步`;
  const mi = moonIn();
  const moonEl = document.getElementById('moon');
  if (gameMode === 'tutorial') { moonEl.style.display = 'none'; }
  else {
    moonEl.style.display = '';
    if (mi === 0) { moonEl.textContent = '本轮报时'; moonEl.className = 'now'; }
    else { moonEl.textContent = `报时 ${mi} 轮`; moonEl.className = mi <= 2 ? 'warn' : ''; }
  }
  const q = document.getElementById('queue');
  let html = '';
  for (let i = 0; i < S.rope; i++) {
    const d = S.queue[i];
    const nn = telegraph ? `<i>${i + 1}</i>` : '';
    html += d ? `<span class="slot on" data-i="${i + 1}">${ARROW[d]}${nn}</span>` : `<span class="slot" data-i="${i + 1}">${nn}</span>`;
  }
  html += `<span class="cnt${S.queue.length >= S.rope ? ' full' : ''}">${S.queue.length}/${S.rope}</span>`;
  q.innerHTML = html;
  const fxEl = document.getElementById('fx');
  const fxList = [];
  if (S.fx.freeze > 0) fxList.push(`定身 ${S.fx.freeze} 步`);
  if (S.fx.cloak > 0) fxList.push(`隐身 ${S.fx.cloak} 步`);
  if (S.fx.bait > 0) fxList.push(`诱饵 ${S.fx.bait} 步`);
  fxEl.innerHTML = fxList.map(t => `<span>${t}</span>`).join('');
  document.querySelectorAll('[data-tool]').forEach(btn => {
    const k = btn.dataset.tool;
    const n = S.tools[k];
    const name = k === 'freeze' ? '定身' : k === 'cloak' ? '隐身' : '诱饵';
    btn.textContent = `${name} ×${n}`;
    btn.disabled = S.busy || S.over || n <= 0 || S.fx[k] > 0;
    btn.classList.toggle('on', S.fx[k] > 0);
  });
  const busy = S.busy || S.over;
  document.getElementById('go').disabled = busy || !S.queue.length;
  const goWhy = document.getElementById('go-why');
  if (goWhy) goWhy.textContent = !S.queue.length ? '先刻位，再松手' : '';
  document.getElementById('undo').disabled = busy || !S.queue.length;
  document.getElementById('clear').disabled = busy || !S.queue.length;
  document.getElementById('endround').disabled = busy;
}

const logEl = document.getElementById('log');

function log(text, cls) {
  const line = document.createElement('div');
  if (cls) line.className = cls;
  line.textContent = text;
  logEl.appendChild(line);
  while (logEl.children.length > 2) logEl.removeChild(logEl.firstChild);
}

function flash(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('bump');
  setTimeout(() => el.classList.remove('bump'), 400);
}

// ═════════════ 交互 ═════════════
function pushCmd(d) {
  if (gameMode === 'menu') return;
  if (S.busy || S.over || S.phase !== 'plan') return;
  if (typeof tutGateBlock === 'function' && tutGateBlock(d)) return;
  if (S.queue.length >= S.rope) { log('刻位满了。', 'warn'); return; }
  if (S.queue.length === 3) tutSay('queue:3');
  S.queue.push(d);
    updateHud();
}
document.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { pushCmd(b.dataset.d); b.blur(); }));
document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => { pushCmd(b.dataset.cmd); b.blur(); }));
document.querySelectorAll('[data-tool]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (S.busy || S.over) return;
    const k = btn.dataset.tool;
    if (S.tools[k] <= 0 || S.fx[k] > 0) return;
    S.tools[k]--;
    if (k === 'freeze') { S.fx.freeze = 3; log('棘爪卡住。怪停 3 拍。', 'good'); }
    if (k === 'cloak') { S.fx.cloak = 5; log('垫了毡。5 拍不被追。', 'good'); }
    if (k === 'bait') { S.fx.bait = 4; log('反齿一咬。怪退 4 拍。', 'good'); }
    updateHud();
  });
});
document.getElementById('undo').addEventListener('click', () => { if (!S.busy && !S.over) { S.queue.pop(); if (typeof tutCheckTick === 'function') tutCheckTick('c2'); updateHud(); } });
// v3.0：点队列格删掉那一条（后面的往前挪）；Shift+点 = 从这一条起截断
document.getElementById('queue').addEventListener('click', ev => {
  if (S.busy || S.over) return;
  const el = ev.target && ev.target.closest ? ev.target.closest('.slot') : null;
  if (!el) return;
  const i = Number(el.dataset.i);
  if (!(i >= 1) || i > S.queue.length) return;
  if (ev.shiftKey) { S.queue = S.queue.slice(0, i - 1); if (typeof tutCheckTick === 'function') tutCheckTick('c5'); }
  else { S.queue.splice(i - 1, 1); if (typeof tutCheckTick === 'function') tutCheckTick('c4'); }
  updateHud();
});
document.getElementById('clear').addEventListener('click', () => { if (!S.busy && !S.over) { S.queue = []; if (typeof tutCheckTick === 'function') tutCheckTick('c3'); updateHud(); } });
document.getElementById('go').addEventListener('click', () => { if (!S.busy && !S.over && S.queue.length) execute(); });
document.getElementById('endround').addEventListener('click', async () => {
  if (S.busy || S.over) return;
  S.queue = [];
  S.lastNet = { x: 0, y: 0 };

  // 过轮不是免费的：算作原地等一步
  S.stamina -= 1;
  S.stepInRound = 1;
  S.busy = true; setBusy(true);
  monstersStep(m => { fight(m); });
  await flushBattles();
  log('过了一拍。张力 -1。', 'warn');
  await endOfRound();
});
document.getElementById('retreat').addEventListener('click', async () => {
  if (S.busy || S.over) return;
  // 教程里：站在表冠上按这一下才算过关
  if (gameMode === 'tutorial' && tutStage >= 0) {
    const st = TUT_STAGES[tutStage];
    if (st.extractAtGoal && S.player.x === st.goal.x && S.player.y === st.goal.y) {
      tutWin();
      return;
    }
  }
  S.busy = true; setBusy(true);
  if (S.depth >= CFG.guardDepth) {
    const ms = extractGuardStats();
    const res = battleSim(playerStats(), ms, makeRng(S.round * 104729 + S.stamina | 0));
    await playBattle({ label: '擒纵叉守卫', ps: playerStats(), ms, ex: res.ex, win: res.win, cost: 0, drop: null });
    S.over = true;
    clearRun();
    if (res.win) S.calibrated = true;
    if (res.win) {
      const g = bankRun(scoreOf().total, true);
      showSheet('over', '校准', `已击败擒纵叉守卫。<b>钟重新走了。</b><br>拾取物资 <b>${S.taken.size}</b>（普通 ${S.picks.normal} / 淬火 ${S.picks.rich}）` +
        `<br>${scoreLine()}<br>带回 <b>${g}</b> 个零件　累计 <b>${META.parts}</b>`);
    }
    else showSheet('over', '断弦', `未能击败擒纵叉守卫。<br>终止于深度 <b>${S.depth}</b>。这趟的物资留在机芯里。`);
    setBusy(true);
    return;
  }
  S.over = true;
  if (gameMode === 'tutorial') {
    // 教程到此为止：把表冠拧开，交回主菜单/正式游玩
    gameMode = 'normal';
    CFG.moonEvery = MOON_NORMAL;
    document.getElementById('tutdone').classList.add('show');
    setBusy(true);
    log('出师了。', 'good');
    return;
  }
  showSheet('over', '收线',
    (() => { const g = bankRun(scoreOf().total, false);
      return `游丝收回。<b>钟仍停着。</b><br>拾取物资 <b>${S.taken.size}</b>（普通 ${S.picks.normal} / 淬火 ${S.picks.rich}）` +
        `<br>${scoreLine()}<br>带回 <b>${g}</b> 个零件　累计 <b>${META.parts}</b>`;
    })());
  setBusy(true);
});
document.addEventListener('keydown', e => {
  if (gameMode === 'menu') return;     // 主菜单期间不接受棋盘输入
  const map = {
    ArrowUp:'U', ArrowDown:'D', ArrowLeft:'L', ArrowRight:'R',
    w:'U', W:'U', a:'L', A:'L', s:'D', S:'D', d:'R', D:'R',
  };
  if (map[e.key]) { e.preventDefault(); if (!e.repeat) pushCmd(map[e.key]); return; }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (talkQueue.length) { nextTalk(); return; }
    if (!S.busy && !S.over && S.queue.length) execute();
    return;
  }
  if (e.key === ' ' || e.code === 'Space' || e.key === 'Spacebar') {
    e.preventDefault();
    if (!e.repeat) pushCmd('W');       // 空格 = 等，全局可用（焦点在按钮上也抢过来）
    return;
  }
  if (e.key === 'Backspace') { e.preventDefault(); if (!S.busy && !S.over) { S.queue.pop(); updateHud(); } return; }
  if (e.key === 'Escape') { e.preventDefault(); if (!S.busy && !S.over) { S.queue = []; updateHud(); } return; }
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    const k = e.key === '1' ? 'freeze' : e.key === '2' ? 'cloak' : 'bait';
    const btn = document.querySelector(`[data-tool="${k}"]`);
    if (btn && !btn.disabled) btn.click();
  }
  if (e.key === 'r' || e.key === 'R') {
    if (!S.busy && !S.over && cellAt(S.player.x, S.player.y).extract) document.getElementById('retreat').click();
  }
  if (e.key === 't' || e.key === 'T') { telegraph = !telegraph; refreshToggle(); render(); }
  if (e.key === 'f' || e.key === 'F') {
    battleSpeed = battleSpeed === 1 ? 2 : battleSpeed === 2 ? 0 : 1;
    setSpeedLabel();
  }
});
document.querySelectorAll('[data-sp]').forEach(b => {
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    battleSpeed = Number(b.dataset.sp);
    setSpeedLabel();
  });
});

function setBusy(b) {
  document.querySelectorAll('[data-d]').forEach(x => x.disabled = b);
  document.querySelectorAll('[data-cmd]').forEach(x => x.disabled = b);
  if (b) {
    ['go','undo','clear','retreat','endround'].forEach(id => document.getElementById(id).disabled = true);
    document.querySelectorAll('[data-tool]').forEach(x => x.disabled = true);
  } else updateHud();
}

function showSheet(id, title, body) {
  document.getElementById(id + '-title').textContent = title;
  document.getElementById(id + '-body').innerHTML = body;
  document.getElementById(id).classList.add('show');
}
document.getElementById('restart').addEventListener('click', () => {
  document.getElementById('over').classList.remove('show');
  logEl.innerHTML = '';
  startRun('normal');
});

// ═════════════ 主菜单 ═════════════
function closeAllSheets() {
  ['menu', 'over', 'battle', 'tutdone'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('show');
  });
}

function applyPerks() {
  const pk = META.perks || {};
  if (pk.tension) { S.staminaMax += 5 * pk.tension; S.stamina = S.staminaMax; }
  if (pk.rope) S.rope += pk.rope;
  if (pk.atk) S.atk += pk.atk;
  if (pk.item) pickItem('atk', true, false);
  renderMenu();
}

function startRun(mode) {
  closeAllSheets();
  if (mode === 'normal') { META.runsPlayed = (META.runsPlayed || 0) + 1; saveMeta(); }
  gameMode = mode;
  tutStage = -1;
  tutSeen = {};
  CFG.moonEvery = MOON_NORMAL;
  logEl.innerHTML = '';
  document.getElementById('tuthint').classList.remove('show');
  const tb = document.getElementById('tutbar');
  if (tb) tb.classList.remove('show');
  newRun();
  applyPerks();
  ensureMonsters();
  render();
  setBusy(false);
  checkExtract();
  log('刻位，然后松手。');
  log('数字是胜率。');
  saveRun();
}
document.getElementById('m-continue').addEventListener('click', () => resumeRun());
// 切出/关后台：只有处于静态时刻才落盘；移动中不覆盖上一次快照
document.addEventListener('visibilitychange', () => { if (document.hidden) saveRun(); });
window.addEventListener('pagehide', () => saveRun());
window.addEventListener('beforeunload', () => saveRun());

document.getElementById('tut-skip').addEventListener('click', () => { if (gameMode === 'tutorial') finishTutorial(); });
applySettings();
document.getElementById('anim').addEventListener('click', () => {
  SETTINGS.reducedMotion = !SETTINGS.reducedMotion;
  saveSettings();
  applySettings();
});
document.querySelectorAll('#m-perks button').forEach(b => {
  b.addEventListener('click', () => {
    const k = b.dataset.perk, p = PERKS[k];
    if (!p) return;
    const n = META.perks[k] || 0;
    if (n >= p.max) return;
    const cost = perkCost(k);
    if (META.parts < cost) return;
    META.parts -= cost;
    META.perks[k] = n + 1;
    saveMeta();
    renderMenu();
  });
});
renderMenu();
document.getElementById('m-tutorial').addEventListener('click', () => { closeAllSheets(); startTutorial(); });
document.getElementById('m-play').addEventListener('click', () => startRun('normal'));
document.getElementById('tutdone-play').addEventListener('click', () => startRun('normal'));
document.getElementById('tutdone-menu').addEventListener('click', () => {
  closeAllSheets();
  document.getElementById('menu').classList.add('show');
});
// 按钮在面板里，点它会冒泡到面板那个「点哪都能继续」的监听器上，
// 不拦一下就会一次点击跳两句。
document.getElementById('talk-next').addEventListener('click', (e) => { e.stopPropagation(); nextTalk(); });
document.getElementById('talk').addEventListener('click', nextTalk);
document.getElementById('help').addEventListener('click', () => document.getElementById('rules').classList.add('show'));
document.getElementById('rules-close').addEventListener('click', () => document.getElementById('rules').classList.remove('show'));

const tilebox = document.getElementById('tilebox');
document.getElementById('tilebox-head').addEventListener('click', () => {
  const open = tilebox.classList.toggle('open');
  document.getElementById('tilebox-arrow').textContent = open ? '▴ 收起' : '▾ 展开';
});

const tgBtn = document.getElementById('tg');

function refreshToggle() {
  tgBtn.textContent = telegraph ? '预告 开' : '预告 关';
  tgBtn.style.color = telegraph ? '#ffd24a' : '';
}
tgBtn.addEventListener('click', () => { telegraph = !telegraph; refreshToggle(); render(); });

// ⚠⚠ 开发者：单步 + 撤回。正式封装前把这两个按钮和对应处理一起删掉 ⚠⚠
const stepBtn = document.getElementById('devstep');
stepBtn.addEventListener('click', () => {
  devStepMode = !devStepMode;
  stepBtn.textContent = '单步 ' + (devStepMode ? '开' : '关');
  stepBtn.style.color = devStepMode ? '#ffd24a' : '';
  log(devStepMode ? '单步：按一次松手只走一步' : '恢复整轮执行', 'warn');
});

function doRewind() {
  if (!roundHistory.length) return false;
  const s = roundHistory.pop();
  restoreSnap(s);
  log(`撤回：回到第 ${S.round} 轮开始`, 'warn');
  return true;
}
document.getElementById('rewind').addEventListener('click', () => {
  if (!doRewind()) log('没有可以撤回的轮次了', 'warn');
});

// ⚠⚠⚠ 开发者模式：正式封装前把这一段和 HTML 里的 #dev 面板一起删掉 ⚠⚠⚠
document.getElementById('devbtn').addEventListener('click', () => document.getElementById('dev').classList.add('show'));
document.getElementById('dev-close').addEventListener('click', () => document.getElementById('dev').classList.remove('show'));
document.querySelectorAll('[data-dev]').forEach(b => {
  b.addEventListener('click', () => {
    const k = b.dataset.dev;
    if (k === 'sta') { S.stamina += 20; }
    if (k === 'staMax') { S.staminaMax += 10; S.stamina += 10; }
    if (k === 'atk') { S.atk += 1; }
    if (k === 'hp') { S.hp += 10; }
    if (k === 'crit') { S.crit = Math.min(0.9, S.crit + 0.10); }
    if (k === 'dodge') { S.dodge = Math.min(0.9, S.dodge + 0.10); }
    if (k === 'rope') { S.rope += 2; }
    if (k === 'tool') { S.tools.freeze++; S.tools.cloak++; S.tools.bait++; }
    if (k === 'round') { S.round += 5; }
    if (k === 'heal') { S.stamina = S.staminaMax; }
    if (k === 'slow') {
      CFG.animMs = CFG.animMs === 110 ? 350 : CFG.animMs === 350 ? 800 : 110;
      b.textContent = '动画：' + (CFG.animMs === 110 ? '正常' : CFG.animMs === 350 ? '慢' : '很慢');
    }
    if (k === 'step') {
      devStepMode = !devStepMode;
      b.textContent = '逐指令：' + (devStepMode ? '开' : '关');
      b.classList.toggle('on', devStepMode);
      log(devStepMode ? '单步：按一次松手只走一步' : '恢复整轮执行', 'warn');
    }
    if (k === 'seed') {
      document.getElementById('dev').classList.remove('show');
      document.getElementById('over').classList.remove('show');
      logEl.innerHTML = '';
      newRun();
      ensureMonsters();
      render();
      setBusy(false);
      checkExtract();
      log('换了一张新地图');
      return;
    }
    render();
  });
});

// ⚠⚠⚠ 开发者模式结束 ⚠⚠⚠
// ═════════════ 启动 ═════════════
// 棋盘按容器实际尺寸撑满（正方形，取宽高较小的那个），窗口变化时重算
function fitBoard() {
  const b = document.getElementById('board');
  const cam = document.getElementById('cam');
  if (!b || !cam || !b.clientWidth || !b.clientHeight) return;
  const s = Math.max(180, Math.min(b.clientWidth - 8, b.clientHeight - 8));
  cam.style.setProperty('--gridw', s + 'px');
}
fitBoard();
window.addEventListener('resize', fitBoard);
window.addEventListener('orientationchange', () => setTimeout(fitBoard, 120));
newRun();
ensureMonsters();
refreshToggle();
setSpeedLabel();
render();
checkExtract();
setBusy(true);
