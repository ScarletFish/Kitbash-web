import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gemSellValue, partSellValue, refreshCost, rollGoods, SHOP_POOL,
  purchase,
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

test('金匠遗物下调刷新费，最低 1 金', () => {
  assert.equal(refreshCost(0, -1), 3);
  assert.equal(refreshCost(3, -1), 9);
  assert.equal(refreshCost(5, -20), 1);
});

test('刷新商品：数量正确、不重复、可注入 rng', () => {
  const goods = rollGoods(4, () => 0);
  assert.equal(goods.length, 4);
  assert.equal(new Set(goods.map(g => g.key)).size, 4);
  assert.ok(goods.every(g => SHOP_POOL.includes(g)));
});

// -------- purchase 纯函数 --------

function mkInput(item, overrides = {}) {
  return {
    item,
    gold: 100,
    weaponType: W.KnightSword,
    layer: 1,
    partBagFull: false,
    gemBagFull: false,
    ...overrides,
  };
}

const potion = SHOP_POOL.find(i => i.kind === 'potion');
const gemAtk = SHOP_POOL.find(i => i.key === 'gem-atk');
const partBox = SHOP_POOL.find(i => i.kind === 'part');

test('purchase: 金币不足 → 返回 insufficient_gold，不生成产物', () => {
  const r = purchase(mkInput(gemAtk, { gold: 10 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'insufficient_gold');
  assert.equal(r.goldDelta, 0);
  assert.equal(r.artifact, undefined);
});

test('purchase: 宝石背包满 → 返回 bag_full', () => {
  const r = purchase(mkInput(gemAtk, { gemBagFull: true, gold: 100 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'bag_full');
});

test('purchase: 部件背包满 → 返回 bag_full', () => {
  const r = purchase(mkInput(partBox, { partBagFull: true, gold: 100 }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'bag_full');
});

test('purchase: 正常购买药水 → 返回 goldDelta=-price, potionHeal=8', () => {
  const r = purchase(mkInput(potion));
  assert.equal(r.ok, true);
  assert.equal(r.goldDelta, -potion.price);
  assert.equal(r.artifact.kind, 'potion');
  assert.equal(r.artifact.potionHeal, 8);
});

test('purchase: 正常购买宝石 → 返回 gem 类型正确', () => {
  const r = purchase(mkInput(gemAtk));
  assert.equal(r.ok, true);
  assert.equal(r.goldDelta, -gemAtk.price);
  assert.equal(r.artifact.kind, 'gem');
  assert.equal(r.artifact.gem, G.Attack);
});

test('purchase: 正常购买部件箱 → 返回随机部件，slot 合法 0~3', () => {
  const r = purchase(mkInput(partBox));
  assert.equal(r.ok, true);
  assert.equal(r.goldDelta, -partBox.price);
  assert.equal(r.artifact.kind, 'part');
  const p = r.artifact.part;
  assert.ok([0, 1, 2, 3].includes(p.slot), `slot 必须是 0-3，实际 ${p.slot}`);
  assert.equal(p.weapon, W.KnightSword);
  assert.ok(p.statValue >= 1 && p.statValue <= 10, `statValue 随 layer 应在区间内`);
  assert.ok(p.socketCount >= 1 && p.socketCount <= 2);
  assert.equal(p.gems.length, 4);
});

test('purchase: 部件随层数词条增高（layer 1 vs layer 3）', () => {
  const low = purchase(mkInput(partBox, { layer: 1, rng: () => 0 })).artifact.part.statValue;
  const high = purchase(mkInput(partBox, { layer: 3, rng: () => 0 })).artifact.part.statValue;
  assert.ok(high > low, `layer 3 词条(${high})应高于 layer 1(${low})`);
});

test('purchase: 可注入确定性 rng（测试用例可复现）', () => {
  const rngA = () => 0.1;
  const rngB = () => 0.1;
  const a = purchase(mkInput(partBox, { rng: rngA })).artifact.part;
  const b = purchase(mkInput(partBox, { rng: rngB })).artifact.part;
  assert.deepEqual(a, b, '同 rng 输入应产出相同部件');
});
