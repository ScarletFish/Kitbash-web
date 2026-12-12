import test from 'node:test';
import assert from 'node:assert/strict';
import { gameState } from '../src/gameState.ts';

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

test('层级切换按 20/40/60 重置技力上限并回满', () => {
  gameState.setLayer(2);
  assert.equal(gameState.maxEnergy, 40);
  assert.equal(gameState.energy, 40);
  gameState.setLayer(3);
  assert.equal(gameState.maxEnergy, 60);
  assert.equal(gameState.energy, 60);
  gameState.setLayer(1);
  assert.equal(gameState.maxEnergy, 20);
  assert.equal(gameState.energy, 20);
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
