// 遗物结算：拼板 → RunModifiers，面板 → 最终属性。纯函数，零引擎依赖。
import type { PartInstance, WeaponStats } from '../weapon/types';
import {
  RelicId, RuleFlag, emptyModifiers,
  type PlacedRelic, type RunModifiers,
} from './types';
import { sameTagNeighborCount } from './board';

/** 基础效果数值（未含邻接加成） */
export const RELIC_BASE = {
  chainSwapAspdPercent: 20,
  chainSwapBuffMs: 3000,
  chargeRangeStepPercent: 8,
  crackProlongMs: 1000,
  sanctuaryReflectPercent: 30,
  gemUnsocketGold: 2,
  refreshCostDelta: -1,
  shieldCap: 10,
} as const;

/** 邻接倍率：默认最多吃 1 个邻居 +50%；有格间联动时最多 3 个，每个 +25% */
export function adjacencyMultiplier(sameTagNeighbors: number, hasHub: boolean): number {
  if (hasHub) return 1 + 0.25 * Math.min(sameTagNeighbors, 3);
  return 1 + 0.5 * Math.min(sameTagNeighbors, 1);
}

const scale = (value: number, mult: number): number =>
  Math.round(Math.abs(value) * mult) * Math.sign(value);

function applyEffect(mods: RunModifiers, id: RelicId, mult: number): void {
  switch (id) {
    case RelicId.FullBoardResonance:
      mods.rules.add(RuleFlag.FullSetResonance);
      break;
    case RelicId.FullSocket:
      mods.rules.add(RuleFlag.FullSocketDouble);
      break;
    case RelicId.Sanctuary:
      mods.sanctuaryReflectPercent += scale(RELIC_BASE.sanctuaryReflectPercent, mult);
      break;
    case RelicId.ChainSwap:
      mods.swapAspdPercent += scale(RELIC_BASE.chainSwapAspdPercent, mult);
      mods.swapAspdBuffMs = Math.max(mods.swapAspdBuffMs, RELIC_BASE.chainSwapBuffMs);
      break;
    case RelicId.ChargeUp:
      mods.chargeRangeStepPercent += scale(RELIC_BASE.chargeRangeStepPercent, mult);
      break;
    case RelicId.StandIn:
      mods.rules.add(RuleFlag.DeathSave);
      break;
    case RelicId.CrackProlong:
      mods.crackProlongMs += scale(RELIC_BASE.crackProlongMs, mult);
      break;
    case RelicId.ScrapRecycle:
      mods.gemUnsocketGold += scale(RELIC_BASE.gemUnsocketGold, mult);
      break;
    case RelicId.Ember:
      mods.rules.add(RuleFlag.Ember);
      break;
    case RelicId.Goldsmith:
      mods.refreshCostDelta += scale(RELIC_BASE.refreshCostDelta, mult);
      break;
    case RelicId.GridLink:
      mods.rules.add(RuleFlag.AdjacencyHub);
      break;
    case RelicId.BloodPayment:
      mods.shieldCap += scale(RELIC_BASE.shieldCap, mult);
      mods.rules.add(RuleFlag.LifestealToShield);
      break;
  }
}

/** 拼板 → 运行期修正（含同 tag 邻接加成） */
export function resolve(placed: readonly PlacedRelic[]): RunModifiers {
  const mods = emptyModifiers();
  const hasHub = placed.some(r => r.id === RelicId.GridLink);
  for (let i = 0; i < placed.length; i++) {
    const mult = adjacencyMultiplier(sameTagNeighborCount(placed, i), hasHub);
    applyEffect(mods, placed[i].id, mult);
  }
  return mods;
}

/** 镶满：4 槽全满的部位，其词条再算一次（即 ×2） */
export function fullSocketBonus(parts: readonly (PartInstance | null)[]): WeaponStats {
  const extra: WeaponStats = {
    bonusHealth: 0,
    bonusAttack: 0,
    bonusDefensePercent: 0,
    bonusAttackSpeedPercent: 0,
    bonusLifestealPercent: 0,
    alchemyGoldPerKill: 0,
  };
  for (const part of parts) {
    if (!part || part.socketCount !== 4 || part.gems.some(g => g == null)) continue;
    switch (part.slot) {
      case 0: extra.bonusHealth += part.statValue; break;
      case 1: extra.bonusAttack += part.statValue; break;
      case 2: extra.bonusDefensePercent += part.statValue; break;
      case 3: extra.bonusAttackSpeedPercent += part.statValue; break;
    }
  }
  return extra;
}

/** 基础面板 + 遗物修正 → 最终面板（含镶满翻倍） */
export function applyModifiers(
  stats: WeaponStats,
  mods: RunModifiers,
  parts?: readonly (PartInstance | null)[],
): WeaponStats {
  const out: WeaponStats = { ...stats };
  if (parts && mods.rules.has(RuleFlag.FullSocketDouble)) {
    const extra = fullSocketBonus(parts);
    out.bonusHealth += extra.bonusHealth;
    out.bonusAttack += extra.bonusAttack;
    out.bonusDefensePercent += extra.bonusDefensePercent;
    out.bonusAttackSpeedPercent += extra.bonusAttackSpeedPercent;
    out.bonusLifestealPercent += extra.bonusLifestealPercent;
    out.alchemyGoldPerKill += extra.alchemyGoldPerKill;
  }
  out.bonusAttack = Math.round((out.bonusAttack + mods.addAttack) * mods.mulAttack);
  out.bonusHealth = Math.round(out.bonusHealth + mods.addHealth);
  out.bonusDefensePercent = Math.round(out.bonusDefensePercent + mods.addDefensePercent);
  out.bonusAttackSpeedPercent = Math.round(out.bonusAttackSpeedPercent + mods.addAttackSpeedPercent);
  out.bonusLifestealPercent = Math.round(out.bonusLifestealPercent + mods.addLifestealPercent);
  return out;
}
