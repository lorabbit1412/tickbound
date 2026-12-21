// 七幕教程：数据 + 推进逻辑
// 每幕四步：展示 → 安全试用 → 小挑战 → 组合

let gameMode = 'menu';            // 'menu' | 'tutorial' | 'normal'
let tutStage = -1;
let tutTries = 0;
let tutSeen = {};
let talkQueue = [];
let talkDone = null;
const TUT_SEED = 20261207;
const MOON_NORMAL = CFG.moonEvery;

// ═════════ 九幕教程（v1.0 §12）：手工 ASCII 地图，零随机 ═════════
const TUT_RAW = [
  { id: 1, chapter: 'A', title: '上弦与改队列', map: ['@....x'], queueMax: 5, tension: 20, step: true, gate: { allow: ['RIGHT', 'RELEASE'], gateOnce: true }, checklist: [ { id: 'c1', t: '排一条，松手走一格' }, { id: 'c2', t: '用【撤销】退掉一条' }, { id: 'c3', t: '用【清空】清掉全部' }, { id: 'c4', t: '删掉中间那一条' }, { id: 'c5', t: '从第 3 条截断' }, { id: 'c6', t: '走到 x' } ],
    brief: '排刻位，松手才走。' },
  { id: 2, chapter: 'A', title: '上限与预算', map: ['#######','#@....#','#####.#','#####x#','#######'], queueMax: 3, tension: 10, step: true,
    brief: '刻位 3 个，张力 10。', on: { 'blocked:wall': { t: '扣了张力只走一部分，剩下作废，张力不退。', at: '#grid' }, 'queue:3': { t: '刻位满了。松手，再刻。', at: '#grid' } }, hint: { t: '右3 → 右3 → 下2。', fill: ['R','R','R'] } },
  { id: 3, chapter: 'B', title: '磨屑与转齿', map: ['#########','#..G...x#','#@......#','#.,G...x#','#########'], queueMax: 5, tension: 20, step: true,
    brief: '两条路，只有一格之差。', goalRC: [3, 7], on: { 'blocked:gear': { t: '齿隙没对上。', at: '#grid' }, 'step:sand': { t: '砂砾卡齿，多顶一拍。', at: '#grid' }, 'wait': { t: '等一拍，世界走一拍。', at: '#grid' } }, hint: { t: '走下路：下1 右4。', fill: ['D','R','R','R','R'] }, tileCfg: { '3,1': { gapInitial: 0 }, '3,3': { gapInitial: 0 } } },
  { id: 4, chapter: 'B', title: '等待的价格', map: ['#########','#@..T..C#','#.......#','#...M...#','#########'], queueMax: 5, tension: 24, step: true,
    brief: '闸门按轮开合。', tileCfg: { '4,1': { period: 2, offset: 3 } }, monsterCfg: { '4,3': { hp: 10, atk: 2 } } },
  { id: 5, chapter: 'B', title: '报时', map: ['#######','#@...x#','#######'], queueMax: 2, tension: 30, step: true, moonEvery: 2,
    brief: '刻位只有 2 个。', checklist: [{ id: 'c1', text: '挨一次报时' }, { id: 'c2', text: '看胜率颜色' }, { id: 'c3', text: '走到 x' }] },
  { id: 6, chapter: 'C', title: '免费的路', map: ['########','#@.~~..#','######v#','######x#','########'], queueMax: 4, tension: 12, step: true,
    brief: '只排两条右，看走多远。', wind: true, windDir: 'D', on: { 'step:ice': { t: '油面滑行，不花张力。', at: '#grid' }, 'step:wind': { t: '吹 1 格，也不花张力。', at: '#grid' }, 'wind': { t: '摆轮每 3 条扫一次。吹不动就停。', at: '#grid' } } },
  { id: 7, chapter: 'C', title: '白送与白扣', map: ['#########','#..R...x#','#@......#','#..B...x#','#########'], queueMax: 5, tension: 20, step: true,
    brief: '上路回摆，下路毛刺。' },
  { id: 8, chapter: 'D', title: '等待的回报', map: ['#########','#@.O.T.x#','#.......#','#########'], queueMax: 4, tension: 20, step: true,
    brief: '空齿会塌，闸门会关。', checklist: [{ id: 'c1', text: '踩上空齿' }, { id: 'c2', text: '离开，看它塌陷' }, { id: 'c3', text: '看轮数倒数' }, { id: 'c4', text: '穿闸到 x' }], tileCfg: { '5,1': { period: 2, offset: 3 } } },
  { id: 9, chapter: 'D', title: '看得见的才动', map: ['#########','#@......#','#..P....#','#.......#','#......C#','#########'], queueMax: 6, tension: 30, step: true,
    brief: '摆锤能算，巡游机能冻。', checklist: [{ id: 'c1', text: '看摆锤走固定路线' }, { id: 'c2', text: '走近右下角，看它开始动' }, { id: 'c3', text: '到表冠' }], monsterCfg: { '3,2': { hp: 14, atk: 3, path: [[3,2],[4,2],[5,2],[4,2]] }, '8,5': { hp: 10, atk: 2 } } },
  { id: 10, chapter: 'E', title: '拿不完', map: ['#########','#@a.b.c.#','#.......#','#d.e.f..#','#.......#','#g.h.i.x#','#########'], queueMax: 8, tension: 40, step: true,
    brief: '张力 40，物资 9 件。', goalRC: [5, 7] },
  { id: 11, chapter: 'E', title: '风险定价', map: ['#########','#@......#','#.#####.#','#.#G1G#.#','#.#####.#','#......x#','#########'], queueMax: 8, tension: 40, step: true,
    brief: '箱子里有淬火件。', goalRC: [5, 7], tileCfg: { '3,3': { gapInitial: 0 }, '5,3': { gapInitial: 2 } } },
  { id: 12, chapter: 'E', title: '收线', map: ['#########','#@..C...#','#.......#','#..a....#','#.......#','#.....K.#','#########'], queueMax: 6, tension: 26, step: true,
    brief: '走远，再走回来。', checklist: [{ id: 'c1', text: '走到远处，看最深上涨' }, { id: 'c2', text: '走回来，看最深不降' }, { id: 'c3', text: '站上浅表冠，拧开' }] },
  { id: 13, chapter: 'E', title: '校准', map: ['#######','#@...K#','#.....#','#..a..#','#######'], queueMax: 6, tension: 30, step: true, guardDepth: 4,
    brief: '深层表冠有守卫。' },
  { id: 14, chapter: 'E', title: '断弦', map: ['#########','#@.....x#','#.......#','#.......#','#########'], queueMax: 10, tension: 6, step: true,
    brief: '张力只有 6。' },
  { id: 15, chapter: 'F', title: '毕业局', map: ['###########','#@..,..a.C#','#.###.###.#','#.#.....#.#','#.#.###.#.#','#...#M#...#','#.###.###.#','#..e..~..x#','###########'], queueMax: 10, tension: 60, step: false, boxSize: 13,
    brief: '自己算一趟，收线回来。', wind: false, monsterCfg: { '5,5': { hp: 10, atk: 2 } } },
];
function tutStageFromAscii(def) {
  const lines = def.map;
  const h = lines.length, w = lines[0].length;
  const cx = Math.floor((w - 1) / 2), cy = Math.floor((h - 1) / 2);
  const st = {
    name: '第 ' + def.id + ' 幕 · ' + def.title,
    halfX: Math.max(cx, w - 1 - cx), halfY: Math.max(cy, h - 1 - cy),
    get half() { return Math.max(this.halfX, this.halfY); },
    walls: [], terrain: [], items: [],
    intro: def.brief ? [{ t: def.brief, at: '#grid' }] : [],
    on: {}, win: '', lose: '',
    stamina: def.tension, queueMax: def.queueMax, btnLabel: '下一步',
    noTension: false, wind: !!def.wind, windDir: def.windDir || null,
    step: !!def.step, boxSize: def.boxSize || 0, big: (def.boxSize || 0) > 9,
    moonEvery: def.moonEvery || 0, guardDepth: def.guardDepth || 0, gate: def.gate || null, hint: def.hint || null, checklist: def.checklist || null, id: def.id, checklist: def.checklist || null,
  };
  const WIND = { '>': 'R', '<': 'L', '^': 'U', 'v': 'D' };
  const usedMon = {};
  const LOW = { a:'atk', b:'hp', c:'crit', d:'dodge', e:'stamina', f:'cap', g:'freeze', h:'cloak', i:'bait' };
  const DIG = { '1':'atk', '2':'hp', '3':'crit', '4':'dodge', '5':'stamina', '6':'cap', '7':'freeze', '8':'cloak', '9':'bait' };
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const ch = lines[r][c];
      const x = c - cx, y = r - cy;
      if (ch === '#') { st.walls.push({ x, y }); continue; }
      if (ch === '@') { st.start = { x, y }; continue; }
      if (ch === 'x') { if (!st.goal) st.goal = { x, y }; continue; }
      if (ch === 'C' || ch === 'K') { if (!st.goal) { st.goal = { x, y }; st.extractAtGoal = true; } continue; }
      if (ch === ',') { st.terrain.push({ x, y, t: 'sand' }); continue; }
      if (ch === '~') { st.terrain.push({ x, y, t: 'ice' }); continue; }
      if (WIND[ch]) { st.terrain.push({ x, y, t: 'wind', dir: WIND[ch], len: 1 }); continue; }
      if (ch === 'T') { const tc = (def.tileCfg && def.tileCfg[c + ',' + r]) || {}; st.terrain.push({ x, y, t: 'tide', period: tc.period || 2, offset: tc.offset || 0 }); continue; }
      if (ch === 'G') { const tc = (def.tileCfg && def.tileCfg[c + ',' + r]) || {}; st.terrain.push({ x, y, t: 'gear', base: 1 << (tc.gapInitial || 0) }); continue; }
      if (ch === 'R') { st.terrain.push({ x, y, t: 'echo' }); continue; }
      if (ch === 'B') { st.terrain.push({ x, y, t: 'sticky' }); continue; }
      if (ch === 'O') { st.terrain.push({ x, y, t: 'empty' }); continue; }
      if (ch === 'M') { usedMon[c + ',' + r] = 1; const mc = (def.monsterCfg && def.monsterCfg[c + ',' + r]) || null; st.monster = { x, y, kind: 'chase', stats: mc ? { hp: mc.hp, atk: mc.atk, crit: 0, dodge: 0 } : null }; continue; }
      if (ch === 'P') { usedMon[c + ',' + r] = 1; const mc = (def.monsterCfg && def.monsterCfg[c + ',' + r]) || null; st.monster = { x, y, kind: 'patrol', path: mc && mc.path ? mc.path.map(a => ({ x: a[0] - cx, y: a[1] - cy })) : null, stats: mc ? { hp: mc.hp, atk: mc.atk, crit: 0, dodge: 0 } : null }; continue; }
      if (LOW[ch]) { st.items.push({ x, y, kind: LOW[ch], rich: false }); continue; }
      if (DIG[ch]) { st.items.push({ x, y, kind: DIG[ch], rich: true }); continue; }
      if (ch === '*') {
        const kind = (def.itemMap && def.itemMap[c + ',' + r]) || 'atk';
        st.items.push({ x, y, kind, rich: false });
        continue;
      }
    }
  }
  // monsterCfg 里没在地图字符上出现的怪 → 追加怪（v3.0 幕9 右下角的巡游机）
  st.extraMonsters = [];
  for (const k of Object.keys(def.monsterCfg || {})) {
    if (usedMon[k]) continue;
    const mc = def.monsterCfg[k];
    const ab = k.split(',').map(Number);
    const mx2 = ab[0] - cx, my2 = ab[1] - cy;
    if (mc.type === 'pendulum') st.extraMonsters.push({ x: mx2, y: my2, kind: 'patrol', path: mc.path ? mc.path.map(a => ({ x: a[0] - cx, y: a[1] - cy })) : null, stats: { hp: mc.hp, atk: mc.atk, crit: 0, dodge: 0 } });
    else st.extraMonsters.push({ x: mx2, y: my2, kind: 'chase', stats: { hp: mc.hp, atk: mc.atk, crit: 0, dodge: 0 } });
  }
  if (def.goalRC) st.goal = { x: def.goalRC[1] - cx, y: def.goalRC[0] - cy };
  if (def.on) Object.assign(st.on, def.on);
  return st;
}

