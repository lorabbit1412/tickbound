// 运行时状态 S、开局、整轮执行。

// ═════════════ 状态 ═════════════
let S = null;
let pendingBattles = [];
let telegraph = false;
let battleSpeed = 1;
let devStepMode = false;   // 开发者：逐条执行

function setDevStep(v) { devStepMode = v; }

// ⚠⚠ 开发者：轮次快照，正式封装前连同「撤回」按钮一起删掉 ⚠⚠
let roundHistory = [];

function snapshot() {
  return {
    player: { ...S.player },
    stamina: S.stamina, staminaMax: S.staminaMax,
    atk: S.atk, hp: S.hp, crit: S.crit, dodge: S.dodge, rope: S.rope,
    round: S.round,
    collapsed: new Map(S.collapsed),
    taken: new Set(S.taken),
    monsters: S.monsters.map(m => ({ ...m, pos: { ...m.pos }, path: m.path.map(p => ({ ...p })) })),
    spawned: new Set(S.spawned),
    lastNet: { ...S.lastNet },
    boxAnchor: { ...S.boxAnchor },
    boxOff: { ...S.boxOff },
    tools: { ...S.tools }, fx: { ...S.fx },
    depth: S.depth, stepInRound: S.stepInRound,
    stickyDir: S.stickyDir, lastDir: S.lastDir, dirHist: (S.dirHist || []).slice(),
  };
}

function restoreSnap(s) {
  S.player = { ...s.player };
  S.stamina = s.stamina; S.staminaMax = s.staminaMax;
  S.atk = s.atk; S.hp = s.hp; S.crit = s.crit; S.dodge = s.dodge; S.rope = s.rope;
  S.round = s.round;
  S.collapsed = new Map(s.collapsed);
  S.taken = new Set(s.taken);
  S.monsters = s.monsters.map(m => ({ ...m, pos: { ...m.pos }, path: m.path.map(p => ({ ...p })) }));
  S.spawned = new Set(s.spawned);
  S.lastNet = { ...s.lastNet };
  S.boxAnchor = { ...s.boxAnchor };
  S.boxOff = { ...s.boxOff };
  S.tools = { ...s.tools }; S.fx = { ...s.fx };
  S.depth = s.depth; S.stepInRound = s.stepInRound;
  S.stickyDir = s.stickyDir; S.lastDir = s.lastDir; S.dirHist = (s.dirHist || []).slice();
  S.queue = []; S.busy = false; S.over = false; S.phase = 'plan';
  pendingBattles = [];
  document.getElementById('over').classList.remove('show');
  document.getElementById('battle').classList.remove('show');
  setBusy(false);
  render();
  checkExtract();
}

function newRun(seed) {
  roomCache = new Map();
  wallCache = new Map();
  wallFixCache = new Map();
  if (typeof resetItemChunks === 'function') resetItemChunks();
  const runSeed = seed || (Math.floor(Math.random() * 900000000) + 100000000);
  S = {
    seed: runSeed,
    player: { x: 0, y: 0 },
    stamina: CFG.staminaMax,
    staminaMax: CFG.staminaMax,
    hp: CFG.hp, atk: CFG.atk, crit: CFG.crit, dodge: CFG.dodge,
    rope: CFG.ropeLength,
    picks: { normal: 0, rich: 0 },
    fights: 0,
    calibrated: false,
    round: 1,
    collapsed: new Map(),
    taken: new Set(),
    monsters: [],
    spawned: new Set(),
    lastNet: { x: 0, y: 0 },
    boxAnchor: { x: 0, y: 0 },
    boxOff: { x: 0, y: 0 },
    tools: { freeze: 0, cloak: 0, bait: 0 },
    fx: { freeze: 0, cloak: 0, bait: 0 },
    over: false,
    phase: 'plan',
    queue: [],
    depth: 0,
    maxDepth: 0,                 // v1.0：历史最深，只增不减
    cmdTotal: 0,                 // v1.0：累计指令数（摆轮风按它计数，含「等」）
    broken: false,
    flags: { oilImmune: false, windImmune: false, burrImmune: false, emptyToothImmune: false, aggroRange: CFG.chaseRadius },
    windSeq: Array.from({ length: 8 }, (_, i) => ['U', 'D', 'L', 'R'][Math.floor(h2(i, 77, runSeed + 201) * 4)]),
    stepInRound: 0,
    cmdInRound: 0,
    busy: false,
    lastDir: null,
    dirHist: [],
    stickyDir: null,
  };
  pendingBattles = [];
  updateBox();
  roundHistory = [];
}

