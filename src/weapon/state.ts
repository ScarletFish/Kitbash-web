// 跨场景共享的武器运行时状态（单例）。切层/开关背包不丢装备与 buff。
import { WeaponInventory } from './inventoryModel';
import { calculateStats, currentWeaponType } from './runtime';
import { type WeaponStats, type WeaponType, type GemType, WeaponType as WT, PartSlot as PS, GemType as G, type PartInstance } from './types';

class WeaponState {
  private listeners = new Set<() => void>();
  readonly inv = new WeaponInventory(() => this.emit());
  starterGiven = false;
  stats: WeaponStats = calculateStats(this.inv.equipped);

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

  /** 装备/镶嵌/拆卸后调用，重算面板 */
  recalc() {
    this.stats = calculateStats(this.inv.equipped);
    this.emit();
  }

  /** 当前武器类型（首部位决定招式） */
  get weaponType(): WeaponType {
    return currentWeaponType(this.inv.equipped);
  }

  /** 从存档恢复装备与背包 */
  restore(data: {
    starterGiven: boolean;
    equipped: PartInstance[];
    parts: (PartInstance | null)[];
    gems: (GemType | null)[];
  }) {
    this.inv.equipped = data.equipped.slice();
    this.inv.parts = data.parts.slice();
    this.inv.gems = data.gems.slice();
    this.starterGiven = data.starterGiven;
    this.damageBuffUntil = this.aspdBuffUntil = this.extraCrackUntil = this.holyStanceUntil = 0;
    this.recalc();
  }

  /** 重置一局（新游戏） */
  reset() {
    this.inv.reset();
    this.damageBuffUntil = this.aspdBuffUntil = this.extraCrackUntil = this.holyStanceUntil = 0;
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