const TUT_STAGES = TUT_RAW.map(tutStageFromAscii);

const TUT_STORY = [];


let coachHlEl = null;
function coachSay(text, at) {
  if (!document.body || typeof document.body.appendChild !== 'function') return false;
  let cc = document.getElementById('coachcard');
  if (!cc) {
    cc = document.createElement('div'); cc.id = 'coachcard';
    cc.innerHTML = '<div class="cc-k">提示</div><div class="cc-t"></div><div class="cc-b"><button id="cc-ok">知道了</button></div>';
    document.body.appendChild(cc);
  }
  const t = cc.querySelector('.cc-t');
  if (t) t.textContent = text;
  cc.classList.add('show');
  // 挖洞高亮：把上一个目标撤掉，给新目标加 .coach-target（其余区域被压暗）
  if (coachHlEl && coachHlEl.classList) coachHlEl.classList.remove('coach-target');
  coachHlEl = null;
  if (at && typeof talkTarget === 'function') { const tg = talkTarget(at); if (tg && tg.classList) { coachHlEl = tg; tg.classList.add('coach-target'); } }
  // 卡片贴着目标元素摆：优先在目标下方，放不下就翻到上方；拿不到尺寸就回到底部抽屉
  if (coachHlEl && typeof coachHlEl.getBoundingClientRect === 'function') {
    const r = coachHlEl.getBoundingClientRect();
    if (r && (r.width || r.height)) {
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 960;
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 640;
      const cw = Math.min(560, vw * 0.92);
      const ch = cc.offsetHeight || 120;
      const left = Math.min(Math.max(8, r.left + r.width / 2 - cw / 2), Math.max(8, vw - cw - 8));
      let top = r.bottom + 12;
      if (top + ch > vh - 8) top = Math.max(8, r.top - ch - 12);
      cc.style.left = left + 'px'; cc.style.top = top + 'px'; cc.style.bottom = 'auto'; cc.style.transform = 'none';
    }
  } else { cc.style.left = '50%'; cc.style.top = 'auto'; cc.style.bottom = '16vh'; cc.style.transform = 'translateX(-50%)'; }
  // 卡片开着 = 先停一下：锁住输入，点「知道了」才交还操作权
  if (typeof S !== 'undefined' && S) { S.busy = true; if (typeof setBusy === 'function') setBusy(true); }
  const ok = document.getElementById('cc-ok');
  if (ok) ok.onclick = () => {
    cc.classList.remove('show');
    if (coachHlEl && coachHlEl.classList) coachHlEl.classList.remove('coach-target');
    coachHlEl = null;
    if (typeof pointTalkAt === 'function') pointTalkAt(null);
    if (typeof S !== 'undefined' && S && !S.over && talkQueue.length === 0) { S.busy = false; if (typeof setBusy === 'function') setBusy(false); if (typeof updateHud === 'function') updateHud(); if (typeof render === 'function') render(); }
  };
  pointTalkAt(at || null);
  return true;
}

