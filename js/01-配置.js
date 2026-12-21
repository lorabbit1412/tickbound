// 数值与物资表。改数值只改这里（对应规格书 balance.json）。

const CFG = {
  boxSize: 9,                 // 视野：以玩家为中心，切比雪夫半径 4
  staminaMax: 60,
  ropeLength: 10,
  costPlain: 1, costSand: 1,
  winCost: 0,
  loseCostShallow: 12,        // 格子深度 < 30
  loseCostDeep: 18,           // 格子深度 >= 30
  deepThreshold: 30,
  hp: 20, atk: 4, crit: 0.08, dodge: 0.08,
  chaseRadius: 4,
  chaseGiveUp: 6,
  monsterDensity: 0.9,
  extractShallow: 1/220, extractDeep: 1/300,
  moonEvery: 10,
  guardDepth: 60,
  animMs: 110,
  maxExchanges: 60,           // 战斗回合上限
  simSamples: 512,            // 胜率估算采样次数

  // 怪物基础面板：按格子深度缩放（每 10 点：hp +3、atk +1）
  monsters: {
    chase:  { hp: 14, atk: 3, crit: 0.05, dodge: 0.05 },   // 巡游机
    patrol: { hp: 22, atk: 5, crit: 0.10, dodge: 0.00 },   // 大摆锤
    guard:  { hp: 40, atk: 7, crit: 0.15, dodge: 0.10 },   // 擒纵叉守卫
  },
  scalePer10: { hp: 3, atk: 1 },

  // 掉落表：累计概率 → 物资
  dropTable: [
    [0.1687, 'atk'], [0.3373, 'hp'], [0.4940, 'stamina'], [0.5904, 'cap'], [0.6988, 'crit'],
    [0.8072, 'dodge'], [0.9036, 'freeze'], [0.9639, 'cloak'], [1, 'bait'],
  ],
};

const DIRS = { U:{x:0,y:-1}, D:{x:0,y:1}, L:{x:-1,y:0}, R:{x:1,y:0} };
const ARROW = { U:'↑', D:'↓', L:'←', R:'→', W:'等' };
const ZONE_NAME = { plain:'钢面', sand:'磨屑', ice:'油面', wind:'风口' };
