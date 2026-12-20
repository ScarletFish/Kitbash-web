import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WeaponInventory, PART_BAG_SIZE } from '../src/weapon/inventoryModel.ts';
import { weaponState } from '../src/weapon/state.ts';
import { canSwap, loadoutKeyTarget, remainingMs, skillReady, skillRemaining } from '../src/weapon/loadout.ts';
import { resetPartIds } from '../src/weapon/catalog.ts';
import { PartSlot as S, GemType as G, WeaponType as W } from '../src/weapon/types.ts';

const part = (weapon, slot, socketCount = 0, gems = []) => ({
  id: 1, weapon, slot, statValue: 5, socketCount,
  gems: [gems[0] ?? null, gems[1] ?? null, gems[2] ?? null, gems[3] ?? null],
  isInitial: false,
});

const fresh = () => { resetPartIds(); return new WeaponInventory(); };

test('初始两套：套装 A 骑士剑、套装 B 长枪，四部位齐全', () => {
  const inv = fresh();
  assert.equal(inv.loadouts.length, 2);
  assert.equal(inv.activeLoadout, 0);
  assert.ok(inv.loadouts[0].every(p => p && p.isInitial && p.weapon === W.KnightSword));
  assert.ok(inv.loadouts[1].every(p => p && p.isInitial && p.weapon === W.Spear));
});

test('切换生效套装只改索引，两套内容各自保留', () => {
  const inv = fresh();
  inv.loadouts[1][S.Mid].statValue = 9;
  assert.equal(inv.setActiveLoadout(1), true);
  assert.equal(inv.activeLoadout, 1);
  assert.equal(inv.equipped[S.Mid].statValue, 9);
  assert.equal(inv.loadouts[0][S.Mid].statValue, 0, '套装 A 不受影响');
  assert.equal(inv.setActiveLoadout(1), false, '重复切换被拒');
});

test('编辑未生效套装：背包部件装入，旧件回填背包格', () => {
  const inv = fresh();
  const newHead = part(W.Axe, S.Head, 2);
  inv.parts[0] = newHead;
  const oldHead = inv.loadouts[1][S.Head];
  assert.equal(inv.equipPart(0, S.Head, 1), true);
  assert.equal(inv.loadouts[1][S.Head], newHead);
  assert.equal(inv.parts[0], oldHead);
  assert.equal(inv.loadouts[0][S.Head].weapon, W.KnightSword, '生效套装未被改动');
});

test('未生效套装可取回背包，生效套装不可取空', () => {
  const inv = fresh();
  assert.equal(inv.takeFromLoadout(1, S.Head), true);
  assert.equal(inv.loadouts[1][S.Head], null);
  assert.ok(inv.parts.some(p => p?.weapon === W.Spear), '取回的部件进入背包');
  assert.equal(inv.takeFromLoadout(0, S.Head), false, '生效套装不能被取空');
});

test('背包满时未生效套装取回失败', () => {
  const inv = fresh();
  for (let i = 0; i < PART_BAG_SIZE; i++) inv.parts[i] = part(W.Axe, S.Mid);
  assert.equal(inv.takeFromLoadout(1, S.Head), false);
  assert.ok(inv.loadouts[1][S.Head] != null, '部件仍在套装里');
});

test('套装不完整时不可生效', () => {
  const inv = fresh();
  inv.loadouts[1][S.Mid] = null;
  assert.equal(inv.isLoadoutComplete(1), false);
  assert.equal(inv.isLoadoutComplete(0), true);
});

test('切换前后部件实例总数不变', () => {
  const inv = fresh();
  inv.parts[0] = part(W.Axe, S.Head);
  const count = () => inv.loadouts.flat().filter(Boolean).length + inv.parts.filter(Boolean).length;
  const before = count();
  inv.setActiveLoadout(1);
  inv.setActiveLoadout(0);
  assert.equal(count(), before);
});

