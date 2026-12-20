import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WeaponInventory, PART_BAG_SIZE, GEM_BAG_SIZE } from '../src/weapon/inventoryModel.ts';
import { PartSlot as S, GemType as G, WeaponType as W } from '../src/weapon/types.ts';
import { resetPartIds } from '../src/weapon/catalog.ts';

const part = (weapon, slot, socketCount = 0, gems = []) => ({
  id: 1, weapon, slot, statValue: 5, socketCount,
  gems: [gems[0] ?? null, gems[1] ?? null, gems[2] ?? null, gems[3] ?? null],
  isInitial: false,
});

function fresh() { resetPartIds(); return new WeaponInventory(); }

test('初始状态：四部位非空，两个背包为空', () => {
  const inv = fresh();
  assert.equal(inv.equipped.length, 4);
  assert.ok(inv.equipped.every(p => p && p.isInitial));
  assert.equal(inv.loadouts.length, 2);
  assert.equal(inv.loadouts[0][S.Head].weapon, W.KnightSword);
  assert.equal(inv.loadouts[1][S.Head].weapon, W.Spear);
  assert.equal(inv.parts.length, PART_BAG_SIZE);
  assert.equal(inv.gems.length, GEM_BAG_SIZE);
  assert.ok(inv.parts.every(p => p === null));
  assert.ok(inv.gems.every(g => g === null));
});

test('装备部件：交换语义，原装备回填背包，四部位始终非空', () => {
  const inv = fresh();
  const newHead = part(W.Spear, S.Head, 0);
  inv.parts[0] = newHead;
  const oldHead = inv.equipped[S.Head];
  assert.equal(inv.equipPart(0, S.Head), true);
  assert.equal(inv.equipped[S.Head], newHead);
  assert.equal(inv.parts[0], oldHead, '换下的装备回填到背包格');
  assert.ok(inv.equipped.every(p => p !== null), '四部位仍非空');
});

test('装备部位不匹配时拒绝', () => {
  const inv = fresh();
  inv.parts[0] = part(W.Spear, S.Mid, 0); // 中部位部件
  assert.equal(inv.equipPart(0, S.Head), false, '中部件不能装到首部位');
  assert.equal(inv.parts[0] !== null, true, '背包部件未被取走');
});

test('部件入包/销毁', () => {
  const inv = fresh();
  assert.equal(inv.addPart(part(W.Axe, S.Mid)), true);
  assert.equal(inv.parts[0] !== null, true);
  assert.equal(inv.destroyPart(0), true);
  assert.equal(inv.parts[0], null);
  assert.equal(inv.destroyPart(0), false, '空格无法销毁');
});

test('部件背包满时入包失败', () => {
  const inv = fresh();
  for (let i = 0; i < PART_BAG_SIZE; i++) inv.addPart(part(W.Axe, S.Mid));
  assert.equal(inv.addPart(part(W.Axe, S.Mid)), false);
});

test('镶嵌宝石：换下旧宝石回填同一格', () => {
  const inv = fresh();
  inv.equipped[S.Head].socketCount = 2; // 首部位开2槽
  inv.gems[0] = G.Attack;
  inv.gems[1] = G.Defense;
  assert.equal(inv.socketGem(0, S.Head, 0), true);
  assert.equal(inv.equipped[S.Head].gems[0], G.Attack);
  assert.equal(inv.gems[0], null, '原空格回填');

  // 用 gem1 替换槽0里的 Attack
  assert.equal(inv.socketGem(1, S.Head, 0), true);
  assert.equal(inv.equipped[S.Head].gems[0], G.Defense);
  assert.equal(inv.gems[1], G.Attack, '换下的宝石回填背包格1');
});

test('未解锁槽位不能镶嵌', () => {
  const inv = fresh();
  inv.equipped[S.Head].socketCount = 1; // 只开1槽
  inv.gems[0] = G.Attack;
  assert.equal(inv.socketGem(0, S.Head, 1), false, '槽1未解锁');
  assert.equal(inv.gems[0], G.Attack, '宝石未被取走');
});

test('拆卸宝石：回背包，槽位清空；背包满则不拆', () => {
  const inv = fresh();
  inv.equipped[S.Head].socketCount = 1;
  inv.equipped[S.Head].gems[0] = G.Lifesteal;
  assert.equal(inv.unsocketGem(S.Head, 0), true);
  assert.equal(inv.equipped[S.Head].gems[0], null);
  assert.equal(inv.gems[0], G.Lifesteal);

  // 填满背包后再拆
  inv.gems.fill(G.Attack);
  inv.equipped[S.Head].gems[0] = G.Health;
  assert.equal(inv.unsocketGem(S.Head, 0), false, '背包满不能拆');
  assert.equal(inv.equipped[S.Head].gems[0], G.Health, '宝石仍在槽里');
});

test('换整套武器：四部位 weapon 字段全改，其他不变', () => {
  const inv = fresh();
  inv.equipped[S.Mid].statValue = 9;
  inv.setWeaponType(W.Axe);
  assert.ok(inv.equipped.every(p => p.weapon === W.Axe));
  assert.equal(inv.equipped[S.Mid].statValue, 9, '词条保留');
});

test('数据变更触发 onChange，失败操作不触发', () => {
  let count = 0;
  const inv = new WeaponInventory(() => { count++; });
  count = 0;
  assert.equal(inv.destroyPart(0), false);
  assert.equal(count, 0);
  assert.equal(inv.addPart(part(W.Axe, S.Mid)), true);
  assert.equal(count, 1);
  assert.equal(inv.destroyPart(0), true);
  assert.equal(count, 2);
});
