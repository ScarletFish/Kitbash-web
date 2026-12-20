// 4×3 拼板占格纯函数：边界、重叠、相邻、取出。零引擎依赖。
import { BOARD_COLS, BOARD_ROWS, type PlacedRelic, type RelicId } from './types';
import { fitsShape, relicDef } from './catalog';

export interface RelicCell {
  x: number;
  y: number;
}

/** 左上角 + 尺寸展开成占用的所有格子 */
export function cellsOf(r: Pick<PlacedRelic, 'x' | 'y' | 'w' | 'h'>): RelicCell[] {
  const cells: RelicCell[] = [];
  for (let dy = 0; dy < r.h; dy++) {
    for (let dx = 0; dx < r.w; dx++) cells.push({ x: r.x + dx, y: r.y + dy });
  }
  return cells;
}

/** 尺寸完全落在板内 */
export function withinBoard(x: number, y: number, w: number, h: number): boolean {
  return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= BOARD_COLS && y + h <= BOARD_ROWS;
}

/** 12 格占用位图，索引 y * 列数 + x */
export function occupiedMask(placed: readonly PlacedRelic[]): boolean[] {
  const mask = Array<boolean>(BOARD_COLS * BOARD_ROWS).fill(false);
  for (const r of placed) {
    for (const c of cellsOf(r)) mask[c.y * BOARD_COLS + c.x] = true;
  }
  return mask;
}

/** 放置校验：形状匹配、板内、同一遗物不重复、不与他人重叠 */
export function canPlace(
  placed: readonly PlacedRelic[],
  id: RelicId,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(w) || !Number.isInteger(h)) return false;
  if (!withinBoard(x, y, w, h)) return false;
  if (!fitsShape(relicDef(id), w, h)) return false;
  if (placed.some(r => r.id === id)) return false;
  const mask = occupiedMask(placed);
  return cellsOf({ x, y, w, h }).every(c => !mask[c.y * BOARD_COLS + c.x]);
}

/** 拖拽换位校验：忽略 id 自身的旧占格（拿在手上时格子已释放），其余同 canPlace */
export function canPlaceExcluding(
  placed: readonly PlacedRelic[],
  id: RelicId,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(w) || !Number.isInteger(h)) return false;
  if (!withinBoard(x, y, w, h)) return false;
  if (!fitsShape(relicDef(id), w, h)) return false;
  const mask = occupiedMask(placed.filter(r => r.id !== id));
  return cellsOf({ x, y, w, h }).every(c => !mask[c.y * BOARD_COLS + c.x]);
}

/** 放置成功返回新板材（不可变），失败返回 null */
export function place(
  placed: readonly PlacedRelic[],
  id: RelicId,
  x: number,
  y: number,
  w: number,
  h: number,
): PlacedRelic[] | null {
  if (!canPlace(placed, id, x, y, w, h)) return null;
  return [...placed, { id, x, y, w, h }];
}

/** 取出遗物：返回新板材，未找到返回 null */
export function remove(placed: readonly PlacedRelic[], id: RelicId): PlacedRelic[] | null {
  if (!placed.some(r => r.id === id)) return null;
  return placed.filter(r => r.id !== id);
}

export function findRelic(placed: readonly PlacedRelic[], id: RelicId): PlacedRelic | undefined {
  return placed.find(r => r.id === id);
}

/** 正交相邻（共享一条边）判定；对角不算 */
export function isAdjacent(a: PlacedRelic, b: PlacedRelic): boolean {
  return cellsOf(a).some(ca => cellsOf(b).some(cb => Math.abs(ca.x - cb.x) + Math.abs(ca.y - cb.y) === 1));
}

/** 第 index 件遗物同 tag 的正交邻居数 */
export function sameTagNeighborCount(placed: readonly PlacedRelic[], index: number): number {
  const self = placed[index];
  if (!self) return 0;
  const tag = relicDef(self.id).tag;
  let count = 0;
  for (let i = 0; i < placed.length; i++) {
    if (i === index) continue;
    if (relicDef(placed[i].id).tag !== tag) continue;
    if (isAdjacent(self, placed[i])) count++;
  }
  return count;
}

/** 已占用格数 */
export function usedCellCount(placed: readonly PlacedRelic[]): number {
  return placed.reduce((sum, r) => sum + r.w * r.h, 0);
}
