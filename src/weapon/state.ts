// 跨场景共享的武器运行时状态（单例）。切层/开关背包不丢装备与 buff。
import { WeaponInventory } from './inventoryModel';
import { calculateStats, currentWeaponType } from './runtime';
import { canSwap, type SwapResult } from './loadout';
import { relicState } from '../relic/state';
import { applyModifiers } from '../relic/resolve';
import { type WeaponStats, type WeaponType, type GemType, WeaponType as WT, PartSlot as PS, GemType as G, type PartInstance } from './types';

export type { SwapResult };

class WeaponState {
  private listeners = new Set<() => void>();
  readonly inv = new WeaponInventory(() => this.emit());
  starterGiven = false;
  stats: WeaponStats = applyModifiers(calculateStats(this.inv.equipped), relicState.mods, this.inv.equipped);

  constructor() {
    // 遗物板材变化时重算最终面板
    relicState.subscribe(() => this.recalc());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit() {
    this.listeners.forEach(fn => fn());
  }

  // buff 截止时间戳（ms，由场景 time.now 设置）
  damageBuffUntil = 0;   // 剑 Q：增伤
  aspdBuffUntil = 0;     // 枪 Q：攻速
  extraCrackUntil = 0;   // 斧 Q：额外裂痕
  holyStanceUntil = 0;   // 枪 E：金身无敌
  swapCdUntil = 0;       // 套装切换冷却截止
  swapAspdUntil = 0;     // 连锁换装：切换后攻速加成截止

  /** 当前生效套装索引 */
  get loadoutIndex(): number {
    return this.inv.activeLoadout;
  }

  /** 切换生效套装：同套 / 冷却中 / 未凑齐四部位都拒绝 */
  swapLoadout(index: number, now: number, cdMs: number): SwapResult {
    const result = canSwap({
      target: index,
      active: this.inv.activeLoadout,
      now,
      cdUntil: this.swapCdUntil,
      complete: this.inv.isLoadoutComplete(index),
    });
    if (result !== 'ok') return result;
    this.inv.setActiveLoadout(index);
    this.swapCdUntil = now + cdMs;
    // 连锁换装：切换成功后在时限内提供攻速加成
    if (relicState.mods.swapAspdPercent > 0 && relicState.mods.swapAspdBuffMs > 0) {
      this.swapAspdUntil = now + relicState.mods.swapAspdBuffMs;
    }
    this.recalc();
    return 'ok';
  }

  /** 装备/镶嵌/遗物变更后调用，重算最终面板 */
  recalc() {
    this.stats = applyModifiers(calculateStats(this.inv.equipped), relicState.mods, this.inv.equipped);
    this.emit();
  }

  /** 当前武器类型（首部位决定招式） */
  get weaponType(): WeaponType {
    return currentWeaponType(this.inv.equipped);
  }

  /** 从存档恢复两套装备与背包 */
  restore(data: {
    starterGiven: boolean;
    loadouts: (PartInstance | null)[][];
    activeLoadout: number;
    parts: (PartInstance | null)[];
    gems: (GemType | null)[];
  }) {
    this.inv.loadouts = data.loadouts.map(set => set.slice());
    this.inv.activeLoadout = data.activeLoadout;
    this.inv.parts = data.parts.slice();
    this.inv.gems = data.gems.slice();
    this.starterGiven = data.starterGiven;
    this.damageBuffUntil = this.aspdBuffUntil = this.extraCrackUntil = this.holyStanceUntil = 0;
    this.swapCdUntil = 0;
    this.swapAspdUntil = 0;
    this.recalc();
  }

  /** 重置一局（新游戏） */
  reset() {
    this.inv.reset();
    relicState.reset();
    this.damageBuffUntil = this.aspdBuffUntil = this.extraCrackUntil = this.holyStanceUntil = 0;
    this.swapCdUntil = 0;
    this.swapAspdUntil = 0;
    this.starterGiven = false;
    this.recalc();
  }

  /** 给一批演示用部件/宝石，让背包一打开就有东西可操作 */
  giveStarterKit() {
    if (this.starterGiven) return;
    this.starterGiven = true;
    const mk = (weapon: WT, slot: PS, stat: number, sockets: number): PartInstance => ({
      id: Math.floor(Math.random() * 1e9), weapon, slot, statValue: stat,
      socketCount: sockets, gems: [null, null, null, null], isInitial: false,
    });
    this.inv.addPart(mk(WT.Spear, PS.Head, 28, 2));   // 长枪·首
    this.inv.addPart(mk(WT.Axe, PS.Mid, 9, 3));       // 巨斧·中
    this.inv.addPart(mk(WT.KnightSword, PS.Rear, 35, 1)); // 剑·后
    this.inv.addPart(mk(WT.Spear, PS.Tip, 40, 2));    // 长枪·末
    this.inv.addPart(mk(WT.Axe, PS.Head, 15, 0));     // 巨斧·首
    [G.Attack, G.Defense, G.Health, G.AttackSpeed, G.Lifesteal, G.Alchemy].forEach(gem => this.inv.addGem(gem));
    this.recalc();
  }
}

export const weaponState = new WeaponState();
