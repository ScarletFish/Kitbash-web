import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBasic, getHeavy, getQ, getE, chargeMultiplier, techMaxForLayer,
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

test('招式视觉模组：三武器普攻各不相同，且招式均填写 fx', () => {
  const fx = new Set();
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    const moves = [getBasic(w), getHeavy(w), getQ(w), getE(w)];
    for (const m of moves.slice(0, 2).concat(moves[3])) {
      assert.ok(m.fx, `武器${w}招式${m.name}必须指定 fx`);
      fx.add(m.fx);
    }
  }
  assert.ok(fx.size >= 5, `至少五种视觉模组，实际 ${fx.size}`);
  assert.equal(getBasic(W.KnightSword).fx, 'slash');
  assert.equal(getBasic(W.Spear).fx, 'thrust');
  assert.equal(getBasic(W.Axe).fx, 'spin');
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

test('普攻为单击单段，倍率不再按三段拆分', () => {
  assert.equal(getBasic(W.KnightSword).mult, 1.0);
  assert.equal(getBasic(W.Spear).mult, 1.1);
  assert.equal(getBasic(W.Axe).mult, 1.3);
});

test('巨斧裂地砸为两段裂痕，范围明显大于平A', () => {
  const slam = getHeavy(W.Axe);
  const basic = getBasic(W.Axe);
  assert.equal(slam.segments.length, 2, '近段+远段两道裂痕');
  assert.ok(slam.segments[0].len < slam.segments[1].len, '远段更长');
  assert.ok(slam.segments[0].width > slam.segments[1].width, '近段更宽');
  assert.ok(slam.segments[1].len > basic.range * 3, '重击远段范围至少三倍于平A');
});

test('技力上限按层 20/40/60，超出层夹取', () => {
  assert.equal(techMaxForLayer(1), 20);
  assert.equal(techMaxForLayer(2), 40);
  assert.equal(techMaxForLayer(3), 60);
  assert.equal(techMaxForLayer(0), 20);
  assert.equal(techMaxForLayer(9), 60);
});

test('Q技能均为增益，消耗技力10', () => {
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    const q = getQ(w);
    assert.equal(q.techCost, 10);
    assert.ok(['damage', 'aspd', 'crack'].includes(q.buff));
    assert.ok(q.duration >= 20000);
  }
});