function say(text, at) {
  if (gameMode === 'tutorial' && coachSay(text, at)) return;
  const el = document.getElementById('say');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  // v3.0 事件卡（轻量版）：教程里的提示停得更久、带「提示」标记，让玩家读完
  const coach = gameMode === 'tutorial';
  el.classList.toggle('coach', coach);
  pointTalkAt(at || null);
  clearTimeout(say._t);
  say._t = setTimeout(() => { el.classList.remove('show'); el.classList.remove('coach'); pointTalkAt(null); }, coach ? 9000 : 3600);
}

function card(sym, title, detail) {
  const el = document.getElementById('card');
  if (!el) return;
  el.innerHTML = `<div><span class="sym">${sym}</span><b>${title}</b></div><div>${detail}</div>`;
  el.classList.add('show');
  clearTimeout(card._t);
  card._t = setTimeout(() => el.classList.remove('show'), 4600);
  el.onclick = () => el.classList.remove('show');
}

function tutCard(id, sym, title, detail) {
  if (gameMode !== 'normal') return;         // 只在正式游玩里弹卡，避免和师傅抢屏幕
  tutSeen[id] = true;
  card(sym, title, detail);
}

// ── 对话 ──
// 台词可以是字符串，也可以是 { t: '话', at: '#某个元素' }——带 at 的会在气泡边缘长出箭头指过去
let talkLabel = '继续';

