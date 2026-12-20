import test from 'node:test';
import assert from 'node:assert/strict';
import { gameState } from '../src/gameState.ts';
import { techMaxForLayer } from '../src/curves.ts';

test('字段变更通知订阅者，相同值不重复通知，退订后停发', () => {
  gameState.reset(1);
  let count = 0;
  const off = gameState.subscribe(() => { count++; });
  gameState.gold = 5;
  assert.equal(count, 1);
  gameState.gold = 5;
  assert.equal(count, 1);
  gameState.gold = 9;
  assert.equal(count, 2);
  off();
  gameState.gold = 10;
  assert.equal(count, 2);
});

test('层级切换按生效曲线重置技力上限并回满', () => {
  for (const layer of [2, 3, 1, 100]) {
    gameState.setLayer(layer);
    const expected = techMaxForLayer(layer);
    assert.equal(gameState.maxEnergy, expected);
    assert.equal(gameState.energy, expected);
  }
});

test('heal 不越过上限，spendTech 不足时不扣除', () => {
  gameState.reset(1);
  gameState.heal(100);
  assert.equal(gameState.hp, 20);
  assert.equal(gameState.spendTech(21), false);
  assert.equal(gameState.energy, 20);
  assert.equal(gameState.spendTech(10), true);
  assert.equal(gameState.energy, 10);
});