const OFF_NEAR = Math.round((CFG.boxSize - 1) * 0.3);
const OFF_FAR = (CFG.boxSize - 1) - OFF_NEAR;
const OFF_MID = Math.floor((CFG.boxSize - 1) / 2);

function updateBox() {
  // v1.0 §8.1：以玩家为中心的 9×9 窗口（切比雪夫半径 4），不做前导偏移
  S.boxAnchor = { x: S.player.x, y: S.player.y };
  S.boxOff = { x: OFF_MID, y: OFF_MID };
}

function boxOrigin() { return { x: S.boxAnchor.x - S.boxOff.x, y: S.boxAnchor.y - S.boxOff.y }; }

function inBox(p) {
  const o = boxOrigin(), n = CFG.boxSize;
  return p.x >= o.x && p.x < o.x + n && p.y >= o.y && p.y < o.y + n;
}

function canEnterGear(p, d, step) {
  if (cellAt(p.x, p.y).terrain !== 'gear') return true;
  return (gearMask(p.x, p.y, step) & BIT[OPP[d]]) !== 0;
}

function canLeaveGear(p, d, step) {
  if (gameMode === 'tutorial') return true;   // v3.0：站在转齿上不会被卡住，进得去就出得来
  if (cellAt(p.x, p.y).terrain !== 'gear') return true;
  return (gearMask(p.x, p.y, step) & BIT[d]) !== 0;
}

