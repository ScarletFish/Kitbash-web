/**
 * 背包纯逻辑：坐标换算 + 数据交换。
 * 不依赖 Phaser / DOM，便于用 node:test 直接 mock 测试。
 */

/**
 * 把场景世界坐标换算成背包格子索引。
 * @param {number} px  指针世界坐标 x
 * @param {number} py  指针世界坐标 y
 * @param {{left:number, top:number, cols:number, rows:number, cell:number, gap:number}} layout
 *        格子区左上角世界坐标 + 布局参数
 * @returns {number|null} 格子索引（0-based，行优先）；越界返回 null
 */
export function slotFromPoint(px, py, layout) {
  const { left, top, cols, rows, cell, gap } = layout;
  const gw = cols * cell + (cols - 1) * gap;
  const gh = rows * cell + (rows - 1) * gap;
  const lx = px - left;
  const ly = py - top;
  if (lx < 0 || ly < 0 || lx >= gw || ly >= gh) return null;

  const col = Math.floor(lx / (cell + gap));
  const row = Math.floor(ly / (cell + gap));
  if (col < 0 || col >= cols || row < 0 || row >= rows) return null;
  return row * cols + col;
}

/**
 * 交换数组中两个位置的元素（原地）。
 * @returns {boolean} 是否发生了有效交换
 */
export function swapItemsIn(arr, a, b) {
  if (a == null || b == null || a === b) return false;
  if (a < 0 || b < 0 || a >= arr.length || b >= arr.length) return false;
  const tmp = arr[a];
  arr[a] = arr[b];
  arr[b] = tmp;
  return true;
}
