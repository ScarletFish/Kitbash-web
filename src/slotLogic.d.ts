export interface SlotLayout {
  left: number;
  top: number;
  cols: number;
  rows: number;
  cell: number;
  gap: number;
}
export function slotFromPoint(px: number, py: number, layout: SlotLayout): number | null;
export function swapItemsIn<T>(arr: T[], a: number | null, b: number | null): boolean;
