import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rollStatValue, rollSocketCount, rollGem, rollPart, makeInitialWeapon, resetPartIds,
} from '../src/weapon/catalog.ts';
import {
  calculateStats, damageTaken, lifesteal, rollDamage,
  chaosBonus, purityBonus, typeDistribution, currentWeaponType,
} from '../src/weapon/runtime.ts';
import { PartSlot as S, GemType as G, WeaponType as W } from '../src/weapon/types.ts';
import { dropTierForLayer } from '../src/curves.ts';

// 固定种子 RNG（mulberry32），保证概率测试可复现
function seeded(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const part = (weapon, slot, statValue, socketCount, gems = []) => ({
  id: 1, weapon, slot, statValue, socketCount,
  gems: [gems[0] ?? null, gems[1] ?? null, gems[2] ?? null, gems[3] ?? null],
  isInitial: false,
});

test('概率抽取：同种子完全可复现', () => {
  const a = seeded(42), b = seeded(42);
  const seqA = Array.from({ length: 20 }, () => [rollStatValue(S.Mid, 2, a), rollSocketCount(2, a), rollGem(a)]);
  const seqB = Array.from({ length: 20 }, () => [rollStatValue(S.Mid, 2, b), rollSocketCount(2, b), rollGem(b)]);
  assert.deepEqual(seqA, seqB);
});

test('词条档位由曲线决定，档位合法且抽取可复现', () => {
  for (let layer = 1; layer <= 100; layer++) {
    const tier = dropTierForLayer(layer);
    assert.ok(tier >= 0 && tier <= 2, `第 ${layer} 层档位 ${tier} 超出概率表行号`);
  }
  const a = seeded(1), b = seeded(1);
  const seqA = Array.from({ length: 100 }, () => rollStatValue(S.Mid, 9, a));
  const seqB = Array.from({ length: 100 }, () => rollStatValue(S.Mid, 9, b));
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every(v => v >= 1 && v <= 10));
});

test('初始武器：四部位齐全、无词条无槽', () => {
  const w = makeInitialWeapon();
  assert.equal(w.length, 4);
  assert.deepEqual(w.map(p => p.slot), [S.Head, S.Mid, S.Rear, S.Tip]);
  assert.ok(w.every(p => p.statValue === 0 && p.socketCount === 0 && p.isInitial));
});

test('四部位词条正确汇总', () => {
  const parts = [
    part(W.KnightSword, S.Head, 20, 0),
    part(W.KnightSword, S.Mid, 5, 0),
    part(W.KnightSword, S.Rear, 30, 0),
    part(W.KnightSword, S.Tip, 25, 0),
  ];
  const s = calculateStats(parts);
  assert.equal(s.bonusHealth, 20);
  assert.equal(s.bonusAttack, 5);
  assert.equal(s.bonusDefensePercent, 30);
  assert.equal(s.bonusAttackSpeedPercent, 25);
});

test('数值宝石效果累加', () => {
  const parts = [
    part(W.KnightSword, S.Mid, 5, 4, [G.Attack, G.Attack, G.Lifesteal, G.Alchemy]),
    part(W.KnightSword, S.Head, 10, 1, [G.Health]),
  ];
  const s = calculateStats(parts);
  assert.equal(s.bonusAttack, 5 + 3 + 3, '两颗攻击宝石各+3');
  assert.equal(s.bonusLifestealPercent, 10);
  assert.equal(s.alchemyGoldPerKill, 5);
  assert.equal(s.bonusHealth, 10 + 10);
});

test('机制宝石同种只生效一颗', () => {
  // 两颗混沌宝石应只结算一次
  const parts = [
    part(W.KnightSword, S.Mid, 0, 1, [G.Chaos]),
    part(W.Spear, S.Rear, 0, 1, [G.Chaos]),
    part(W.KnightSwordxe, S.Tip, 0, 0),
    part(W.KnightSword, S.Head, 0, 0),
  ];
  const kinds = typeDistribution(parts).size; // 3 种类型
  const expectedChaos = kinds >= 3 ? 10 : kinds === 2 ? 6 : 0;
  const s = calculateStats(parts);
  assert.equal(s.bonusAttack, expectedChaos, '混沌只算一次');
});

test('修复：混沌宝石在 3 武器 4 部位下能真实生效', () => {
  // 2 种类型 → +6；3 种类型 → +10；1 种 → 0（鸽笼 bug 已修）
  const twoKinds = [part(W.KnightSword, S.Head, 0, 0), part(W.KnightSword, S.Mid, 0, 0), part(W.Spear, S.Rear, 0, 0), part(W.Spear, S.Tip, 0, 0)];
  const threeKinds = [part(W.KnightSword, S.Head, 0, 0), part(W.Spear, S.Mid, 0, 0), part(W.Axe, S.Rear, 0, 0), part(W.KnightSword, S.Tip, 0, 0)];
  const oneKind = [part(W.KnightSword, S.Head, 0, 0), part(W.KnightSword, S.Mid, 0, 0), part(W.KnightSword, S.Rear, 0, 0), part(W.KnightSword, S.Tip, 0, 0)];
  assert.equal(chaosBonus(twoKinds), 6);
  assert.equal(chaosBonus(threeKinds), 10);
  assert.equal(chaosBonus(oneKind), 0);
});

test('精纯宝石：全同类型 +12，混搭 0', () => {
  const pure = [part(W.KnightSword, S.Head, 0, 0), part(W.KnightSword, S.Mid, 0, 0), part(W.KnightSword, S.Rear, 0, 0), part(W.KnightSword, S.Tip, 0, 0)];
  const mixed = [part(W.KnightSword, S.Head, 0, 0), part(W.Spear, S.Mid, 0, 0), part(W.KnightSword, S.Rear, 0, 0), part(W.KnightSword, S.Tip, 0, 0)];
  assert.equal(purityBonus(pure), 12);
  assert.equal(purityBonus(mixed), 0);
});

test('招式武器类型由首部位决定', () => {
  const parts = [part(W.Spear, S.Head, 0, 0), part(W.KnightSwordxe, S.Mid, 0, 0)];
  assert.equal(currentWeaponType(parts), W.Spear);
});

test('伤害规则：防御向下取整、上限90%；吸血向上取整', () => {
  assert.equal(damageTaken(10, 0), 10);
  assert.equal(damageTaken(10, 25), 7, '10×0.75=7.5→7');
  assert.equal(damageTaken(100, 90), 10);
  assert.equal(damageTaken(100, 200), 10, '防御上限90%');
  assert.equal(lifesteal(9, 10), 1, '0.9→1');
  assert.equal(lifesteal(0, 10), 0);
  assert.equal(rollDamage(10, 1.5), 15);
});

test('掉落部件：槽数在 0~4、词条值在合法区间', () => {
  resetPartIds();
  const rng = seeded(7);
  for (let i = 0; i < 100; i++) {
    const slot = [S.Head, S.Mid, S.Rear, S.Tip][i % 4];
    const p = rollPart(slot, W.KnightSword, 2, rng);
    assert.ok(p.socketCount >= 0 && p.socketCount <= 4);
    assert.equal(p.gems.length, 4);
    assert.ok(p.statValue >= 1 && p.statValue <= 60);
  }
});