// ═════════════ 执行 ═════════════
// 返回 { ok, extraTicks }：ok=false 表示被挡住（本轮立即结束）
async function moveOnce(d, allowEcho) {
  const here = cellAt(S.player.x, S.player.y);

  // 粘地：要走出来得连着给两条同方向指令
  if (here.terrain === 'sticky' && !(S.flags && S.flags.burrImmune)) {
    if (S.stickyDir !== d) {
      S.stickyDir = d;
      tutSay('blocked:sticky');
      log(`毛刺挂住。再给一条 ${ARROW[d]}。`, 'warn');
      render();
      return { ok: true, extraTicks: 0 };
    }
    S.stickyDir = null;
  }
  const target = { x: S.player.x + DIRS[d].x, y: S.player.y + DIRS[d].y };
  const cell = cellAt(target.x, target.y);
  if (!inBox(target)) { log('出张力场。本轮结束。'); tutSay('blocked:boundary'); tutFail('boundary'); return { ok: false }; }
  if (cell.obstacle) { log('卡死了。剩余刻位作废。'); tutSay(cell.terrain === 'tide' ? 'blocked:tide' : 'blocked:wall'); tutFail('wall'); return { ok: false }; }
  if (S.collapsed.has(key(target))) { log('空齿。剩余刻位作废。'); tutSay('blocked:collapsed'); tutFail('collapsed'); return { ok: false }; }
  if (!canLeaveGear(S.player, d, S.stepInRound)) { log('齿隙转了。本轮作废。'); tutSay('blocked:gear'); tutFail('gear'); return { ok: false }; }
  if (!canEnterGear(target, d, S.stepInRound)) { log('齿隙没对。本轮作废。'); tutSay('blocked:gear'); tutFail('gear'); return { ok: false }; }
  const mon = monsterAt(target);
  if (mon) {
    const win = fight(mon);
    await flushBattles();
    if (!win) { log('输了。本轮结束。'); return { ok: false }; }
  }
  // v1.0 空齿：离开「空齿」地块时它才塌，其余地面不留痕
  const from = { x: S.player.x, y: S.player.y };
  S.player = target;
  if (here.terrain === 'empty' && !(S.flags && S.flags.emptyToothImmune)) { S.collapsed.set(key(from), 3); if (typeof tutCheckEvent === 'function') tutCheckEvent('emptyOut'); }
  if (cell.terrain === 'empty' && typeof tutCheckEvent === 'function') tutCheckEvent('emptyIn');
  S.lastDir = d;
  if (allowEcho) S.dirHist = (S.dirHist || []).concat(d).slice(-2);   // 只留最近两刻
  S.stickyDir = null;
  if (cell.terrain === 'sand') tutSay('step:sand');
  if (cell.terrain === 'ice') tutSay('step:ice');
  if (cell.terrain === 'wind') tutSay('step:wind');
  if (cell.terrain === 'echo') tutSay('step:echo');
  let extraTicks = 0;

  // 基础 1 点已在出发时扣过；沙地不额外扣张力（costSand 与 costPlain 同价），
  // 它的代价是「世界多走一拍」——一条指令买两拍，是对齐转齿最便宜的走法
  if (cell.terrain === 'sand') { S.stamina -= (CFG.costSand - CFG.costPlain); extraTicks++; }
  if (cell.item && !S.taken.has(key(target))) {
    S.taken.add(key(target));
    pickItem(cell.item.kind, cell.item.rich);
  }
  S.depth = depthOf(S.player.x, S.player.y);
  if (S.depth > S.maxDepth) { S.maxDepth = S.depth; if (typeof tutCheckEvent === 'function') tutCheckEvent('deepNew'); } else if (S.maxDepth > 0 && S.depth < S.maxDepth && typeof tutCheckEvent === 'function') tutCheckEvent('deepBack');
  tutAfterMove();
  render();
  await sleep(CFG.animMs);
  // 风口：踩上去就被吹开，一格一格吹给人看。吹是地形的动作，不推世界时钟——门不会跟着转
  if (cell.terrain === 'wind' && cell.windDir && !(S.flags && S.flags.windImmune)) {
    for (let k = 0, n = cell.pushLen || 1; k < n; k++) {
      if (!pushPlayer(cell.windDir)) break;
      render();
      await sleep(CFG.animMs);
    }
  }

  // 油面：踩上就顺着当前方向一直滑，直到前面走不动为止（墙/边界/塌陷/怪/关着的门）。
  // 一块油面就能起滑，后面不需要再铺油面。滑行不是玩家的动作：不花张力、不触发全屏风；
  // 但滑过的格子照常连锁结算——物资照样吃、磨屑照样让世界多走一拍、风口照样把人吹开、
  // 撞到怪就停在它前面开打（打赢了怪消失，滑行也到此为止）。
  if (cell.terrain === 'ice' && !(S.flags && S.flags.oilImmune)) {
    let slid = 0;
    for (let guard = 0; guard < 80; guard++) {
      const t2 = { x: S.player.x + DIRS[d].x, y: S.player.y + DIRS[d].y };
      const c2 = cellAt(t2.x, t2.y);
      if (!inBox(t2) || c2.obstacle || S.collapsed.has(key(t2))) break;
      if (!canLeaveGear(S.player, d, S.stepInRound)) break;
      if (!canEnterGear(t2, d, S.stepInRound)) break;
      const mon = monsterAt(t2);
      if (mon) {
        const win = fight(mon);
        await flushBattles();
        if (!win) { log('输了。本轮结束。'); return { ok: false }; }
        break;
      }
      const from2 = { x: S.player.x, y: S.player.y };
      S.player = t2;
      slid++;
      if (cellAt(from2.x, from2.y).terrain === 'empty' && !(S.flags && S.flags.emptyToothImmune)) S.collapsed.set(key(from2), 3);
      if (c2.item && !S.taken.has(key(t2))) {
        S.taken.add(key(t2));
        pickItem(c2.item.kind, c2.item.rich);
      }
      S.depth = depthOf(S.player.x, S.player.y);
  if (S.depth > S.maxDepth) { S.maxDepth = S.depth; if (typeof tutCheckEvent === 'function') tutCheckEvent('deepNew'); } else if (S.maxDepth > 0 && S.depth < S.maxDepth && typeof tutCheckEvent === 'function') tutCheckEvent('deepBack');
      if (c2.terrain === 'sand') extraTicks++;
      if (c2.terrain === 'wind' && c2.windDir && !(S.flags && S.flags.windImmune)) {
        for (let k = 0, n = c2.pushLen || 1; k < n; k++) {
          if (!pushPlayer(c2.windDir)) break;
          render();
          await sleep(CFG.animMs);
        }
      }
      render();
      await sleep(CFG.animMs);
    }
    if (slid === 0) log('油面：前方堵住了，滑不动。', 'warn');
    else log(`油面滑行 ${slid} 格，不花张力。`, 'good');
  }

  // 回声：把最近两刻按原顺序再走一遍（历史不足两条就只走一条）
  if (allowEcho && cell.terrain === 'echo' && (S.dirHist || []).length) {
    const hist = S.dirHist.slice(-2);
    log(`回摆，把上${hist.length}刻再走一遍：${hist.map(x => ARROW[x]).join(' ')}。`, 'warn');
    render();
    await sleep(CFG.animMs);
    for (const dir of hist) {
      const r2 = await moveOnce(dir, false);
      if (!r2.ok) break;                       // 复读撞墙就停，别把后面的也吞了
      extraTicks += 1 + (r2.extraTicks || 0);
    }
  }

  // 风推和油面滑行都会改落点，所以落点要等它们走完再判一次（滑到终点也算过关）
  tutAfterMove();
  return { ok: true, extraTicks };
}

