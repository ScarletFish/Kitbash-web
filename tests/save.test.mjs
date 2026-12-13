import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, captureSave, parseSave, readSave, writeSave, clearSave, restoreSave, resetProgress, setRoomCleared,
} from '../src/save.ts';
import { gameState } from '../src/gameState.ts';
import { weaponState } from '../src/weapon/state.ts';
import { GemType as G, PartSlot as S, WeaponType as W } from '../src/weapon/types.ts';
import { PART_BAG_SIZE, GEM_BAG_SIZE } from '../src/weapon/inventoryModel.ts';

const store = new Map();
globalThis.localStorage = {
  getItem: k => store.has(k) ? store.get(k) : null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};

const part = (id, slot = S.Head, gems = 0) => ({
  id, weapon: W.KnightSword, slot, statValue: 12, socketCount: 3,
  gems: Array.from({ length: 4 }, (_, i) => i < gems ? G.Attack : null),
  isInitial: false,
});

function seedState() {
  resetProgress();
  gameState.setLayer(7);
  gameState.hp = 13;
  gameState.energy = 17;
  gameState.gold = 42;
  gameState.addKills();
  weaponState.inv.parts[0] = part(101, S.Head, 2);
  weaponState.inv.gems[0] = G.Chaos;
  weaponState.recalc();
}

test('存档快照包含完整进度与武器背包', () => {
  seedState();
  const save = captureSave();
  assert.equal(save.layer, 7);
  assert.equal(save.hp, 13);
  assert.equal(save.gold, 42);
  assert.equal(save.kills, 1);
  assert.equal(save.weapon.parts.length, PART_BAG_SIZE);
  assert.equal(save.weapon.gems.length, GEM_BAG_SIZE);
  assert.equal(save.weapon.parts[0].gems[0], G.Attack);
  assert.equal(save.weapon.gems[0], G.Chaos);
});

test('存档序列化后可还原，且保留超过 3 层的层数', () => {
  seedState();
  const save = parseSave(JSON.stringify(captureSave()));
  assert.ok(save);
  resetProgress();
  restoreSave(save);
  assert.equal(gameState.layer, 7);
  assert.equal(gameState.hp, 13);
  assert.equal(gameState.energy, 17);
  assert.equal(gameState.gold, 42);
  assert.equal(gameState.kills, 1);
  assert.equal(weaponState.inv.parts[0].id, 101);
  assert.equal(weaponState.inv.parts[0].gems[1], G.Attack);
  assert.equal(weaponState.inv.gems[0], G.Chaos);
  gameState.setLayer(7);
  assert.equal(gameState.energy, 17);
});

test('读档校验拒绝坏数据', () => {
  const good = captureSave();
  const broken = {
    version: 999,
    layer: 7, hp: 10, maxHp: 20, energy: 20, maxEnergy: 20, gold: 0, kills: 0,
    weapon: { starterGiven: false, equipped: [part(1), part(2, S.Mid), part(3, S.Rear), part(4, S.Tip)], parts: [], gems: [] },
  };
  assert.equal(parseSave(null), null);
  assert.equal(parseSave('not json'), null);
  assert.equal(parseSave(JSON.stringify({ ...good, version: 999 })), null);
  assert.equal(parseSave(JSON.stringify({ ...good, layer: 0 })), null);
  assert.equal(parseSave(JSON.stringify(broken)), null);
  const badGem = structuredClone(good);
  badGem.weapon.equipped[0].gems[0] = 99;
  assert.equal(parseSave(JSON.stringify(badGem)), null);
  const badPart = structuredClone(good);
  badPart.weapon.equipped[0] = { ...part(1), socketCount: 9 };
  assert.equal(parseSave(JSON.stringify(badPart)), null);
});

test('写档 / 读档 / 清档走 localStorage', () => {
  seedState();
  writeSave();
  assert.ok(store.has(SAVE_KEY));
  const loaded = readSave();
  assert.equal(loaded?.layer, 7);
  assert.equal(loaded?.weapon.gems[0], G.Chaos);
  clearSave();
  assert.equal(store.has(SAVE_KEY), false);
  assert.equal(readSave(), null);
});

test('进入新层后立即写档保留层数', () => {
  resetProgress();
  gameState.setLayer(2);
  writeSave();
  assert.equal(readSave()?.layer, 2);
});

test('清场状态随存档保留，读档后不会重刷怪物', () => {
  resetProgress();
  gameState.setLayer(2);
  setRoomCleared(true);
  writeSave();
  const loaded = readSave();
  assert.equal(loaded?.cleared, true);
  resetProgress();
  restoreSave(loaded);
  writeSave();
  assert.equal(readSave()?.cleared, true);
  const old = structuredClone(loaded);
  delete old.cleared;
  assert.equal(parseSave(JSON.stringify(old))?.cleared, false);
});