test('weaponState 切换：同套 / 冷却 / 未凑齐分别被拒', () => {
  weaponState.reset();
  assert.equal(weaponState.swapLoadout(1, 0, 4000), 'ok');
  assert.equal(weaponState.loadoutIndex, 1);
  assert.equal(weaponState.weaponType, W.Spear);
  assert.equal(weaponState.swapLoadout(1, 1000, 4000), 'same');
  assert.equal(weaponState.swapLoadout(0, 1000, 4000), 'cooldown');
  assert.equal(weaponState.swapLoadout(0, 4000, 4000), 'ok');
  assert.equal(weaponState.loadoutIndex, 0);

  weaponState.reset();
  weaponState.inv.loadouts[1][S.Mid] = null;
  assert.equal(weaponState.swapLoadout(1, 99999, 4000), 'incomplete');
});

test('切换后面板与招式跟随新套装', () => {
  weaponState.reset();
  weaponState.inv.loadouts[1][S.Mid].statValue = 10;
  weaponState.recalc();
  const attackA = weaponState.stats.bonusAttack;
  assert.equal(weaponState.swapLoadout(1, 0, 4000), 'ok');
  assert.equal(weaponState.stats.bonusAttack, attackA + 10);
  assert.equal(weaponState.weaponType, W.Spear);
});

test('镶嵌与拆卸作用于指定套装', () => {
  const inv = fresh();
  inv.loadouts[1][S.Head].socketCount = 1;
  inv.gems[0] = G.Attack;
  assert.equal(inv.socketGem(0, S.Head, 0, 1), true);
  assert.equal(inv.loadouts[1][S.Head].gems[0], G.Attack);
  assert.equal(inv.loadouts[0][S.Head].gems[0], null, '另一套不受影响');
  assert.equal(inv.unsocketGem(S.Head, 0, 1), true);
  assert.equal(inv.loadouts[1][S.Head].gems[0], null);
});

test('按键映射：1 → 套装 A，2 → 套装 B，无输入 → -1', () => {
  assert.equal(loadoutKeyTarget(true, false), 0);
  assert.equal(loadoutKeyTarget(false, true), 1);
  assert.equal(loadoutKeyTarget(true, true), 0, '同时按下以 A 优先');
  assert.equal(loadoutKeyTarget(false, false), -1);
});

test('切换判定：无输入 / 同套 / 冷却 / 未凑齐 / 可切', () => {
  const base = { active: 0, now: 1000, cdUntil: 0, complete: true };
  assert.equal(canSwap({ ...base, target: -1 }), 'none');
  assert.equal(canSwap({ ...base, target: 0 }), 'same');
  assert.equal(canSwap({ ...base, target: 1, cdUntil: 2000 }), 'cooldown');
  assert.equal(canSwap({ ...base, target: 1, complete: false }), 'incomplete');
  assert.equal(canSwap({ ...base, target: 1 }), 'ok');
  assert.equal(canSwap({ ...base, target: 1, now: 2000, cdUntil: 2000 }), 'ok', '冷却到点即可切');
});

test('技能冷却按套装隔离：A 放完 E，B 仍就绪', () => {
  const lastE = [-99999, -99999];
  const cd = 5000;
  lastE[0] = 0;
  assert.equal(skillReady(lastE, 0, cd, 1000), false);
  assert.equal(skillRemaining(lastE, 0, cd, 1000), 4000);
  assert.equal(skillReady(lastE, 1, cd, 1000), true, 'B 套未受影响');
  assert.equal(skillRemaining(lastE, 1, cd, 1000), 0);
  assert.equal(skillReady(lastE, 0, cd, 5000), true, '冷却到点恢复');
});

test('冷却剩余不为负，切装冷却独立计算', () => {
  assert.equal(remainingMs(3000, 1000), 2000);
  assert.equal(remainingMs(3000, 3000), 0);
  assert.equal(remainingMs(3000, 5000), 0);
  assert.equal(skillRemaining([], 1, 4000, 1000), 0, '未记录的套装视为就绪');
});
