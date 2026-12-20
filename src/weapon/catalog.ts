// 武器数值目录：词条档位、槽位概率、宝石概率、掉落抽取。
// 所有随机接收外部 rng()=>[0,1)，保证同种子可复现（对应原项目 System.Random 注入）。
import {
  type GemType, type PartInstance,
  PartSlot, WeaponType, PART_SLOTS, GemType as G,
} from './types';
import { dropTierForLayer } from '../curves';

export type Rng = () => number;

// 词条档位：低/中/高三档，档内等概率
const ATTACK_VALUES = [[1, 2, 3, 4], [4, 5, 6, 7], [7, 8, 9, 10]];
const HEALTH_VALUES = [[10, 15, 20, 25], [25, 30, 35, 40], [40, 45, 50, 55]];
const DEFENSE_VALUES = [[10, 15, 20, 25], [25, 30, 35, 40], [40, 45, 50, 55]];
const ASPEED_VALUES = [[15, 20, 25, 30], [30, 35, 40, 45], [45, 50, 55, 60]];

// 行=层数(1~3)，列=低/中/高
const TIER_PROBS = [
  [0.80, 0.20, 0.00],
  [0.10, 0.70, 0.20],
  [0.00, 0.20, 0.80],
];

// 槽位数量概率：行=层数，列=0~4
const SOCKET_PROBS = [
  [0.20, 0.60, 0.20, 0.00, 0.00],
  [0.00, 0.20, 0.60, 0.20, 0.00],
  [0.00, 0.00, 0.20, 0.50, 0.30],
];

// 宝石掉率：攻/防/生/速/吸各14%，炼金/混沌/精纯各10%
export const GEM_PROBS = [0.14, 0.14, 0.14, 0.14, 0.14, 0.10, 0.10, 0.10];

function pickIndex(probs: number[], rng: Rng): number {
  const roll = rng();
  let acc = 0;
  for (let i = 0; i < probs.length; i++) {
    acc += probs[i];
    if (roll < acc) return i;
  }
  return probs.length - 1;
}

function valuesTable(slot: PartSlot): number[][] {
  switch (slot) {
    case PartSlot.Head: return HEALTH_VALUES;
    case PartSlot.Mid: return ATTACK_VALUES;
    case PartSlot.Rear: return DEFENSE_VALUES;
    case PartSlot.Tip: return ASPEED_VALUES;
  }
}

const layerIndex = (layer: number) => dropTierForLayer(layer);

/** 按层数抽档位，再在档内等概率抽具体词条值 */
export function rollStatValue(slot: PartSlot, layer: number, rng: Rng): number {
  const tier = pickIndex(TIER_PROBS[layerIndex(layer)], rng);
  const values = valuesTable(slot)[tier];
  return values[Math.floor(rng() * values.length)];
}

/** 按层数抽宝石槽数量 */
export function rollSocketCount(layer: number, rng: Rng): number {
  return pickIndex(SOCKET_PROBS[layerIndex(layer)], rng);
}

/** 按权重抽一颗宝石 */
export function rollGem(rng: Rng): GemType {
  return pickIndex(GEM_PROBS, rng) as GemType;
}

let nextId = 1;
/** 重置部件 id 计数器（测试用） */
export function resetPartIds() { nextId = 1; }

/** 生成一个随机部件（词条/槽数随机，宝石槽初始为空） */
export function rollPart(slot: PartSlot, weapon: WeaponType, layer: number, rng: Rng): PartInstance {
  const socketCount = rollSocketCount(layer, rng);
  return {
    id: nextId++,
    weapon,
    slot,
    statValue: rollStatValue(slot, layer, rng),
    socketCount,
    gems: [null, null, null, null],
    isInitial: false,
  };
}

/** 生成一把初始武器：四部位齐全、无词条(0)、无宝石槽 */
export function makeInitialWeapon(weapon: WeaponType = WeaponType.KnightSword): PartInstance[] {
  return PART_SLOTS.map((slot) => ({
    id: nextId++,
    weapon,
    slot,
    statValue: 0,
    socketCount: 0,
    gems: [null, null, null, null],
    isInitial: true,
  }));
}
