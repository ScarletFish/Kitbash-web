import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enemyCountForWave, enemyStatsForLayer } from '../src/enemyStats.ts';
import { applyCurveOverrides, enemyCountForLayer, resetCurveOverrides } from '../src/curves.ts';

test('第 1 层敌人属性等于 config 基础值', () => {
  assert.deepEqual(enemyStatsForLayer('melee', 1), { hp: 20, damage: 4, speed: 46 });
  assert.deepEqual(enemyStatsForLayer('archer', 1), { hp: 14, damage: 3, speed: 34 });
  assert.deepEqual(enemyStatsForLayer('bomber', 1), { hp: 26, damage: 6, speed: 40 });
  assert.deepEqual(enemyStatsForLayer('boss', 1), { hp: 200, damage: 9, speed: 30 });
});

test('关键帧层按曲线倍率结算并取整', () => {
  assert.deepEqual(enemyStatsForLayer('melee', 50), { hp: 440, damage: 24, speed: 55.2 });
  assert.deepEqual(enemyStatsForLayer('boss', 50), { hp: 4400, damage: 54, speed: 36 });
});

test('100 层达到终点值，之后夹取不再增长', () => {
  assert.deepEqual(enemyStatsForLayer('melee', 100), { hp: 840, damage: 40, speed: 62.1 });
  assert.deepEqual(enemyStatsForLayer('melee', 999), enemyStatsForLayer('melee', 100));
  assert.deepEqual(enemyStatsForLayer('boss', 100), { hp: 8400, damage: 90, speed: 40.5 });
  assert.deepEqual(enemyStatsForLayer('boss', 999), enemyStatsForLayer('boss', 100));
});

test('属性随层单调递增', () => {
  for (const kind of ['melee', 'archer', 'bomber', 'boss']) {
    let prev = enemyStatsForLayer(kind, 1);
    for (let layer = 2; layer <= 999; layer++) {
      const cur = enemyStatsForLayer(kind, layer);
      assert.ok(cur.hp >= prev.hp, `${kind} 第 ${layer} 层血量不应下降`);
      assert.ok(cur.damage >= prev.damage, `${kind} 第 ${layer} 层伤害不应下降`);
      assert.ok(cur.speed >= prev.speed, `${kind} 第 ${layer} 层速度不应下降`);
      prev = cur;
    }
  }
});

test('运行时覆盖曲线后，敌人属性随之变化；reset 恢复加载态', () => {
  const baseline = enemyStatsForLayer('melee', 1);
  try {
    applyCurveOverrides({ enemyHp: { interp: 'linear', points: [{ x: 1, y: 10 }] } });
    assert.equal(enemyStatsForLayer('melee', 1).hp, 200);
  } finally {
    resetCurveOverrides();
  }
  assert.deepEqual(enemyStatsForLayer('melee', 1), baseline);
});

test('Boss 层小怪数按 60% 生成，普通层不变', () => {
  assert.equal(enemyCountForWave(1), enemyCountForLayer(1));
  assert.equal(enemyCountForWave(99), Math.max(1, Math.round(enemyCountForLayer(99) * 0.6)));
  assert.equal(enemyCountForWave(99), 42);
  assert.equal(enemyCountForWave(100), enemyCountForLayer(100));
  assert.equal(enemyCountForWave(100), 70);
  assert.ok(enemyCountForWave(3) < enemyCountForLayer(3));
});
