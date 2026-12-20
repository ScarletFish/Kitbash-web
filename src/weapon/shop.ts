// 商店经济：估价、刷新、购买、卖出。纯函数，零引擎依赖，可 mock 测试。
import { gemKind, GemType, type PartInstance, type WeaponType, type PartSlot } from './types';
import { PART_SLOTS } from './types';
import { partBaseForLayer } from '../curves';

export type ShopKind = 'potion' | 'gem' | 'part';

export interface ShopItem {
  key: string;
  name: string;
  price: number;
  color: string;
  effect: string;
  kind: ShopKind;
  gem?: GemType;
}

/** 购买成功后的产物 */
export interface PurchaseArtifact {
  kind: ShopKind;
  potionHeal?: number;
  gem?: GemType;
  part?: PartInstance;
}

/** 购买结果：ok=true 表示成功扣款，artifact 里包含要给玩家的东西 */
export interface PurchaseResult {
  ok: boolean;
  reason?: 'insufficient_gold' | 'bag_full';
  /** 金币变化量（负数=扣款，正数=退款，ok 时为 -price） */
  goldDelta: number;
  artifact?: PurchaseArtifact;
}

/** 购买入参（全从外部传入，函数无隐式依赖） */
export interface PurchaseInput {
  item: ShopItem;
  gold: number;
  weaponType: WeaponType;
  layer: number;
  partBagFull: boolean;
  gemBagFull: boolean;
  rng?: () => number;
}

/** 宝石卖出价：机制宝石更值钱 */
export function gemSellValue(gem: GemType): number {
  return gemKind(gem) === 'mechanism' ? 8 : 5;
}

/** 部件卖出价：基础 + 词条 + 宝石槽 + 已镶嵌宝石 */
export function partSellValue(part: PartInstance): number {
  const base = 3;
  const stat = Math.max(1, Math.round(part.statValue * 0.4));
  const sockets = part.socketCount * 2;
  const gems = part.gems.reduce((sum, g) => sum + (g != null ? gemSellValue(g) : 0), 0);
  return base + stat + sockets + gems;
}

/** 刷新费用：首刷 4 金，每刷一次 +2；遗物可下调，最低 1 金 */
export function refreshCost(times: number, delta = 0): number {
  return Math.max(1, 4 + Math.max(0, times) * 2 + delta);
}

/** 商品池：宝石色为语义色，不随主题变 */
export const SHOP_POOL: ShopItem[] = [
  { key: 'potion', name: '生命药水', price: 6, color: '#e05252', effect: '恢复 8 点生命', kind: 'potion' },
  { key: 'gem-atk', name: '力量宝石', price: 12, color: '#ff6b6b', effect: '攻击 +3', kind: 'gem', gem: GemType.Attack },
  { key: 'gem-def', name: '守护宝石', price: 12, color: '#6b9fff', effect: '防御 +10%', kind: 'gem', gem: GemType.Defense },
  { key: 'gem-hp', name: '生机宝石', price: 12, color: '#66dd88', effect: '生命 +10', kind: 'gem', gem: GemType.Health },
  { key: 'gem-spd', name: '迅捷宝石', price: 15, color: '#66ddff', effect: '攻速 +15%', kind: 'gem', gem: GemType.AttackSpeed },
  { key: 'gem-leech', name: '汲血宝石', price: 14, color: '#ff88cc', effect: '吸血 +10%', kind: 'gem', gem: GemType.Lifesteal },
  { key: 'gem-alch', name: '炼金宝石', price: 13, color: '#ffd54f', effect: '炼金 +5', kind: 'gem', gem: GemType.Alchemy },
  { key: 'gem-chaos', name: '混沌宝石', price: 18, color: '#aa66ff', effect: '混搭加成', kind: 'gem', gem: GemType.Chaos },
  { key: 'gem-purity', name: '精纯宝石', price: 18, color: '#f0f0ff', effect: '纯色加成', kind: 'gem', gem: GemType.Purity },
  { key: 'part', name: '部件箱', price: 10, color: '#c8a24a', effect: '随机部件 ×1', kind: 'part' },
];

/** 从商品池随机抽 count 件（不重复），rng 可注入以便确定性测试 */
export function rollGoods(count = 4, rng: () => number = Math.random): ShopItem[] {
  const pool = SHOP_POOL.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/** 购买商品：校验金币 → 校验背包 → 生成产物 → 返回结果。纯函数，rng 可注入 */
export function purchase(input: PurchaseInput): PurchaseResult {
  const rng = input.rng ?? Math.random;
  const { item, gold, weaponType, layer } = input;

  if (gold < item.price) return { ok: false, reason: 'insufficient_gold', goldDelta: 0 };

  if (item.kind === 'gem' && input.gemBagFull) return { ok: false, reason: 'bag_full', goldDelta: 0 };
  if (item.kind === 'part' && input.partBagFull) return { ok: false, reason: 'bag_full', goldDelta: 0 };

  const goldDelta = -item.price;

  if (item.kind === 'potion') {
    return { ok: true, goldDelta, artifact: { kind: 'potion', potionHeal: 8 } };
  }

  if (item.kind === 'gem' && item.gem != null) {
    return { ok: true, goldDelta, artifact: { kind: 'gem', gem: item.gem } };
  }

  // part：随机部位、当前武器类型、词条随层数
  const slot = PART_SLOTS[Math.floor(rng() * 4)];
  const statBase = partBaseForLayer(layer);
  const socketCount = rng() < 0.6 ? 1 : 2;
  const part: PartInstance = {
    id: Math.floor(rng() * 1e9),
    weapon: weaponType,
    slot,
    statValue: statBase + Math.floor(rng() * 4),
    socketCount,
    gems: [null, null, null, null],
    isInitial: false,
  };
  return { ok: true, goldDelta, artifact: { kind: 'part', part } };
}