function talk(lines, done, label) {
  talkQueue = lines.slice();
  talkDone = done || null;
  talkLabel = label || '继续';
  const lb = document.getElementById('talk-next');
  if (lb) lb.textContent = talkLabel + ' ▸';
  if (S) { S.busy = true; }
  setBusy(true);
  nextTalk();
}

let talkAt = null;                 // 当前这句高亮哪个元素
let talkHlEl = null;               // 正在高亮的那个元素
let talkHlEl2 = null;              // 第二个同时高亮的元素

// at 支持三种写法：'#选择器'、'cell'（玩家脚下这格）、{ cell: {x, y} }
function talkTarget(sel) {
  if (!sel) return null;
  if (typeof sel === 'string' && sel !== 'cell') return document.querySelector(sel);
  const p = sel === 'cell' ? S.player : sel.cell;
  if (!p) return null;
  const o = boxOrigin(), n = CFG.boxSize;
  return cells[(p.y - o.y) * n + (p.x - o.x)] || null;
}

// 换句/收面板时都要先清掉上一句的高亮
function pointTalkAt(sel) {
  talkAt = sel || null;
  if (talkHlEl) { talkHlEl.classList.remove('talk-hl'); talkHlEl = null; }
  if (talkHlEl2) { talkHlEl2.classList.remove('talk-hl'); talkHlEl2 = null; }
  if (!sel) return;
  // at 可以写成数组，同时点亮两个地方
  const list = Array.isArray(sel) ? sel : [sel];
  const els = list.map(talkTarget).filter(Boolean);
  if (els[0]) { els[0].classList.add('talk-hl'); talkHlEl = els[0]; }
  if (els[1]) { els[1].classList.add('talk-hl'); talkHlEl2 = els[1]; }
}

function nextTalk() {
  const panel = document.getElementById('talk');
  const body = document.getElementById('talk-text');
  const btn = document.getElementById('talk-next');
  if (!talkQueue.length) {
    panel.classList.remove('show');
    pointTalkAt(null);
    const d = talkDone;
    talkDone = null;
    if (d) d();
    return;
  }
  const line = talkQueue.shift();
  body.textContent = typeof line === 'string' ? line : line.t;
  // 指定了文案就一路用它（例如第一幕的「下一步」），没指定才走默认的「继续 / 好」
  btn.textContent = (talkLabel && talkLabel !== '继续')
    ? (talkLabel + ' ▸')
    : (talkQueue.length ? '继续 ▸' : '好');
  panel.classList.add('show');
  pointTalkAt(typeof line === 'string' ? null : line.at);
}

// ── 幕的推进 ──
// 第零幕 · 剧情：不教操作，只交代"你从哪儿来、手里是什么"


const TUT_EFFECT = {
  atk:     ['攻', '硬齿', '攻击 +1（淬火件 +2）。齿硬了，咬得住。'],
  hp:      ['韧', '缓冲簧', '生命 +6（淬火件 +12）。撞击先由簧吃掉。'],
  crit:    ['锐', '锋口', '暴击 +6%（淬火件 +12%）。尖口容易崩断对方的齿。'],
  dodge:   ['迅', '润滑油', '踩上油面不打滑，当普通钢面走。'],
  stamina: ['体', '上弦器', '张力 +18（淬火件 +30）。现场补一段弦。'],
  cap:     ['囊', '备用发条', '张力上限 +15 并回 15（淬火件 +30 / +30）。多盘一根。'],
  freeze:  ['定', '棘爪', '毛刺与空齿对你无效。棘爪一卡，轮就不转。'],
  cloak:   ['隐', '消音毡', '巡游机的感知从 4 格降到 2 格。垫了毡，齿轮不响。'],
  bait:    ['饵', '反向齿', '免疫摆轮风与风口。反齿一咬，风就推不动。'],
};

const TUT_TERRAIN = {
  gear:  ['转', '转齿', '紫底绿边。齿盘只往一个方向转。每齿拍转 90°，齿隙朝向本格才能过。'],
  tide:  ['闸', '定时闸', '蓝色闸口。擒纵叉抬一下放行，落一下锁死。每 2~3 轮开合一次。'],
  ice:   ['·', '油面', '深蓝油光。打滑时停不住，只能顺着滑。滑至无法前进，不推世界时钟。'],
  wind:  ['风', '风口', '淡青气浪。摆轮每三拍扫一次。被吹开 1~8 格，不推世界时钟。'],
  echo:  ['回', '回摆', '暗紫螺旋。发条回弹，把最近两个刻位又放一遍。踩上重复最近两条指令。'],
  sticky:['刺', '毛刺', '土黄毛边。毛刺挂住爪，第一次只压弯。两条同向指令才脱得开。'],
};

