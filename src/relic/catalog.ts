// 遗物目录：定义表、尺寸价格、Boss 三选一抽取。纯数据，rng 可注入。
import {
  RelicId, RelicSize, RelicTag,
  type RelicShape,
} from './types';

export interface RelicDef {
  id: RelicId;
  name: string;
  size: RelicSize;
  tag: RelicTag;
  /** 默认朝向：1×2 默认横放，放入时可换竖放 */
  shape: RelicShape;
  price: number;
  effect: string;
}

/** 尺寸价格：1×1 / 1×2 / 2×2 */
export const RELIC_PRICES: Record<RelicSize, number> = {
  [RelicSize.Small]: 20,
  [RelicSize.Medium]: 35,
  [RelicSize.Large]: 60,
};

const def = (
  id: RelicId, name: string, size: RelicSize, tag: RelicTag, effect: string,
  shape: RelicShape = size === RelicSize.Small ? { w: 1, h: 1 } : size === RelicSize.Medium ? { w: 2, h: 1 } : { w: 2, h: 2 },
): RelicDef => ({ id, name, size, tag, shape, price: RELIC_PRICES[size], effect });

/** 首批 12 件遗物 */
export const RELIC_DEFS: readonly RelicDef[] = [
  def(RelicId.FullBoardResonance, '满盘共振', RelicSize.Large, RelicTag.Mix, '四部位类型全不同时，E 技力 −50%'),
  def(RelicId.FullSocket, '镶满', RelicSize.Large, RelicTag.Gem, '某部位 4 个宝石槽全满时，该部位词条 ×2'),
  def(RelicId.Sanctuary, '圣所', RelicSize.Large, RelicTag.Guard, '金身期间反弹 30% 受到的伤害'),
  def(RelicId.ChainSwap, '连锁换装', RelicSize.Medium, RelicTag.Mix, '套装切换后 3 秒内攻速 +20%'),
  def(RelicId.ChargeUp, '蓄势', RelicSize.Medium, RelicTag.Offense, '蓄力每满 0.5 秒，重击范围 +8%'),
  def(RelicId.StandIn, '替身', RelicSize.Medium, RelicTag.Guard, '每层首次致命伤改为保留 1 血'),
  def(RelicId.CrackProlong, '裂痕延展', RelicSize.Medium, RelicTag.Offense, '斧裂痕持续 +1 秒'),
  def(RelicId.ScrapRecycle, '碎料回收', RelicSize.Small, RelicTag.Gem, '拆下宝石返还 2 金币'),
  def(RelicId.Ember, '余烬', RelicSize.Small, RelicTag.Fire, '击杀后原地留下 1 处火痕'),
  def(RelicId.Goldsmith, '金匠', RelicSize.Small, RelicTag.Economy, '商店刷新费 −1，最低 1 金'),
  def(RelicId.GridLink, '格间联动', RelicSize.Small, RelicTag.Hub, '同 tag 邻接上限提到 3 个，每个 +25%'),
  def(RelicId.BloodPayment, '血偿', RelicSize.Small, RelicTag.Blood, '吸血溢出转为护盾，上限 10'),
];

const DEF_BY_ID = new Map<RelicId, RelicDef>(RELIC_DEFS.map(d => [d.id, d]));

export function relicDef(id: RelicId): RelicDef {
  return DEF_BY_ID.get(id) ?? RELIC_DEFS[0];
}

/** 给定尺寸是否与遗物定义的形状一致（1×2 允许横竖两种朝向） */
export function fitsShape(d: RelicDef, w: number, h: number): boolean {
  if (d.size === RelicSize.Small) return w === 1 && h === 1;
  if (d.size === RelicSize.Medium) return (w === 2 && h === 1) || (w === 1 && h === 2);
  return w === 2 && h === 2;
}

function pickBySize(size: RelicSize, rng: () => number): RelicDef {
  const pool = RELIC_DEFS.filter(d => d.size === size);
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx];
}

/** Boss 三选一：恰好 1 大件 + 1 中件 + 1 小件，尺寸不同天然不重复 */
export function rollRelicChoices(rng: () => number = Math.random): RelicDef[] {
  return [
    pickBySize(RelicSize.Large, rng),
    pickBySize(RelicSize.Medium, rng),
    pickBySize(RelicSize.Small, rng),
  ];
}