async function runOne(d) {
  const st0 = gameMode === 'tutorial' ? tutStage : -1;
  S.cmdInRound++;
  S.cmdTotal = (S.cmdTotal || 0) + 1;      // v1.0：摆轮风按累计指令计数（含「等」）
  if (d === 'W') tutSay('wait');
  if (d === 'W') {
    await worldTick();
  } else {
    const r = await moveOnce(d, true);
    if ((gameMode === 'tutorial' ? tutStage : -1) !== st0) return { ok: true };  // 过关把幕切走了，这一拍的余下齿拍不再动新幕
    if (!r.ok) return { ok: false };
    const ticks = 1 + (r.extraTicks || 0);
    if (r.extraTicks > 0) log(`怪和门多动 ${r.extraTicks} 次。`, 'warn');
    for (let t = 0; t < ticks; t++) await worldTick();
  }

  // 全屏风严格按指令表：每 3 条指令吹一次（「等」也算一条）
  // 教程第一弦先不吹，好让"刻三个位"正好落到上弦器上；标了 noWind 的幕整幕不吹
  const st = gameMode === 'tutorial' && tutStage >= 0 ? TUT_STAGES[tutStage] : null;
  const windOff = gameMode === 'tutorial' && !(st && st.wind);   // 教程里只有标了 wind 的幕才吹摆轮风
  if (!windOff && S.cmdTotal % 3 === 0) {
    const gw = globalWindDir();
    if (!(S.flags && S.flags.windImmune) && pushPlayer(gw)) {
      tutSay('wind');
      log(`摆轮风。推一格 ${ARROW[gw]}。`, 'warn');
      render();
      await sleep(CFG.animMs);
      tutAfterMove();          // 被风推上终点也算到
    }
  }
  return { ok: true };
}

async function execute() {
  if (gameMode === 'menu') return;
  if (S.busy || S.over) return;
  if (!S.queue.length) return;   // 空队列不许松手（UI 已禁用，这里兜底）
  tutSay('go');
  S.busy = true;
  setBusy(true);

  // ⚠ 开发者：每轮开始时存一份快照，供「撤回」用；封装前删掉
  if (S.cmdInRound === 0 && S.queue.length) {
    roundHistory.push(snapshot());
    if (roundHistory.length > 12) roundHistory.shift();
  }
  const startPos = { ...S.player };
  const stage0 = gameMode === 'tutorial' ? tutStage : -1;   // 本轮属于哪一幕
  const mode0 = gameMode;
  const stageChanged = () => gameMode !== mode0 || (gameMode === 'tutorial' && tutStage !== stage0);

  // 开发者：逐条执行，走一步就停下，等你再按一次出发
  if (devStepMode) {
    if (!S.queue.length) { S.busy = false; setBusy(false); return; }
    const d = S.queue.shift();
    S.stamina -= 1;
    render();
    const r = await runOne(d);
    S.lastNet = { x: S.player.x - startPos.x, y: S.player.y - startPos.y };
    if (!r.ok || !S.queue.length) {
      S.queue = [];
      S.aborted = !r.ok;
      await endOfRound();
      return;
    }
    S.busy = false;
    setBusy(false);
    render();
    log(`还剩 ${S.queue.length} 个刻位。`, 'warn');
    return;
  }

  // 出发即结算：每条指令先扣 1 点基础张力。中途失败也不退。
  const noTension = gameMode === 'tutorial' && tutStage >= 0 && TUT_STAGES[tutStage] && TUT_STAGES[tutStage].noTension;
  if (!noTension) S.stamina -= S.queue.length * CFG.costPlain;
  render();
  if (S.stamina <= 0) log(`张力 ${Math.round(S.stamina)}。轮末转正。`, 'bad');
  let aborted = false;
  for (let qi = 0; qi < S.queue.length; qi++) {
    const r = await runOne(S.queue[qi]);
    if (stageChanged()) return;      // 幕已经切了，旧轮到此为止，不许再动新幕
    if (!r.ok) {
      const remain = S.queue.length - qi - 1;   // 这一条之后的都没走
      if (remain > 0) log(`剩下 ${remain} 位白刻，白花 ${remain * CFG.costPlain} 点张力。`, 'bad');
      aborted = true; break;
    }
  }
  if (stageChanged()) return;
  S.lastNet = { x: S.player.x - startPos.x, y: S.player.y - startPos.y };
  S.queue = [];
  S.aborted = aborted;
  if (aborted) log('本轮提前结束', 'warn');
  await endOfRound();
}