// v3.0 门控：仅幕1 的前两条指令只放行「右」；其余方向提示「这一幕先不用它」
const TUT_GATE_NAME = { R: 'RIGHT', L: 'LEFT', U: 'UP', D: 'DOWN', W: 'WAIT' };
function tutGateBlock(cmd) {
  if (gameMode !== 'tutorial' || tutStage < 0) return false;
  const st = TUT_STAGES[tutStage];
  if (!st.gate || !st.gate.gateOnce) return false;
  if (S.queue.length >= 2) return false;
  if ((st.gate.allow || []).includes(TUT_GATE_NAME[cmd])) return false;
  say('这一幕先不用它', '#dpad');
  return true;
}

function setMode(m) { gameMode = m; }
function setTutStage(i) { tutStage = i; }   // 测试用：不定场景、不说话


// 预览入口：地址栏带 #幕3 直接从第三幕开始（验证弹窗用）
if (typeof location !== 'undefined' && /^#(幕3|act3)$/.test(decodeURIComponent(location.hash))) {
  setTimeout(() => {
    try {
      gameMode = 'tutorial';
      tutStage = 2;
      newRun(TUT_SEED);
      S.busy = true;
      setBusy(true);
      render();
      beginStage(2);
    } catch (e) { console.error('直进第三幕失败：', e); }
  }, 250);
}

// 关卡数据加载即校验：出错必须带幕名与字段名
function validateStages() {
  const errs = [];
  TUT_STAGES.forEach((st, i) => {
    const name = (st && st.name) || ('第 ' + (i + 1) + ' 幕');
    if (!st || typeof st !== 'object') { errs.push(name + '：整幕不是对象'); return; }
    if (typeof st.name !== 'string' || !st.name) errs.push(name + '：缺 name');
    if (!st.goal || typeof st.goal.x !== 'number' || typeof st.goal.y !== 'number') errs.push(name + '：goal 不是坐标');
    if (st.start && (typeof st.start.x !== 'number' || typeof st.start.y !== 'number')) errs.push(name + '：start 不是坐标');
    if (!Array.isArray(st.intro)) errs.push(name + '：intro 必须是数组');
    else st.intro.forEach((l, j) => {
      if (!l || typeof l.t !== 'string' || !l.t) errs.push(name + '：intro[' + j + '] 缺 t');
      else if (!l.at) errs.push(name + '：intro[' + j + '] 缺 at');
    });
    const on = st.on || {};
    Object.keys(on).forEach(k => {
      const l = on[k];
      if (!l || typeof l.t !== 'string' || !l.t) errs.push(name + '：on.' + k + ' 缺 t');
    });
    (st.afterWin || []).forEach((l, j) => {
      if (!l || typeof l.t !== 'string') errs.push(name + '：afterWin[' + j + '] 缺 t');
    });
    if (typeof st.win !== 'string' || typeof st.lose !== 'string') errs.push(name + '：缺 win 或 lose');
    if (!(st.stamina > 0)) errs.push(name + '：stamina 必须是正数');
  });
  if (errs.length) throw new Error('关卡数据有误：\n' + errs.join('\n'));
  return TUT_STAGES.length;
}
validateStages();

function startTutorial() {
  gameMode = 'tutorial';
  tutStage = -1;
  newRun(TUT_SEED);
  S.busy = true;
  setBusy(true);
  render();
  talk(TUT_STORY, () => beginStage(0));
}

