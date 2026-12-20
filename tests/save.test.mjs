import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, captureSave, parseSave, readSave, writeSave, clearSave, restoreSave, resetProgress, setRoomCleared,
} from '../src/save.ts';
import { gameState } from '../src/gameState.ts';
import { weaponState } from '../src/weapon/state.ts';
import { relicState } from '../src/relic/state.ts';
import { RelicId as R } from '../src/relic/types.ts';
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
  assert.equal(save.weapon.loadouts.length, 2);
  assert.equal(save.weapon.activeLoadout, 0);
  assert.equal(save.weapon.loadouts[0][0].weapon, W.KnightSword);
  assert.equal(save.weapon.loadouts[1][0].weapon, W.Spear);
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
  assert.equal(weaponState.inv.loadouts.length, 2);
  assert.equal(weaponState.inv.loadouts[1][0].weapon, W.Spear);
  gameState.setLayer(7);
  assert.equal(gameState.energy, 17);
});

test('v1 存档迁移：套装 A 保留原装备，套装 B 补初始长枪', () => {
  resetProgress();
  const v1 = {
    version: 1,
    layer: 3, hp: 11, maxHp: 20, energy: 20, maxEnergy: 20, gold: 7, kills: 2, cleared: false,
    weapon: {
      starterGiven: true,
      equipped: [part(201, S.Head), part(202, S.Mid), part(203, S.Rear), part(204, S.Tip)],
      parts: [],
      gems: [],
    },
  };
  const parsed = parseSave(JSON.stringify(v1));
  assert.ok(parsed);
  assert.equal(parsed.version, 3);
  assert.deepEqual(parsed.relics, [], 'v1 迁移补空板材');
  assert.equal(parsed.weapon.loadouts.length, 2);
  assert.equal(parsed.weapon.activeLoadout, 0);
  assert.equal(parsed.weapon.loadouts[0][0].id, 201);
  assert.equal(parsed.weapon.loadouts[1][0].weapon, W.Spear);
  assert.ok(parsed.weapon.loadouts[1].every(p => p && p.isInitial));

  restoreSave(parsed);
  assert.equal(weaponState.inv.loadouts[0][1].id, 202);
  assert.equal(weaponState.inv.loadouts[1][S.Head].weapon, W.Spear);
});

test('v2 存档迁移：遗物补空板材', () => {
  resetProgress();
  const v2 = structuredClone(captureSave());
  v2.version = 2;
  delete v2.relics;
  const parsed = parseSave(JSON.stringify(v2));
  assert.ok(parsed);
  assert.equal(parsed.version, 3);
  assert.deepEqual(parsed.relics, []);
});

test('遗物板材写入存档并可完整还原', () => {
  resetProgress();
  assert.equal(relicState.place(R.FullSocket, 0, 0, 2, 2), true);
  assert.equal(relicState.place(R.Ember, 3, 2, 1, 1), true);
  const save = captureSave();
  assert.equal(save.relics.length, 2);

  const parsed = parseSave(JSON.stringify(save));
  assert.ok(parsed);
  assert.deepEqual(parsed.relics, save.relics);

  resetProgress();
  assert.equal(relicState.count, 0);
  restoreSave(parsed);
  assert.equal(relicState.count, 2);
  assert.equal(relicState.usedCells, 5);
  assert.equal(relicState.placed[0].id, R.FullSocket);
});

test('坏遗物板材被读档拒绝', () => {
  resetProgress();
  const good = captureSave();
  const withRelics = relics => ({ ...structuredClone(good), version: 3, relics });
  assert.equal(parseSave(JSON.stringify(withRelics([{ id: 99, x: 0, y: 0, w: 1, h: 1 }]))), null, '未知 id');
  assert.equal(parseSave(JSON.stringify(withRelics([{ id: R.ChainSwap, x: 3, y: 0, w: 2, h: 1 }]))), null, '越界');
  assert.equal(parseSave(JSON.stringify(withRelics([{ id: R.FullSocket, x: 0, y: 0, w: 2, h: 1 }]))), null, '形状不符');
  assert.equal(parseSave(JSON.stringify(withRelics([
    { id: R.Ember, x: 0, y: 0, w: 1, h: 1 },
    { id: R.Goldsmith, x: 0, y: 0, w: 1, h: 1 },
  ]))), null, '互相重叠');
  assert.ok(parseSave(JSON.stringify(withRelics([{ id: R.Ember, x: 0, y: 0, w: 1, h: 1 }]))));
});

test('待放置遗物写入存档并可还原', () => {
  resetProgress();
  assert.equal(relicState.place(R.Ember, 0, 0, 1, 1), true);
  assert.equal(relicState.place(R.ChainSwap, 0, 1, 2, 1), true);
  assert.equal(relicState.remove(R.ChainSwap), true);
  const save = captureSave();
  assert.deepEqual(save.relicStash, [R.ChainSwap]);

  const parsed = parseSave(JSON.stringify(save));
  assert.ok(parsed);
  resetProgress();
  assert.deepEqual(relicState.stash, []);
  restoreSave(parsed);
  assert.deepEqual(relicState.stash, [R.ChainSwap]);
  assert.equal(relicState.count, 1);
});

test('坏待放置栏被读档拒绝，旧 v3 缺字段补空', () => {
  resetProgress();
  const good = captureSave();
  const withStash = stash => ({ ...structuredClone(good), version: 3, relics: [], relicStash: stash });
  assert.equal(parseSave(JSON.stringify(withStash([99]))), null, '未知 id');
  assert.equal(parseSave(JSON.stringify(withStash([R.Ember, R.Ember]))), null, '重复');
  assert.ok(parseSave(JSON.stringify(withStash([R.Ember]))));

  const legacy = structuredClone(good);
  legacy.version = 3;
  legacy.relics = [];
  delete legacy.relicStash;
  assert.deepEqual(parseSave(JSON.stringify(legacy)).relicStash, [], '缺字段补空');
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
  badGem.weapon.loadouts[0][0].gems[0] = 99;
  assert.equal(parseSave(JSON.stringify(badGem)), null);
  const badPart = structuredClone(good);
  badPart.weapon.loadouts[0][0] = { ...part(1), socketCount: 9 };
  assert.equal(parseSave(JSON.stringify(badPart)), null);
  const badActive = structuredClone(good);
  badActive.weapon.activeLoadout = 5;
  assert.equal(parseSave(JSON.stringify(badActive)), null);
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
