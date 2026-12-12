// 武器运行时结算：四部位词条 + 宝石 → 角色面板加成。纯函数，可 mock 测试。
import {
  type GemType, type PartInstance, type WeaponType, type WeaponStats,
  PART_SLOTS, emptyStats, gemKind, GemType as G,
} from './types';

/** 统计四部位里的武器类型分布：type -> 数量 */
export function typeDistribution(parts: (PartInstance | null)[]): Map<WeaponType, number> {
  const dist = new Map<WeaponType, number>();
  for (const p of parts) {
    if (!p) continue;
    dist.set(p.weapon, (dist.get(p.weapon) ?? 0) + 1);
  }
  return dist;
}

/** 当前武器类型（由首部位决定） */
export function currentWeaponType(parts: (PartInstance | null)[]): WeaponType {
  return parts[0]?.weapon ?? 0;
}

/**
 * 混沌奖励（已修复原项目 bug）：
 * 原项目用「类型唯一的部位数 ×2」，但 3 种武器 4 个部位，鸽笼原理决定必有重复，
 * 该条件恒不成立或奖励失真。这里改为：四部位恰好混用 2 种类型时 +6 攻击，
 * 恰好 3 种类型时 +10 攻击——奖励「有意混搭」，且与精纯互斥。
 */
export function chaosBonus(parts: (PartInstance | null)[]): number {
  const kinds = typeDistribution(parts).size;
  if (kinds === 2) return 6;
  if (kinds >= 3) return 10;
  return 0;
}

/** 精纯奖励：四部位全为同一类型时 +12 攻击（纯色 build） */
export function purityBonus(parts: (PartInstance | null)[]): number {
  const dist = typeDistribution(parts);
  const kinds = dist.size;
  if (kinds === 1 && (dist.get(parts[0]?.weapon as WeaponType) ?? 0) === 4) return 12;
  return 0;
}

/** 结算四部位 + 宝石的面板加成 */
export function calculateStats(parts: (PartInstance | null)[]): WeaponStats {
  const s = emptyStats();
  const activeMechanisms = new Set<GemType>(); // 机制宝石同种只生效一颗

  for (const part of parts) {
    if (!part) continue;

    // 部位词条
    switch (part.slot) {
      case 0: s.bonusHealth += part.statValue; break;   // 首=生命
      case 1: s.bonusAttack += part.statValue; break;   // 中=攻击
      case 2: s.bonusDefensePercent += part.statValue; break; // 后=防御%
      case 3: s.bonusAttackSpeedPercent += part.statValue; break; // 末=攻速%
    }

    // 宝石
    for (let i = 0; i < part.socketCount && i < 4; i++) {
      const gem = part.gems[i];
      if (gem == null) continue;
      if (gemKind(gem) === 'mechanism') {
        activeMechanisms.add(gem); // 记录，稍后统一结算
        continue;
      }
      switch (gem) {
        case G.Attack: s.bonusAttack += 3; break;
        case G.Defense: s.bonusDefensePercent += 10; break;
        case G.Health: s.bonusHealth += 10; break;
        case G.AttackSpeed: s.bonusAttackSpeedPercent += 15; break;
        case G.Lifesteal: s.bonusLifestealPercent += 10; break;
        case G.Alchemy: s.alchemyGoldPerKill += 5; break;
      }
    }
  }

  // 机制宝石结算（同种只算一次）
  if (activeMechanisms.has(G.Chaos)) s.bonusAttack += chaosBonus(parts);
  if (activeMechanisms.has(G.Purity)) s.bonusAttack += purityBonus(parts);

  return s;
}

// ---------------- 伤害纯函数（对齐原项目 DamageMath） ----------------

/** 受到伤害 = 原始伤害 ×(1−防御%)，向下取整；防御上限 90% */
export function damageTaken(raw: number, defensePercent: number): number {
  const def = Math.max(0, Math.min(90, defensePercent));
  // 用整数运算避免 1-0.9=0.09999... 的浮点误差
  return Math.floor(raw * (100 - def) / 100);
}

/** 吸血 = 造成伤害 × 吸血率，向上取整 */
export function lifesteal(damage: number, lifestealPercent: number): number {
  if (damage <= 0 || lifestealPercent <= 0) return 0;
  return Math.ceil(damage * lifestealPercent / 100);
}

/** 面板伤害 = 攻击 × 倍率，四舍五入 */
export function rollDamage(attack: number, multiplier: number): number {
  return Math.round(attack * multiplier);
}