function beginStage(i) {
  tutStage = i;
  tutTries = 0;
  tutLowWarned = false;
  const st = TUT_STAGES[i];
  CFG.moonEvery = st.moonEvery || MOON_NORMAL;
  CFG.guardDepth = st.guardDepth || 60;   // 幕13 教程阈值 4，其余 60
  newRun(TUT_SEED + i * 17);
  if (st.queueMax) S.rope = st.queueMax;
  CFG.boxSize = st.big ? st.boxSize : 9;   // 毕业局用 13×13 整盘可见；其余 9×9
  if (typeof ensureBoardSize === 'function') ensureBoardSize(CFG.boxSize);
  if (st.stamina) { S.staminaMax = st.stamina; S.stamina = st.stamina; }
  if (st.hp) S.hp = st.hp;
  if (document.body && document.body.classList) document.body.classList.toggle('no-tension', !!st.noTension);
  S.queue = [];            // 上一幕没走完的刻位不许带进来
  S.stepInRound = 0;       // 齿拍归零，门口从基位开始
  S.cmdInRound = 0;
  if (st.start) {
    S.player = { x: st.start.x, y: st.start.y };
    S.collapsed.clear();
    S.collapsed.set(key(S.player), S.round);
    S.ox = st.start.x; S.oy = st.start.y;   // v3.0：教程里深度原点是出生点 @
    S.depth = depthOf(S.player.x, S.player.y); S.maxDepth = 0;
  }
  if (st.monster) {
    const m = st.monster;
    const chase = m.kind === 'chase';
    S.monsters.push({
      id: 'tut0', kind: chase ? 'chase' : 'patrol',
      pos: { x: m.x, y: m.y },
      path: chase ? [{ x: m.x, y: m.y }]
        : (m.path && m.path.length ? m.path : [{ x: m.x, y: m.y }, { x: m.x, y: m.y + 1 }, { x: m.x, y: m.y + 2 },
           { x: m.x, y: m.y + 1 }]),
      idx: 0, base: 1, chaseLeft: 0,
      fixed: m.stats || null,
    });
  }

  for (let mi = 0; mi < (st.extraMonsters || []).length; mi++) {
    const m = st.extraMonsters[mi];
    const chase = m.kind === 'chase';
    S.monsters.push({
      id: 'tut' + (mi + 1), kind: chase ? 'chase' : 'patrol',
      pos: { x: m.x, y: m.y },
      path: chase ? [{ x: m.x, y: m.y }] : (m.path && m.path.length ? m.path : [{ x: m.x, y: m.y }]),
      idx: 0, base: 1, chaseLeft: 0, fixed: m.stats || null,
    });
  }

  // 教程里棋盘中心固定：13×13 视野对准 (0,0)，9×9 机房整个落在框里
  S.boxAnchor = { x: 0, y: 0 };
  const mid = Math.floor((CFG.boxSize - 1) / 2);
  S.boxOff = { x: mid, y: mid };
  render();
  document.getElementById('tuthint').classList.add('show');
  log(st.name, 'warn');
  const give = () => {
    S.busy = false; setBusy(false); render();
    // v3.0 兜底：发呆 12 秒给一句轻提示（每幕只发一次，不打断操作）
    if (tutIdleTimer) clearTimeout(tutIdleTimer);
    tutIdleTimer = setTimeout(() => {
      if (gameMode === 'tutorial' && tutStage === i && S && !S.busy && !S.over && !S.queue.length) say('需要提示吗？', '#grid');
    }, 12000);
    if (tutIdleTimer && tutIdleTimer.unref) tutIdleTimer.unref();
  };
  const playDemo = () => {
    const fn = st.demo === 'hand' ? 'showHandDemo' : 'showDoorDemo';
    try {
      if (typeof window[fn] === 'function') { window[fn](give); return true; }
      // 兼容：直接调用全局函数
      if (fn === 'showHandDemo' && typeof showHandDemo === 'function') { showHandDemo(give); return true; }
      if (fn === 'showDoorDemo' && typeof showDoorDemo === 'function') { showDoorDemo(give); return true; }
      console.warn('演示窗没加载，跳过演示');
    } catch (e) {
      console.warn('演示窗出错，跳过演示：', e);
    }
    return false;
  };

  // 开场没有台词 = 一进来就放演示
  if (st.demo && !(st.intro || []).length) {
    if (playDemo()) return;
    give();
    return;
  }

  tutCheckRender();
  talk(st.intro || [], () => {
    if (st.demo) { if (playDemo()) return; }
    give();
  }, st.btnLabel);
}

// 事件触发的八音盒：玩家撞上/踩到/按下才说，一句只说一次
let tutIdleTimer = null;
const tutSaid = {};
const tutChecked = {};
let tutCheckEl = null;
function tutCheckRender() {
  const st = TUT_STAGES[tutStage];
  if (!st || !st.checklist) { if (tutCheckEl) tutCheckEl.style.display = 'none'; return; }
  if (!tutCheckEl) {
    if (!document.body || typeof document.body.appendChild !== 'function') return;
    tutCheckEl = document.createElement('div');
    tutCheckEl.id = 'tutcheck';
    tutCheckEl.style.cssText = 'position:fixed;left:12px;top:70px;z-index:30;background:rgba(16,20,26,.88);border:1px solid rgba(255,214,90,.45);border-radius:10px;padding:8px 12px;font-size:13px;line-height:1.7;color:#e8e2d0;pointer-events:none';
    document.body.appendChild(tutCheckEl);
  }
  tutCheckEl.style.display = 'block';
  tutCheckEl.innerHTML = '<b style="color:#ffd65a">目标清单</b><br>' + st.checklist.map(it => (tutChecked[tutStage + ':' + it.id] ? '☑ ' : '☐ ') + it.t).join('<br>');
}
function tutCheckEvent(name) {
  if (gameMode !== 'tutorial' || tutStage < 0) return;
  const st = TUT_STAGES[tutStage];
  if (!st) return;
  const map = {
    chime: { 5: 'c1' }, chime2: { 5: 'c2' }, emptyIn: { 8: 'c1' }, emptyOut: { 8: 'c2' }, emptyTick: { 8: 'c3' },
    deepNew: { 12: 'c1' }, deepBack: { 12: 'c2' }, patrolMove: { 9: 'c1' }, chaseSeen: { 9: 'c2' },
  };
  const id = map[name] && map[name][st.id];
  if (id) tutCheckTick(id);
}
function tutCheckTick(id) {
  if (gameMode !== 'tutorial' || tutStage < 0) return;
  const st = TUT_STAGES[tutStage];
  if (!st || !st.checklist || !st.checklist.some(it => it.id === id)) return;
  const k = tutStage + ':' + id;
  if (tutChecked[k]) return;
  tutChecked[k] = true;
  tutCheckRender();
  // 幕1：清单全勾 → 弹一句「松手前不花张力」
  if (st.gate && !tutSaid['free:' + tutStage] && st.checklist.every(it => tutChecked[tutStage + ':' + it.id])) { tutSaid['free:' + tutStage] = true; say('队列随便改，松手前不花张力。', '#queue'); }
}
let tutLowWarned = false;
function tutSay(k) {
  if (gameMode !== 'tutorial' || tutStage < 0) return;
  const st = TUT_STAGES[tutStage];
  const line = st.on && st.on[k];
  if (!line) return;
  const id = tutStage + ':' + k;
  if (tutSaid[id]) return;
  tutSaid[id] = true;
  say(typeof line === 'string' ? line : line.t, typeof line === 'string' ? null : line.at);
}

