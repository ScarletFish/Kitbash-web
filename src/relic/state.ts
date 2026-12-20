// 遗物拼板状态（单例）：放置/取出/订阅重算。纯数据，零引擎依赖。
import { resolve } from './resolve';
import {
  canPlace as boardCanPlace, canPlaceExcluding, place as boardPlace, remove as boardRemove, usedCellCount,
} from './board';
import {
  emptyModifiers, type PlacedRelic, type RelicId, type RunModifiers,
} from './types';

class RelicState {
  private listeners = new Set<() => void>();
  placed: PlacedRelic[] = [];
  /** 已获得但未放置的遗物（取出 / 稍后放置） */
  stash: RelicId[] = [];
  mods: RunModifiers = emptyModifiers();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit() {
    this.listeners.forEach(fn => fn());
  }

  canPlace(id: RelicId, x: number, y: number, w: number, h: number): boolean {
    return boardCanPlace(this.placed, id, x, y, w, h);
  }

  /** 放置遗物；越界 / 重叠 / 形状不符时拒绝 */
  place(id: RelicId, x: number, y: number, w: number, h: number): boolean {
    const next = boardPlace(this.placed, id, x, y, w, h);
    if (!next) return false;
    this.placed = next;
    this.stash = this.stash.filter(s => s !== id);
    this.recalc();
    return true;
  }

  /** 取出遗物：格子立即释放，遗物转入待放置栏 */
  remove(id: RelicId): boolean {
    const next = boardRemove(this.placed, id);
    if (!next) return false;
    this.placed = next;
    if (!this.stash.includes(id)) this.stash.push(id);
    this.recalc();
    return true;
  }

  /** 拖拽换位：自身旧占格先释放再校验落点，单次 emit */
  move(id: RelicId, x: number, y: number, w: number, h: number): boolean {
    if (!canPlaceExcluding(this.placed, id, x, y, w, h)) return false;
    this.placed = [...this.placed.filter(r => r.id !== id), { id, x, y, w, h }];
    this.recalc();
    return true;
  }

  /** 收进待放置栏（Boss 奖励空间不足时） */
  addToStash(id: RelicId): boolean {
    if (this.placed.some(r => r.id === id) || this.stash.includes(id)) return false;
    this.stash.push(id);
    this.recalc();
    return true;
  }

  /** 已占用格数（如 8/12） */
  get usedCells(): number {
    return usedCellCount(this.placed);
  }

  get count(): number {
    return this.placed.length;
  }

  /** 从存档恢复板材与待放置栏 */
  restore(placed: readonly PlacedRelic[], stash: readonly RelicId[] = []) {
    this.placed = placed.map(r => ({ ...r }));
    this.stash = stash.slice();
    this.recalc();
  }

  /** 新开一局清空板材 */
  reset() {
    this.placed = [];
    this.stash = [];
    this.recalc();
  }

  private recalc() {
    this.mods = resolve(this.placed);
    this.emit();
  }
}

export const relicState = new RelicState();
