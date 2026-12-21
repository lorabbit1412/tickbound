// 转齿教学演示窗：两页循环动画。
// 节奏必须和游戏一致：角色先走一格 → 世界走拍 → 门才转一格 → 角色再走。
// 门的转角完全按游戏里的 rotMask 算（基位朝下，每拍顺时针 90°）。

const DOOR_BASE_ANGLE = 180;          // 门缝初始朝下（D），和 rotMask 的基位一致
const DOOR_DIR_NAME = { U: '上', R: '右', D: '下', L: '左' };

let doorPage = 1;
let doorSeq = 0;
let doorOnDone = null;

// 走了 k 拍之后门的转角：上→右→下→左 循环，每拍 90°
// 注意：这里故意不取模。270° 的下一格要显示成 360°，
// 否则 CSS 会从 270 直接插值回 0，看起来是逆时针倒转 270°。
function doorAngleAfter(ticks) {
  return DOOR_BASE_ANGLE + ticks * 90;
}

function doorGapDir(angle) {
  const a = ((angle % 360) + 360) % 360;
  if (a === 0) return 'U';
  if (a === 90) return 'R';
  if (a === 180) return 'D';
  return 'L';
}

function doorSetPlayer(i) {
  const el = document.getElementById('dplayer');
  const cs = 64, gap = 8;
  if (el) el.style.left = (i * (cs + gap) + cs / 2 - 9) + 'px';
}

function doorSetNotch(angle, hot, instant) {
  const n = document.getElementById('dnotch');
  if (!n) return;
  if (instant) {
    const prev = n.style.transition;
    n.style.transition = 'none';
    n.style.transform = 'rotate(' + angle + 'deg)';
    if (typeof n.offsetWidth === 'number') void n.offsetWidth;   // 强制重排，让跳变立即生效
    n.style.transition = prev || '';
  } else {
    n.style.transform = 'rotate(' + angle + 'deg)';
  }
  n.classList.toggle('hot', !!hot);
}

function doorSetSand(on) {
  const c = document.getElementById('dc1');
  if (c) c.classList.toggle('sand', !!on);
}

function doorLog(t) {
  const el = document.getElementById('door-log');
  if (el) el.textContent = t;
}

function doorFlash(state) {
  const g = document.getElementById('dc2');
  if (!g) return;
  g.classList.remove('ok', 'no');
  if (state) g.classList.add(state);
}

const doorSleep = (ms) => new Promise(r => setTimeout(r, ms));

async function doorPlay(page) {
  const my = ++doorSeq;
  const alive = () => my === doorSeq && document.getElementById('door').classList.contains('show');

  // ① 复位：角色回到最左边，门缝朝下
  doorSetPlayer(0);
  doorSetNotch(DOOR_BASE_ANGLE, false, true);
  doorSetSand(false);
  doorFlash(null);
  doorLog('游丝在最左边。');
  await doorSleep(900);
  if (!alive()) return;

  // ② 第一步：角色先走一格（走完停一下让玩家看清）
  if (page === 2) doorSetSand(true);
  await doorSleep(200);
  doorSetPlayer(1);
  doorLog(page === 2 ? '走一格，踩上磨屑。' : '走一格。');
  await doorSleep(760);
  if (!alive()) return;

  // ③ 这一步走完，世界才走拍，门跟着转
  const ticks = page === 2 ? 2 : 1;
  let angle = DOOR_BASE_ANGLE;
  for (let t = 0; t < ticks; t++) {
    angle = doorAngleAfter(t + 1);
    doorSetNotch(angle, true);
    doorLog(ticks === 2 ? ('磨屑让世界多走一拍，门转第 ' + (t + 1) + ' 格。') : '门跟着转一格。');
    await doorSleep(520);
    if (!alive()) return;
  }
  const gap = doorGapDir(angle);
  doorLog('门转完，门缝朝' + DOOR_DIR_NAME[gap] + '。');
  await doorSleep(620);
  if (!alive()) return;

  // ④ 第二步：朝门走
  if (gap === 'L') {
    doorSetPlayer(2);
    doorFlash('ok');
    doorLog('门缝朝左，正好走进去。');
  } else {
    doorFlash('no');
    doorLog('门缝朝' + DOOR_DIR_NAME[gap] + '，进不去。');
  }
  await doorSleep(1900);
  if (!alive()) return;
  doorPlay(doorPage);
}

function doorRefresh() {
  document.getElementById('door-pages').textContent = '第 ' + doorPage + ' / 2 页';
  document.getElementById('door-tip').textContent = doorPage === 2 ? '磨屑一步，轮系多走一拍。' : '看它走，再看它转。';
  document.getElementById('door-tip').classList.toggle('warn', doorPage === 2);
  document.getElementById('door-prev').disabled = doorPage === 1;
  document.getElementById('door-next').style.display = doorPage === 1 ? '' : 'none';
  document.getElementById('door-ok').style.display = doorPage === 2 ? '' : 'none';
  doorPlay(doorPage);
}

function showDoorDemo(onDone) {
  doorPage = 1;
  doorOnDone = onDone || null;
  // 先把弹窗亮出来再放动画，顺序反了动画会以为弹窗没开
  document.getElementById('door').classList.add('show');
  doorRefresh();
}

function doorClose() {
  doorSeq++;
  document.getElementById('door').classList.remove('show');
  if (doorOnDone) { const f = doorOnDone; doorOnDone = null; f(); }
}

if (typeof document !== 'undefined' && document.getElementById) {
  const prev = document.getElementById('door-prev');
  const next = document.getElementById('door-next');
  const ok = document.getElementById('door-ok');
  if (next) next.addEventListener('click', () => { doorPage = 2; doorRefresh(); });
  if (prev) prev.addEventListener('click', () => { doorPage = 1; doorRefresh(); });
  if (ok) ok.addEventListener('click', () => doorClose());
}

// 预览入口：地址栏带 #door 直接看弹窗
if (typeof location !== 'undefined' && typeof document !== 'undefined' && location.hash === '#door') {
  setTimeout(() => { try { showDoorDemo(); } catch (e) { console.error(e); } }, 200);
}
