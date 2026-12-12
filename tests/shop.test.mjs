import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gemSellValue, partSellValue, refreshCost, rollGoods, SHOP_POOL,
} from '../src/weapon/shop.ts';
import { GemType as G, WeaponType as W, PartSlot as S } from '../src/weapon/types.ts';

const part = (statValue, socketCount, gems = 0) => ({
  id: 1, weapon: W.KnightSword, slot: S.Head, statValue, socketCount,
  gems: Array.from({ length: 4 }, (_, i) => (i < gems ? G.Attack : null)),
  isInitial: false,
});

test('宝石卖出价：机制宝石 8，数值宝石 5', () => {
  assert.equal(gemSellValue(G.Chaos), 8);
  assert.equal(gemSellValue(G.Purity), 8);
  assert.equal(gemSellValue(G.Attack), 5);
  assert.equal(gemSellValue(G.Alchemy), 5);
});

test('部件卖出价 = 基础 + 词条 + 宝石槽 + 已镶宝石', () => {
  assert.equal(partSellValue(part(5, 0)), 3 + 2 + 0 + 0);
  assert.equal(partSellValue(part(20, 4, 2)), 3 + 8 + 8 + 10);
});

test('刷新费用递增：首刷 4，每次 +2', () => {
  assert.equal(refreshCost(0), 4);
  assert.equal(refreshCost(1), 6);
  assert.equal(refreshCost(3), 10);
});

test('刷新商品：数量正确、不重复、可注入 rng', () => {
  const goods = rollGoods(4, () => 0);
  assert.equal(goods.length, 4);
  assert.equal(new Set(goods.map(g => g.key)).size, 4);
  assert.ok(goods.every(g => SHOP_POOL.includes(g)));
});