// 走到目标格 = 这一幕过关；但张力已经见底的话，走上去也不算数
function tutAfterMove() {
  if (gameMode !== 'tutorial' || tutStage < 0) return;
  if (talkQueue.length) return;
  const st = TUT_STAGES[tutStage];
  if (S.stamina <= 0) return;
  if (st.extractAtGoal) return;   // 表冠得自己拧，站上去不算完
  if (S.player.x === st.goal.x && S.player.y === st.goal.y) { tutCheckTick('c6'); tutWin(); }
}

function tutWin() {
  const st = TUT_STAGES[tutStage];
  if (st.checklist && st.checklist.length) tutCheckTick(st.checklist[st.checklist.length - 1].id);
  const lines = [st.win, ...(st.afterWin || [])].filter(t => typeof t === 'string' && t.trim());
  // v3.0 结算补充：幕7 对照两条路；幕10 三类分组计数
  if (st.id === 7) lines.push('上路：3条指令，走4格，4齿拍', '下路：5条指令，走3格，5齿拍');
  if (st.id === 10) { const c = S.catPicks || { fight: 0, supply: 0, immune: 0 }; lines.push('三类：战斗 ' + c.fight + ' / 续航 ' + c.supply + ' / 免地形 ' + c.immune + '。'); }
  const go = () => {
    if (tutStage >= TUT_STAGES.length - 1) finishTutorial();
    else beginStage(tutStage + 1);
  };
  if (!lines.length) { go(); return; }      // 没台词直接进下一幕
  talk(lines, go, st.btnLabel);
}

function tutFail(reason) {
  if (gameMode !== 'tutorial' || tutStage < 0) return;
  if (talkQueue.length) return;
  tutTries++;
  const st = TUT_STAGES[tutStage];
  // v3.0：撞墙 / 闸门 / 齿隙 只是本轮作废，不重开本幕。幕3 的齿隙被挡例外——软重置回起点做 A/B 对照
  if (reason && reason !== 'tension') {
    if (st.id === 3 && reason === 'gear') beginStage(tutStage);
    return;
  }
  if (st.noTension) return;      // 无张力幕：撞了就撞了，本轮作废但不重开
  // 幕 14：故意断弦 → 演示「只在两轮之间存档」（纯 UI 演示，不真写盘）
  if (st.id === 14) {
    if (tutSaid['t14done']) { beginStage(tutStage); return; }
    tutSaid['t14done'] = true;
    S.over = true; setBusy(true);
    talk([
      { t: '这就是断弦。物资全失。', at: '#grid' },
      { t: '假装你现在关掉了游戏。', at: '#grid' },
      { t: '只在两轮之间存档。', at: '#grid' },
    ], () => { S.over = false; tutWin(); }, '下一步');
    return;
  }
  // 同幕失败 2 次：给参考排法，按钮「填入队列」（只填，不自动松手）
  if (st.hint && tutTries >= 2) {
    talk([{ t: st.hint.t, at: '#queue' }], () => { S.queue = st.hint.fill.slice(); S.busy = false; setBusy(false); updateHud(); render(); }, '填入队列');
    return;
  }
  const lines = [st.lose].filter(x => typeof x === 'string' && x.trim());
  if (!lines.length) { beginStage(tutStage); return; }   // 没写失败台词就直接重来
  talk(lines, () => beginStage(tutStage), st.btnLabel);
}

function finishTutorial() {
  gameMode = 'normal';
  CFG.moonEvery = MOON_NORMAL;
  CFG.guardDepth = 60;
  CFG.boxSize = 9;
  if (typeof ensureBoardSize === 'function') ensureBoardSize(9);
  startRun('normal');
  document.getElementById('tutdone').classList.add('show');
}