function tickFx() {
  for (const k in S.fx) if (S.fx[k] > 0) S.fx[k]--;
}

function pickItem(kind, rich, fromDrop) {
  tutSay('pickup');
  const tag = fromDrop ? '战利品' : '捡到';
  const eff = TUT_EFFECT[kind];
  if (eff) tutCard('i:' + kind, eff[0], eff[1] + (rich ? '（淬火件×2）' : ''), eff[2]);
  // v3.0 幕10：按类别记拿到的物资数（战斗 / 续航 / 免地形）
  const catOf = { atk: 'fight', hp: 'fight', crit: 'fight', dodge: 'immune', freeze: 'immune', cloak: 'immune', bait: 'immune', stamina: 'supply', cap: 'supply' };
  S.catPicks = S.catPicks || { fight: 0, supply: 0, immune: 0 };
  S.catPicks[catOf[kind] || 'fight']++;
  const t = ITEM_TIERS[kind][rich ? 'rich' : 'base'];
  const tier = rich ? '（淬火）' : '';
  const f = S.flags;
  if (!f) S.flags = f = { oilImmune: false, windImmune: false, burrImmune: false, emptyToothImmune: false, aggroRange: CFG.chaseRadius };
  if (kind === 'atk') {
    const b = S.atk; S.atk += t.atk;
    log(`${tag}「硬齿」${tier} 攻击 ${b} → ${S.atk}`, 'good'); flash('s-atk');
  } else if (kind === 'hp') {
    const b = S.hp; S.hp += t.hp;
    log(`${tag}「缓冲簧」${tier} 生命 ${b} → ${S.hp}`, 'good'); flash('s-hp');
  } else if (kind === 'crit') {
    const b = Math.round(S.crit * 100); S.crit = Math.min(0.6, S.crit + t.crit);
    log(`${tag}「锋口」${tier} 暴击 ${b}% → ${Math.round(S.crit * 100)}%`, 'good'); flash('s-crit');
  } else if (kind === 'stamina') {
    const b = S.stamina;
    S.stamina = Math.min(S.staminaMax, S.stamina + t.tension);
    if (b >= S.staminaMax) log(`${tag}「上弦器」张力已满。`, 'warn');
    else log(`${tag}「上弦器」${tier} 张力 ${b} → ${S.stamina}`, 'good');
    flash('s-sta');
  } else if (kind === 'cap') {
    const b = S.staminaMax;
    S.staminaMax += t.maxUp;
    S.stamina = Math.min(S.staminaMax, S.stamina + t.tension);
    log(`${tag}「备用发条」${tier} 上限 ${b} → ${S.staminaMax}`, 'good');
    flash('s-sta');
  } else if (kind === 'dodge') {
    f.oilImmune = true; log(`${tag}「润滑油」${tier} 油面不再打滑`, 'good');
  } else if (kind === 'freeze') {
    f.burrImmune = true; f.emptyToothImmune = true; log(`${tag}「棘爪」${tier} 毛刺与空齿不再缠你`, 'good');
  } else if (kind === 'cloak') {
    f.aggroRange = t.aggroRange || 2; log(`${tag}「消音毡」${tier} 巡游机的感知降到 ${f.aggroRange} 格`, 'good');
  } else if (kind === 'bait') {
    f.windImmune = true; log(`${tag}「反向齿」${tier} 摆轮风与风口推不动你`, 'good');
  }
  if (rich) S.picks.rich++; else S.picks.normal++;
  updateHud();
}

