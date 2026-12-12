import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotFromPoint, swapItemsIn } from '../src/slotLogic.js';

// 模拟 6列×4行背包，格子 38px + 间隙 3px，左上角世界坐标 (258, 96)
const layout = { left: 258, top: 96, cols: 6, rows: 4, cell: 38, gap: 3 };
const step = layout.cell + layout.gap; // 41

// 每个格子中心点 → 正确索引
test('格子中心坐标命中正确索引', () => {
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const px = layout.left + col * step + layout.cell / 2;
      const py = layout.top + row * step + layout.cell / 2;
      assert.equal(slotFromPoint(px, py, layout), row * 6 + col,
        `格子(${row},${col}) 中心应命中索引 ${row * 6 + col}`);
    }
  }
});

test('越界返回 null', () => {
  assert.equal(slotFromPoint(layout.left - 1, layout.top + 10, layout), null, '左侧越界');
  assert.equal(slotFromPoint(layout.left + 10, layout.top - 1, layout), null, '上方越界');
  const gw = 6 * step - 3, gh = 4 * step - 3;
  assert.equal(slotFromPoint(layout.left + gw + 5, layout.top + 10, layout), null, '右侧越界');
  assert.equal(slotFromPoint(layout.left + 10, layout.top + gh + 5, layout), null, '下方越界');
  assert.equal(slotFromPoint(-100, -100, layout), null, '远距越界');
});

test('格子间隙坐标不误判为越界（归入相邻格）', () => {
  // 第0格与第1格之间的间隙 x = left+38..left+41，step=41
  const gapX = layout.left + layout.cell + 1; // left+39
  const y = layout.top + layout.cell / 2;
  // floor(39/41)=0，间隙落在第0格一侧，属正常归属
  assert.equal(slotFromPoint(gapX, y, layout), 0);
  assert.equal(slotFromPoint(layout.left + step, y, layout), 1, '恰好跨入第1格');
});

test('拖拽交换：两格物品换位', () => {
  const items = ['骑士剑', '长枪', '巨斧', '', '', ''];
  assert.equal(swapItemsIn(items, 0, 3), true);
  assert.deepEqual(items, ['', '长枪', '巨斧', '骑士剑', '', '']);
});

test('交换：相同索引/越界/null 不改变数组', () => {
  const items = ['A', 'B', 'C'];
  assert.equal(swapItemsIn(items, 1, 1), false, '相同索引');
  assert.equal(swapItemsIn(items, 0, null), false, '目标为null');
  assert.equal(swapItemsIn(items, -1, 2), false, '负索引');
  assert.equal(swapItemsIn(items, 0, 99), false, '超出长度');
  assert.deepEqual(items, ['A', 'B', 'C'], '数组未被改动');
});

test('端到端：从格子0拖到格子8（第2行第3列）', () => {
  const items = Array.from({ length: 24 }, (_, i) => (i < 8 ? `物品${i}` : ''));
  const fromCell = { row: 0, col: 0 };
  const toCell = { row: 1, col: 2 };
  const from = slotFromPoint(
    layout.left + fromCell.col * step + layout.cell / 2,
    layout.top + fromCell.row * step + layout.cell / 2, layout);
  const to = slotFromPoint(
    layout.left + toCell.col * step + layout.cell / 2,
    layout.top + toCell.row * step + layout.cell / 2, layout);
  assert.equal(from, 0);
  assert.equal(to, 8);
  swapItemsIn(items, from, to);
  assert.equal(items[0], '');
  assert.equal(items[8], '物品0');
});
