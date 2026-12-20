import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getBasic, getHeavy, getQ, getE, chargeMultiplier, techMaxForLayer,
  MoveKind,
} from '../src/weapon/skills.ts';
import { WeaponType as W } from '../src/weapon/types.ts';
import { CFG } from '../src/config.ts';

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

test('技力上限随层递增并在终点夹取', () => {
  assert.equal(techMaxForLayer(0), techMaxForLayer(1));
  assert.ok(techMaxForLayer(2) >= techMaxForLayer(1));
  assert.ok(techMaxForLayer(100) >= techMaxForLayer(2));
  assert.equal(techMaxForLayer(999), techMaxForLayer(100));
});

test('Q技能均为增益，消耗技力10', () => {
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    const q = getQ(w);
    assert.equal(q.techCost, 10);
    assert.ok(['damage', 'aspd', 'crack'].includes(q.buff));
    assert.ok(q.duration >= 20000);
  }
});

test('三武器 Q/E 冷却可显示，蓄力释放阈值 300ms', () => {
  assert.equal(CFG.player.chargeMinMs, 300);
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    assert.ok(getQ(w).cd > 0);
    assert.ok(getE(w).cd > 0);
  }
});

// -------- MoveKind 枚举完整性（审计第三步：枚举化） --------

test('MoveKind 枚举值完整覆盖 MoveDef，无遗漏、无重复', () => {
  const allMoves = [];
  for (const w of [W.KnightSword, W.Spear, W.Axe]) {
    allMoves.push(getBasic(w), getHeavy(w), getE(w));
  }
  const kinds = new Set(allMoves.map(m => m.kind));
  // 9 个 MoveDef（3×Basic + 3×Heavy + 3×E），每个应有独特 kind
  assert.equal(kinds.size, 9, `9 种招式应映射 9 个唯一 kind，实际 ${kinds.size}`);
  // 所有 kind 必须是 MoveKind 枚举合法值
  const legal = new Set(Object.values(MoveKind));
  kinds.forEach(k => assert.ok(legal.has(k), `kind ${k} 不在 MoveKind 枚举内`));
});

test('MoveKind 枚举值对应预期招式语义', () => {
  // 普攻
  assert.equal(getBasic(W.KnightSword).kind, MoveKind.Slash);
  assert.equal(getBasic(W.Spear).kind, MoveKind.Thrust);
  assert.equal(getBasic(W.Axe).kind, MoveKind.Spin);
  // 重击
  assert.equal(getHeavy(W.KnightSword).kind, MoveKind.Beam);
  assert.equal(getHeavy(W.Spear).kind, MoveKind.MultiThrust);
  assert.equal(getHeavy(W.Axe).kind, MoveKind.CrackGround);
  // E
  assert.equal(getE(W.KnightSword).kind, MoveKind.HolySword);
  assert.equal(getE(W.Spear).kind, MoveKind.HolyStance);
  assert.equal(getE(W.Axe).kind, MoveKind.Earthquake);
});
