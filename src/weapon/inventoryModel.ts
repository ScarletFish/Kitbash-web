// 部件/宝石背包数据模型：四部位装备栏（永远非空）+ 部件包 + 宝石包。
// 纯数据、零引擎依赖，可 mock 测试。
import {
  type GemType, type PartInstance, type WeaponType, type PartSlot,
} from './types';
import { makeInitialWeapon } from './catalog';

export const PART_BAG_SIZE = 60;
export const GEM_BAG_SIZE = 45;

export class WeaponInventory {
  /** 四部位装备栏，索引对应 PartSlot，永远非空 */
  equipped!: PartInstance[];
  /** 部件背包，null 表示空格 */
  parts!: (PartInstance | null)[];
  /** 宝石背包，null 表示空格 */
  gems!: (GemType | null)[];

  constructor(private readonly onChange?: () => void) {
    this.reset();
  }

  reset() {
    this.equipped = makeInitialWeapon();
    this.parts = Array(PART_BAG_SIZE).fill(null);
    this.gems = Array(GEM_BAG_SIZE).fill(null);
    this.onChange?.();
  }

  // ---------- 部件 ----------

  /** 把背包部件装到指定部位；原装备回填到背包该格（交换，保证四部位非空） */
  equipPart(bagIndex: number, slot: PartSlot): boolean {
    const incoming = this.parts[bagIndex];
    if (!incoming || incoming.slot !== slot) return false;
    const previous = this.equipped[slot];
    this.equipped[slot] = incoming;
    this.parts[bagIndex] = previous;
    this.onChange?.();
    return true;
  }

  /** 两个装备部位互换（保持四部位非空） */
  swapEquipped(a: PartSlot, b: PartSlot): boolean {
    if (a === b) return false;
    const tmp = this.equipped[a];
    this.equipped[a] = this.equipped[b];
    this.equipped[b] = tmp;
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
  socketGem(bagIndex: number, slot: PartSlot, socketIndex: number): boolean {
    const gem = this.gems[bagIndex];
    const part = this.equipped[slot];
    if (gem == null || !part) return false;
    if (socketIndex < 0 || socketIndex >= part.socketCount) return false;
    const previous = part.gems[socketIndex];
    part.gems[socketIndex] = gem;
    this.gems[bagIndex] = previous;
    this.onChange?.();
    return true;
  }

  /** 把装备部位槽位里的宝石拆回背包；背包满则不拆 */
  unsocketGem(slot: PartSlot, socketIndex: number): boolean {
    const part = this.equipped[slot];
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
  setWeaponType(type: WeaponType) {
    for (const p of this.equipped) p.weapon = type;
    this.onChange?.();
  }
}
