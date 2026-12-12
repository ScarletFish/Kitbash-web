// 武器系统类型定义 —— 对齐原项目 Kitbash 的策划案，纯数据、零引擎依赖。

/** 三套武器（招式由「首部位」的武器类型决定） */
export enum WeaponType {
  KnightSword = 0,
  Spear = 1,
  Axe = 2,
}

/** 首 / 中 / 后 / 末 四个部位 */
export enum PartSlot {
  Head = 0, // 首：生命 + 普攻
  Mid = 1,  // 中：攻击 + 重击
  Rear = 2, // 后：防御 + Q
  Tip = 3,  // 末：攻速 + E
}

/** 八种宝石 */
export enum GemType {
  Attack = 0,
  Defense = 1,
  Health = 2,
  AttackSpeed = 3,
  Lifesteal = 4,
  Alchemy = 5,
  Chaos = 6,      // 机制宝石
  Purity = 7,     // 机制宝石
}

export type GemKind = 'numeric' | 'mechanism';

export const PART_SLOTS: PartSlot[] = [PartSlot.Head, PartSlot.Mid, PartSlot.Rear, PartSlot.Tip];
export const SLOT_KEYS = ['head', 'mid', 'rear', 'tip'] as const;
export const SLOT_NAMES = ['首', '中', '后', '末'] as const;
export const WEAPON_NAMES = ['骑士剑', '长枪', '巨斧'] as const;
export const GEM_NAMES = ['攻击宝石', '防御宝石', '生命宝石', '攻速宝石', '吸血宝石', '炼金宝石', '混沌宝石', '精纯宝石'] as const;

export function gemKind(gem: GemType): GemKind {
  return gem === GemType.Chaos || gem === GemType.Purity ? 'mechanism' : 'numeric';
}

/** 一次掉落得到的具体部件实例 */
export interface PartInstance {
  id: number;
  weapon: WeaponType;
  slot: PartSlot;
  statValue: number;     // 词条数值：生命/攻击为点，防御/攻速为百分数
  socketCount: number;   // 宝石槽数量 0~4
  gems: (GemType | null)[]; // 长度 4，null 表示空槽
  isInitial: boolean;
}

/** 角色面板加成（四部位词条 + 生效宝石结算后的结果） */
export interface WeaponStats {
  bonusHealth: number;
  bonusAttack: number;
  bonusDefensePercent: number;
  bonusAttackSpeedPercent: number;
  bonusLifestealPercent: number;
  alchemyGoldPerKill: number;
}

export function emptyStats(): WeaponStats {
  return {
    bonusHealth: 0,
    bonusAttack: 0,
    bonusDefensePercent: 0,
    bonusAttackSpeedPercent: 0,
    bonusLifestealPercent: 0,
    alchemyGoldPerKill: 0,
  };
}