function pushPlayer(dir) {
  const v = DIRS[dir];
  const t = { x: S.player.x + v.x, y: S.player.y + v.y };
  const c = cellAt(t.x, t.y);
  if (!inBox(t) || c.obstacle || S.collapsed.has(key(t)) || monsterAt(t)) return false;

  // 被吹也要守门的规矩：门口没开就吹不过去
  if (!canLeaveGear(S.player, dir, S.stepInRound)) return false;
  if (!canEnterGear(t, dir, S.stepInRound)) return false;
  S.player = t;
  S.stickyDir = null;

  // 被吹进物资格也算吃到，否则物资会留在图上但走不回去
  if (c.item && !S.taken.has(key(t))) {
    S.taken.add(key(t));
    pickItem(c.item.kind, c.item.rich);
  }
  S.depth = depthOf(S.player.x, S.player.y);
  if (S.depth > S.maxDepth) { S.maxDepth = S.depth; if (typeof tutCheckEvent === 'function') tutCheckEvent('deepNew'); } else if (S.maxDepth > 0 && S.depth < S.maxDepth && typeof tutCheckEvent === 'function') tutCheckEvent('deepBack');
  return true;
}

async function endOfRound() {
  if (gameMode === 'tutorial' && !tutLowWarned && S.stamina > 0 && S.stamina <= 10) {
    tutLowWarned = true;
    say('张力见底。再刻就断了。', '#s-sta');
  }
  // 教程里不报时：报时什么时候、在哪里教还没定，先整段关掉
  if (gameMode !== 'tutorial' && S.round % CFG.moonEvery === 0) { moonBattle(); await flushBattles(); if (typeof tutCheckEvent === 'function') { tutCheckEvent('chime'); tutCheckEvent('chime2'); } }
  S.round++;
  for (const [k, n] of Array.from(S.collapsed)) { if (n <= 1) S.collapsed.delete(k); else S.collapsed.set(k, n - 1); }
  if (S.collapsed.size && typeof tutCheckEvent === 'function') tutCheckEvent('emptyTick');
  S.phase = 'plan';

  // 世界时钟不归零：门的转角跨轮持续，「等」出来的进度才留得住
  S.cmdInRound = 0;
  const prevOrigin = boxOrigin();
  if (gameMode !== 'tutorial') updateBox();   // 小机房固定居中；毕业局大图视窗跟着玩家
  ensureMonsters();
  const newOrigin = boxOrigin();
  if (gameMode !== 'tutorial' && (prevOrigin.x !== newOrigin.x || prevOrigin.y !== newOrigin.y)) {
    await animateView(prevOrigin, newOrigin);
  } else {
    render();
  }
  S.busy = false;
  setBusy(false);
  if (typeof tutCheckTick === 'function') tutCheckTick('c1');
  const noTensionNow = gameMode === 'tutorial' && tutStage >= 0 && TUT_STAGES[tutStage] && TUT_STAGES[tutStage].noTension;
  if (S.stamina <= 0 && !noTensionNow) {
    // 教程里张力见底 = 本幕重来，不走正式的死亡结算
    if (gameMode === 'tutorial' && tutStage >= 0) { tutFail('tension'); return; }
    finish();
    return;
  }
  checkExtract();
  const mi = moonIn();
  if (mi > 0 && mi <= 2) log(`距报时 ${mi} 轮。`, 'warn');
  saveRun();
}

function finish() {
  S.busy = false;
  S.over = true;
  S.broken = true;             // v1.0：断弦也按 score ×0.4 结算零件
  const sc = scoreOf();
  const g = bankRun(sc.total, false);
  clearRun();
  S.phase = 'over';
  setBusy(true);
  showSheet('over', '断弦', `张力归零，弦绷断了。<br>终止于第 ${S.round} 轮 · 最深 ${S.maxDepth}<br>${scoreLine()}<br>带回 <b>${g}</b> 个零件`);
}

function checkExtract() {
  const c = cellAt(S.player.x, S.player.y);
  const can = c.extract && !S.busy && !S.over;
  document.getElementById('retreat').disabled = !can;
  if (can) {
    tutSay('extract');
    log(S.depth >= CFG.guardDepth ? '擒纵叉守着。打赢再拧。' : '到表冠了。拧开就走。', 'good');
  }
}

function nearestBy(pred, R) {
  const M = R || 16;
  let best = null, bp = null;
  for (let dx = -M; dx <= M; dx++) {
    for (let dy = -M; dy <= M; dy++) {
      const p = { x: S.player.x + dx, y: S.player.y + dy };
      if (!pred(p)) continue;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (best === null || d < best) { best = d; bp = p; }
    }
  }
  return best === null ? null : { dist: best, pos: bp };
}

