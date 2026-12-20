// 遗物系统类型定义：4×3 拼板、遗物标识、运行期修正。纯数据、零引擎依赖。

/** 首批 12 件遗物 */
export enum RelicId {
  FullBoardResonance = 0, // 满盘共振
  FullSocket = 1,         // 镶满
  Sanctuary = 2,          // 圣所
  ChainSwap = 3,          // 连锁换装
  ChargeUp = 4,           // 蓄势
  StandIn = 5,            // 替身
  CrackProlong = 6,       // 裂痕延展
  ScrapRecycle = 7,       // 碎料回收
  Ember = 8,              // 余烬
  Goldsmith = 9,          // 金匠
  GridLink = 10,          // 格间联动
  BloodPayment = 11,      // 血偿
}

/** 遗物 tag：同 tag 正交相邻时双方效果加成 */
export enum RelicTag {
  Mix = 0,     // 混搭
  Gem = 1,     // 宝石
  Guard = 2,   // 守
  Offense = 3, // 攻势
  Fire = 4,    // 火
  Economy = 5, // 经济
  Hub = 6,     // 枢纽
  Blood = 7,   // 血
}

/** 尺寸：1×1 / 1×2 / 2×2，同时决定价格档位 */
export enum RelicSize {
  Small = 0,
  Medium = 1,
  Large = 2,
}

/** 行为规则开关：只经 RunModifiers 下发，消费点按枚举判断 */
export enum RuleFlag {
  FullSetResonance = 'full_set',
  FullSocketDouble = 'full_socket',
  DeathSave = 'death_save',
  Ember = 'ember',
  LifestealToShield = 'leech_shield',
  AdjacencyHub = 'adjacency_hub',
}

export const BOARD_COLS = 4;
export const BOARD_ROWS = 3;
export const BOARD_CELLS = BOARD_COLS * BOARD_ROWS;

/** 占格尺寸 */
export interface RelicShape {
  w: number;
  h: number;
}

/** 已放置遗物：x/y 为左上格，w/h 为占格尺寸 */
export interface PlacedRelic {
  id: RelicId;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 运行期修正：拼板 + 面板统一收敛后的结果 */
export interface RunModifiers {
  addAttack: number;
  mulAttack: number;
  addHealth: number;
  addDefensePercent: number;
  addAttackSpeedPercent: number;
  addLifestealPercent: number;
  techCostMulQ: number;
  techCostMulE: number;
  cooldownMul: number;
  goldMul: number;
  refreshCostDelta: number;
  shieldCap: number;
  gemUnsocketGold: number;
  /** 连锁换装：切换后攻速加成与持续时长 */
  swapAspdPercent: number;
  swapAspdBuffMs: number;
  /** 蓄势：蓄力每满 0.5 秒增加的重击范围百分比 */
  chargeRangeStepPercent: number;
  /** 裂痕延展：裂痕持续时间增量 */
  crackProlongMs: number;
  /** 圣所：金身期间反弹伤害百分比 */
  sanctuaryReflectPercent: number;
  rules: Set<RuleFlag>;
}

/** 中性修正：所有加法为 0，所有乘法为 1 */
export function emptyModifiers(): RunModifiers {
  return {
    addAttack: 0,
    mulAttack: 1,
    addHealth: 0,
    addDefensePercent: 0,
    addAttackSpeedPercent: 0,
    addLifestealPercent: 0,
    techCostMulQ: 1,
    techCostMulE: 1,
    cooldownMul: 1,
    goldMul: 1,
    refreshCostDelta: 0,
    shieldCap: 0,
    gemUnsocketGold: 0,
    swapAspdPercent: 0,
    swapAspdBuffMs: 0,
    chargeRangeStepPercent: 0,
    crackProlongMs: 0,
    sanctuaryReflectPercent: 0,
    rules: new Set<RuleFlag>(),
  };
}

export const RELIC_TAG_NAMES: Record<RelicTag, string> = {
  [RelicTag.Mix]: '混搭',
  [RelicTag.Gem]: '宝石',
  [RelicTag.Guard]: '守',
  [RelicTag.Offense]: '攻势',
  [RelicTag.Fire]: '火',
  [RelicTag.Economy]: '经济',
  [RelicTag.Hub]: '枢纽',
  [RelicTag.Blood]: '血',
};

export const RELIC_SIZE_NAMES: Record<RelicSize, string> = {
  [RelicSize.Small]: '1×1',
  [RelicSize.Medium]: '1×2',
  [RelicSize.Large]: '2×2',
};
