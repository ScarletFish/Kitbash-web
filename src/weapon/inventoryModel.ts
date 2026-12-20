// 部件/宝石背包数据模型：两套装备栏（各四部位）+ 部件包 + 宝石包。
// 纯数据、零引擎依赖，可 mock 测试。
import {
  type GemType, type PartInstance, type WeaponType, type PartSlot,
  WeaponType as WT,
} from './types';
import { makeInitialWeapon } from './catalog';

export const PART_BAG_SIZE = 60;
export const GEM_BAG_SIZE = 45;
export const LOADOUT_COUNT = 2;

export class WeaponInventory {
  /** 两套装备栏，每套索引对应 PartSlot；同一时刻只有 activeLoadout 生效 */
  loadouts!: (PartInstance | null)[][];
  activeLoadout = 0;
  /** 部件背包，null 表示空格 */
  parts!: (PartInstance | null)[];
  /** 宝石背包，null 表示空格 */
  gems!: (GemType | null)[];

  constructor(private readonly onChange?: () => void) {
    this.reset();
  }

  reset() {
    this.loadouts = [
      makeInitialWeapon(WT.KnightSword),
      makeInitialWeapon(WT.Spear),
    ];
    this.activeLoadout = 0;
    this.parts = Array(PART_BAG_SIZE).fill(null);
    this.gems = Array(GEM_BAG_SIZE).fill(null);
    this.onChange?.();
  }

  /** 当前生效的四部位 */
  get equipped(): (PartInstance | null)[] {
    return this.loadouts[this.activeLoadout];
  }

  /** 指定套装的四部位 */
  loadoutAt(index: number): (PartInstance | null)[] {
    return this.loadouts[index] ?? this.equipped;
  }

  /** 四部位齐全才可生效 */
  isLoadoutComplete(index: number): boolean {
    const set = this.loadouts[index];
    return !!set && set.length === 4 && set.every(p => p != null);
  }

  /** 切换生效套装；只改索引，两套内容各自保留 */
  setActiveLoadout(index: number): boolean {
    if (index < 0 || index >= LOADOUT_COUNT || index === this.activeLoadout) return false;
    this.activeLoadout = index;
    this.onChange?.();
    return true;
  }

  // ---------- 部件 ----------

  /** 把背包部件装到指定套装的对应部位；原装备回填到背包该格 */
  equipPart(bagIndex: number, slot: PartSlot, loadout = this.activeLoadout): boolean {
    const set = this.loadoutAt(loadout);
    const incoming = this.parts[bagIndex];
    if (!incoming || incoming.slot !== slot) return false;
    const previous = set[slot] ?? null;
    set[slot] = incoming;
    this.parts[bagIndex] = previous;
    this.onChange?.();
    return true;
  }

  /** 两个装备部位互换（保持四部位非空） */
  swapEquipped(a: PartSlot, b: PartSlot, loadout = this.activeLoadout): boolean {
    if (a === b) return false;
    const set = this.loadoutAt(loadout);
    const tmp = set[a];
    set[a] = set[b];
    set[b] = tmp;
    this.onChange?.();
    return true;
  }

  /** 把未生效套装里的部件取回背包，背包满则不取 */
  takeFromLoadout(loadout: number, slot: PartSlot): boolean {
    if (loadout === this.activeLoadout) return false;
    const set = this.loadouts[loadout];
    const part = set?.[slot];
    if (!part) return false;
    const empty = this.parts.indexOf(null);
    if (empty < 0) return false;
    this.parts[empty] = part;
    set[slot] = null;
    this.onChange?.();
    return true;
  }

  /** 部件入包，满则返回 false */
  addPart(part: PartInstance): boolean {
    const idx = this.parts.indexOf(null);
    if (idx < 0) return false;
    this.parts[idx] = part;
    this.onChange?.();
    return true;
  }

  /** 销毁背包部件 */
  destroyPart(bagIndex: number): boolean {
    if (bagIndex < 0 || bagIndex >= PART_BAG_SIZE || !this.parts[bagIndex]) return false;
    this.parts[bagIndex] = null;
    this.onChange?.();
    return true;
  }

  // ---------- 宝石镶嵌 ----------

  /** 把背包宝石镶到某部位的槽位；槽里已有宝石则回填背包同一格 */
  socketGem(bagIndex: number, slot: PartSlot, socketIndex: number, loadout = this.activeLoadout): boolean {
    const gem = this.gems[bagIndex];
    const part = this.loadoutAt(loadout)[slot];
    if (gem == null || !part) return false;
    if (socketIndex < 0 || socketIndex >= part.socketCount) return false;
    const previous = part.gems[socketIndex];
    part.gems[socketIndex] = gem;
    this.gems[bagIndex] = previous;
    this.onChange?.();
    return true;
  }

  /** 把装备部位槽位里的宝石拆回背包；背包满则不拆 */
  unsocketGem(slot: PartSlot, socketIndex: number, loadout = this.activeLoadout): boolean {
    const part = this.loadoutAt(loadout)[slot];
    if (!part || socketIndex < 0 || socketIndex >= part.socketCount) return false;
    const gem = part.gems[socketIndex];
    if (gem == null) return false;
    const empty = this.gems.indexOf(null);
    if (empty < 0) return false;
    this.gems[empty] = gem;
    part.gems[socketIndex] = null;
    this.onChange?.();
    return true;
  }

  /** 宝石入包 */
  addGem(gem: GemType): boolean {
    const idx = this.gems.indexOf(null);
    if (idx < 0) return false;
    this.gems[idx] = gem;
    this.onChange?.();
    return true;
  }

  /** 销毁背包宝石 */
  destroyGem(bagIndex: number): boolean {
    if (bagIndex < 0 || bagIndex >= GEM_BAG_SIZE || this.gems[bagIndex] == null) return false;
    this.gems[bagIndex] = null;
    this.onChange?.();
    return true;
  }

  // ---------- 换整套武器 ----------

  /** 换武器：四部位整套换成指定类型，保留词条/槽/宝石，仅改 weapon 字段 */
  setWeaponType(type: WeaponType, loadout = this.activeLoadout) {
    for (const p of this.loadoutAt(loadout)) {
      if (p) p.weapon = type;
    }
    this.onChange?.();
  }
}
