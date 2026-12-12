import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBasic, getHeavy, getQ, getE, chargeMultiplier,
} from '../src/weapon/skills.ts';
import { WeaponType as W } from '../src/weapon/types.ts';

test('三武器各有普攻/重击/Q/E，招式名不重复', () => {
  const names = new Set();
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    const moves = [getBasic(w), getHeavy(w), getQ(w), getE(w)];
    assert.ok(moves.every(m => m && m.name && m.desc), `武器${w}四招齐全`);
    moves.forEach(m => names.add(`${w}:${m.name}`));
  }
  assert.equal(names.size, 12, '3武器×4招=12个独立招式');
});

test('三武器招式形态确实不同（不是换皮）', () => {
  const shapes = [W.KnightSword, W.Spear, W.Axe].map(w => `${getBasic(w).shape}/${getHeavy(w).shape}/${getE(w).shape}`);
  assert.equal(new Set(shapes).size, 3, '三套招式形状组合互不相同');
  assert.equal(getE(W.KnightSword).shape, 'circle', '剑E=范围落剑');
  assert.equal(getE(W.Spear).mult, 0, '枪E=无敌无伤害');
  assert.equal(getHeavy(W.Spear).hits, 4, '枪蓄力=四连刺');
});

test('蓄力倍率：剑收益高于其他武器，且在[1,2]区间', () => {
  assert.equal(chargeMultiplier(W.KnightSword, 0), 1);
  assert.equal(chargeMultiplier(W.KnightSword, 1), 2);
  assert.equal(chargeMultiplier(W.Spear, 1), 1.5);
  assert.ok(chargeMultiplier(W.Axe, 0.5) > 1 && chargeMultiplier(W.Axe, 0.5) < 2);
  // 超出范围被夹取
  assert.equal(chargeMultiplier(W.KnightSword, 5), 2);
  assert.equal(chargeMultiplier(W.KnightSword, -1), 1);
});

test('Q技能均为增益，消耗技力10', () => {
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    const q = getQ(w);
    assert.equal(q.techCost, 10);
    assert.ok(['damage', 'aspd', 'crack'].includes(q.buff));
    assert.ok(q.duration >= 20000);
  }
});