// 教程地图：只有当前这一幕那间小机房，外面全黑
function tutCell(x, y) {
  if (gameMode !== 'tutorial' || tutStage < 0) return null;
  const st = TUT_STAGES[tutStage];
  const P = extra => Object.assign({
    terrain: 'plain', obstacle: false, tideSealed: false, iceStall: 0,
    windDir: null, extract: false, biome: 'plain', item: null,
  }, extra || {});
  const W = () => P({ terrain: 'obstacle', obstacle: true });
  // 机房可以是长方形的：halfX / halfY 不写就退回 half（正方形）
  if (Math.abs(x) > (st.halfX || st.half) || Math.abs(y) > (st.halfY || st.half)) return W();
  if ((st.walls || []).some(w => w.x === x && w.y === y)) return W();
  const t = (st.terrain || []).find(c => c.x === x && c.y === y);
  if (t) {
    if (t.t === 'gear') return P({ terrain: 'gear' });
    if (t.t === 'tide') {
      const per = t.period || 2, off = t.offset || 0;
      const sealed = Math.floor((S.round - 1 + off) / per) % 2 === 1;
      return P({ terrain: 'tide', tideSealed: sealed, obstacle: sealed });
    }
    if (t.t === 'sand') return P({ terrain: 'sand', biome: 'sand' });
    if (t.t === 'ice') return P({ terrain: 'ice', iceStall: 2 });
    if (t.t === 'wind') return P({ terrain: 'wind', windDir: t.dir || 'U', pushLen: t.len || 1 });
    return P({ terrain: t.t });
  }
  const it = (st.items || []).find(o => o.x === x && o.y === y);
  if (x === st.goal.x && y === st.goal.y) {
    const extra = { goal: true };
    if (st.itemAtGoal) extra.item = { kind: st.itemAtGoal.kind, rich: !!st.itemAtGoal.rich };
    if (st.extractAtGoal) extra.extract = true;
    if (it) extra.item = { kind: it.kind, rich: !!it.rich };
    return P(extra);
  }
  if (it) return P({ item: { kind: it.kind, rich: !!it.rich } });
  return P();
}

// 教程优先取教程格，其余落到世界生成
function cellAt(x, y) {
  if (gameMode === 'tutorial') {
    const t = tutCell(x, y);
    if (t) return t;
  }

  // 出生区：3×3 空地 + 四个方向各留一格出口，免得一开局被墙围死
  const ax = Math.abs(x), ay = Math.abs(y);
  if ((ax <= 1 && ay <= 1) || (ax === 2 && ay === 0) || (ay === 2 && ax === 0)) {
    return { terrain:'plain', obstacle:false, tideSealed:false, iceStall:0, windDir:null, extract:false, biome:'plain', item:null };
  }
  const room = roomAt(x, y);
  if (room) {
    if (room.type === 'wall') {
      return { terrain:'obstacle', obstacle:true, tideSealed:false, iceStall:0, windDir:null, extract:false, biome:'plain', item:null, room:true };
    }
    if (room.type === 'door') {
      return { terrain:'gear', obstacle:false, tideSealed:false, iceStall:0, windDir:null, extract:false, biome:'plain', item:null, room:true };
    }
    if (room.type === 'outside') {
      return { terrain:'plain', obstacle:false, tideSealed:false, iceStall:0, windDir:null, extract:false, biome:'plain', item:null, room:false };
    }

    // 房间里的战利品一律是升级版，且必定有一件
    const item = room.treasure
      ? { kind: rawItemType(x, y), rich: true }
      : null;
    return { terrain:'plain', obstacle:false, tideSealed:false, iceStall:0, windDir:null, extract:false, biome:'plain', item, room:true };
  }
  const r = h2(x, y, S.seed);
  const biome = biomeOf(x, y);
  let terrain = 'plain';
  if (wallBand(x, y)) {
    terrain = 'obstacle';
  } else {
    // 油面一块就能把人滑很远，所以密度压到沙地/风口的零头
    const thr = biome === 'sand' ? 0.70 : biome === 'ice' ? 0.12 : biome === 'wind' ? 0.40 : 0;
    if (biome !== 'plain' && r < thr) terrain = biome;
    else {
      const kx = Math.floor(x / 3), ky = Math.floor(y / 3);
      if (h2(kx, ky, S.seed + 67) < 0.22 && h2(x, y, S.seed + 71) < 0.55) terrain = 'sand';
    }
  }
  if (terrain !== 'obstacle') {
    if (terrain === 'plain' && h2(x, y, S.seed + 74) < 0.024) terrain = 'gear';
    else if (terrain === 'plain' && h2(x, y, S.seed + 47) < 0.030) terrain = 'tide';
    else if (terrain === 'plain' && h2(x, y, S.seed + 77) < 0.030) terrain = 'echo';
    else if (terrain === 'plain' && h2(x, y, S.seed + 79) < 0.028) terrain = 'sticky';
    else if (terrain === 'plain' && h2(x, y, S.seed + 81) < 0.022) terrain = 'empty';   // v1.0 空齿独立地块
  }
  const depth = depthOf(x, y);
  const special = terrain === 'tide' || terrain === 'gear' || terrain === 'empty';
  let extract = false;
  if (terrain !== 'obstacle' && !special && depth >= 4) {
    const dens = depth < 40 ? CFG.extractShallow : CFG.extractDeep;
    if (h2(x, y, S.seed + 13) < dens) extract = true;
  }
  const tideSealed = terrain === 'tide' && (() => {
    const p = 2 + Math.floor(h2(x, y, S.seed + 53) * 2);
    const ph = Math.floor(h2(x, y, S.seed + 57) * p * 2);
    return Math.floor((S.round + ph) / p) % 2 === 1;
  })();
  let item = null;

  // 奖励只长在平地或沙地上，绝不出现在传送门/潮汐/旋转门/回声/粘地/冰面/风区
  if ((terrain === 'plain' || terrain === 'sand') && !extract) item = itemAt(x, y);
  return {
    terrain,
    obstacle: terrain === 'obstacle' || tideSealed,
    tideSealed,
    iceStall: terrain === 'ice' ? 1 + Math.floor(h2(x, y, S.seed + 7) * 3) : 0,
    windDir: terrain === 'wind' ? windDirOf(x, y) : null,
    extract, biome, item, room: false,
  };
}
