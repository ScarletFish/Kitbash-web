import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_CELLS, RelicId as R, RelicSize as Size, RelicTag as Tag, RuleFlag as Rule,
} from '../src/relic/types.ts';
import { RELIC_DEFS, relicDef, fitsShape, rollRelicChoices, RELIC_PRICES } from '../src/relic/catalog.ts';
import {
  canPlace, canPlaceExcluding, place, remove, occupiedMask, isAdjacent, sameTagNeighborCount, usedCellCount,
} from '../src/relic/board.ts';
import { adjacencyMultiplier, resolve, applyModifiers } from '../src/relic/resolve.ts';
import { absorbShield, overflowToShield, shouldDeathSave } from '../src/relic/effects.ts';
import { relicState } from '../src/relic/state.ts';
import { weaponState } from '../src/weapon/state.ts';
import { PartSlot as S, WeaponType as W, GemType as G } from '../src/weapon/types.ts';

const part = (slot, statValue, socketCount = 0, gems = []) => ({
  id: 1, weapon: W.KnightSword, slot, statValue, socketCount,
  gems: [gems[0] ?? null, gems[1] ?? null, gems[2] ?? null, gems[3] ?? null],
  isInitial: false,
});

const r = (id, x, y, w, h) => ({ id, x, y, w, h });

// -------- 目录 --------

test('遗物目录：12 件，尺寸与价格成档', () => {
  assert.equal(RELIC_DEFS.length, 12);
  assert.equal(new Set(RELIC_DEFS.map(d => d.id)).size, 12);
  assert.equal(relicDef(R.FullBoardResonance).size, Size.Large);
  assert.equal(relicDef(R.ChainSwap).size, Size.Medium);
  assert.equal(relicDef(R.Ember).size, Size.Small);
  assert.equal(RELIC_PRICES[Size.Small], 20);
  assert.equal(RELIC_PRICES[Size.Medium], 35);
  assert.equal(RELIC_PRICES[Size.Large], 60);
  assert.equal(relicDef(R.ScrapRecycle).tag, Tag.Gem);
});

test('形状匹配：1×2 允许横竖，1×1 / 2×2 尺寸固定', () => {
  assert.equal(fitsShape(relicDef(R.ChainSwap), 2, 1), true);
  assert.equal(fitsShape(relicDef(R.ChainSwap), 1, 2), true);
  assert.equal(fitsShape(relicDef(R.ChainSwap), 1, 1), false);
  assert.equal(fitsShape(relicDef(R.Ember), 1, 1), true);
  assert.equal(fitsShape(relicDef(R.Ember), 2, 1), false);
  assert.equal(fitsShape(relicDef(R.FullSocket), 2, 2), true);
  assert.equal(fitsShape(relicDef(R.FullSocket), 2, 1), false);
});

test('三选一：恰好 1 大 + 1 中 + 1 小，且不重复', () => {
  const picks = rollRelicChoices(() => 0);
  assert.deepEqual(picks.map(d => d.size), [Size.Large, Size.Medium, Size.Small]);
  assert.equal(new Set(picks.map(d => d.id)).size, 3);
});

// -------- 拼板 --------

test('放置校验：越界 / 重叠 / 形状不符都拒绝', () => {
  const empty = [];
  assert.equal(canPlace(empty, R.ChainSwap, 3, 0, 2, 1), false, '横向越界');
  assert.equal(canPlace(empty, R.ChainSwap, 0, 2, 1, 2), false, '纵向越界');
  assert.equal(canPlace(empty, R.Ember, 0, 0, 1, 2), false, '1×1 不能用 1×2 形状');
  assert.equal(canPlace(empty, R.ChainSwap, 0, 0, 2, 1), true);

  const board = [r(R.ChainSwap, 0, 0, 2, 1)];
  assert.equal(canPlace(board, R.Ember, 1, 0, 1, 1), false, '与已有遗物重叠');
  assert.equal(canPlace(board, R.Ember, 2, 0, 1, 1), true, '紧邻空位可放');
});

test('放置返回新板材，取出后格子立即释放', () => {
  const a = place([], R.Ember, 0, 0, 1, 1);
  assert.equal(a.length, 1);
  assert.equal(usedCellCount(a), 1);
  const b = place(a, R.ChainSwap, 0, 1, 2, 1);
  assert.equal(b.length, 2);
  assert.equal(usedCellCount(b), 3);
  assert.equal(place(b, R.Goldsmith, 1, 1, 1, 1), null, '重叠拒绝');

  const freed = remove(b, R.ChainSwap);
  assert.equal(freed.length, 1);
  assert.equal(canPlace(freed, R.Goldsmith, 1, 1, 1, 1), true);
  assert.equal(remove(freed, R.ChainSwap), null, '不存在的遗物取出失败');
});

test('同一遗物不能同时占两块', () => {
  const board = [r(R.Ember, 0, 0, 1, 1)];
  assert.equal(canPlace(board, R.Ember, 1, 0, 1, 1), false, '未取出的遗物不能重复放置');
  assert.equal(canPlace([], R.Ember, 1, 0, 1, 1), true);
});

test('拖拽换位校验：忽略自身占格，不忽略他人重叠', () => {
  const board = [r(R.Ember, 0, 0, 1, 1), r(R.Goldsmith, 1, 0, 1, 1)];
  assert.equal(canPlaceExcluding(board, R.Ember, 0, 0, 1, 1), true, '放回原位合法');
  assert.equal(canPlaceExcluding(board, R.Ember, 0, 1, 1, 1), true);
  assert.equal(canPlaceExcluding(board, R.Ember, 1, 0, 1, 1), false, '目标格被他人占用');
  assert.equal(canPlaceExcluding(board, R.Ember, 4, 0, 1, 1), false, '越界仍拒绝');
  assert.equal(canPlaceExcluding(board, R.ChainSwap, 1, 0, 2, 1), false, '横跨他人占格拒绝');
});

test('状态换位：单次 emit，忽略自身旧占格', () => {
  relicState.reset();
  let events = 0;
  const off = relicState.subscribe(() => { events++; });
  assert.equal(relicState.place(R.ChainSwap, 0, 0, 2, 1), true);
  assert.equal(relicState.place(R.Ember, 2, 0, 1, 1), true);
  events = 0;
  assert.equal(relicState.move(R.ChainSwap, 0, 0, 2, 1), true, '放回原位合法');
  assert.equal(relicState.move(R.ChainSwap, 1, 1, 2, 1), true, '换位成功');
  assert.equal(events, 2, '两次成功换位各触发一次 emit');
  assert.equal(relicState.move(R.ChainSwap, 2, 0, 2, 1), false, '他人占格拒绝');
  assert.deepEqual(relicState.placed.map(x => x.id), [R.Ember, R.ChainSwap], '失败换位不改板面');
  assert.deepEqual(relicState.stash, [], '换位不进待放置栏');
  off();
  relicState.reset();
});

test('占用位图与整板 12 格一致', () => {
  const board = [r(R.FullSocket, 0, 0, 2, 2), r(R.Ember, 3, 2, 1, 1)];
  const mask = occupiedMask(board);
  assert.equal(mask.length, BOARD_CELLS);
  assert.equal(mask.filter(Boolean).length, 5);
  assert.equal(mask[2 * 4 + 3], true);
});

test('相邻判定：正交计入，对角不计', () => {
  assert.equal(isAdjacent(r(R.FullBoardResonance, 0, 0, 2, 2), r(R.ChainSwap, 2, 0, 2, 1)), true);
  assert.equal(isAdjacent(r(R.FullBoardResonance, 0, 0, 2, 2), r(R.ChainSwap, 2, 2, 2, 1)), false, '对角不算');
  assert.equal(isAdjacent(r(R.Ember, 0, 0, 1, 1), r(R.Ember, 1, 0, 1, 1)), true);
  assert.equal(isAdjacent(r(R.Ember, 0, 0, 1, 1), r(R.Ember, 2, 0, 1, 1)), false);

  const board = [r(R.FullBoardResonance, 0, 0, 2, 2), r(R.ChainSwap, 2, 0, 2, 1)];
  assert.equal(sameTagNeighborCount(board, 1), 1, '混搭 tag 相邻');
  assert.equal(sameTagNeighborCount(board, 0), 1);
});

// -------- 结算 --------

test('空板材 → 中性修正', () => {
  const mods = resolve([]);
  assert.equal(mods.mulAttack, 1);
  assert.equal(mods.techCostMulE, 1);
  assert.equal(mods.refreshCostDelta, 0);
  assert.equal(mods.rules.size, 0);
});

test('同 tag 邻接：双方效果 +50%，每件最多吃 1 个', () => {
  assert.equal(adjacencyMultiplier(0, false), 1);
  assert.equal(adjacencyMultiplier(1, false), 1.5);
  assert.equal(adjacencyMultiplier(3, false), 1.5, '未装格间联动时上限 1 个');
  assert.equal(adjacencyMultiplier(1, true), 1.25);
  assert.equal(adjacencyMultiplier(3, true), 1.75);
  assert.equal(adjacencyMultiplier(5, true), 1.75, '格间联动上限 3 个');

  const mods = resolve([
    r(R.FullBoardResonance, 0, 0, 2, 2),
    r(R.ChainSwap, 2, 0, 2, 1),
  ]);
  assert.equal(mods.swapAspdPercent, 30, '20 × 1.5');
  assert.equal(mods.swapAspdBuffMs, 3000);
  assert.ok(mods.rules.has(Rule.FullSetResonance));
});

test('格间联动把邻接上限提到 3 个，每件 +25%', () => {
  const base = [
    r(R.FullBoardResonance, 0, 0, 2, 2),
    r(R.ChainSwap, 2, 0, 2, 1),
  ];
  const withHub = [...base, r(R.GridLink, 0, 2, 1, 1)];
  assert.equal(resolve(base).swapAspdPercent, 30);
  assert.equal(resolve(withHub).swapAspdPercent, 25, '25% 邻接加成');
  assert.ok(resolve(withHub).rules.has(Rule.AdjacencyHub));
});

test('行为规则与数值效果各自落位', () => {
  const mods = resolve([
    r(R.FullSocket, 0, 0, 2, 2),
    r(R.StandIn, 2, 0, 2, 1),
    r(R.ScrapRecycle, 3, 2, 1, 1),
    r(R.BloodPayment, 0, 2, 1, 1),
  ]);
  assert.ok(mods.rules.has(Rule.FullSocketDouble));
  assert.ok(mods.rules.has(Rule.DeathSave));
  assert.ok(mods.rules.has(Rule.LifestealToShield));
  assert.equal(mods.gemUnsocketGold, 2);
  assert.equal(mods.shieldCap, 10);
  assert.equal(mods.refreshCostDelta, 0);
});

test('面板修正：加法与倍率按顺序生效', () => {
  const base = {
    bonusHealth: 10, bonusAttack: 5, bonusDefensePercent: 10,
    bonusAttackSpeedPercent: 15, bonusLifestealPercent: 5, alchemyGoldPerKill: 0,
  };
  const mods = resolve([]);
  mods.addAttack = 5;
  mods.mulAttack = 2;
  mods.addHealth = 10;
  mods.addAttackSpeedPercent = 5;
  const out = applyModifiers(base, mods);
  assert.equal(out.bonusAttack, 20, '(5+5)×2');
  assert.equal(out.bonusHealth, 20);
  assert.equal(out.bonusAttackSpeedPercent, 20);
  assert.equal(out.bonusDefensePercent, 10);
  assert.equal(base.bonusAttack, 5, '不修改入参');
});

test('镶满：4 槽全满的部位词条翻倍，未满不翻', () => {
  const full = part(S.Mid, 10, 4, [G.Attack, G.Attack, G.Attack, G.Attack]);
  const empty = part(S.Mid, 10, 4, [G.Attack, null, null, null]);
  const three = part(S.Mid, 10, 3, [G.Attack, G.Attack, G.Attack]);
  const base = {
    bonusHealth: 0, bonusAttack: 10, bonusDefensePercent: 0,
    bonusAttackSpeedPercent: 0, bonusLifestealPercent: 0, alchemyGoldPerKill: 0,
  };
  const mods = resolve([r(R.FullSocket, 0, 0, 2, 2)]);

  assert.equal(applyModifiers(base, mods, [full]).bonusAttack, 20);
  assert.equal(applyModifiers(base, mods, [empty]).bonusAttack, 10);
  assert.equal(applyModifiers(base, mods, [three]).bonusAttack, 10);
  assert.equal(applyModifiers(base, resolve([]), [full]).bonusAttack, 10, '无遗物不翻倍');
});

// -------- 战斗消费点纯函数 --------

test('护盾先吃伤害，溢出才扣血', () => {
  assert.deepEqual(absorbShield(5, 3), { damage: 2, shield: 0, absorbed: 3 });
  assert.deepEqual(absorbShield(2, 10), { damage: 0, shield: 8, absorbed: 2 });
  assert.deepEqual(absorbShield(4, 0), { damage: 4, shield: 0, absorbed: 0 });
});

test('吸血溢出转护盾，受上限约束；无血偿时溢出丢弃', () => {
  assert.deepEqual(overflowToShield(5, 3, 0, 10), { healed: 3, shield: 2 });
  assert.deepEqual(overflowToShield(5, 3, 9, 10), { healed: 3, shield: 10 }, '溢出被上限截断');
  assert.deepEqual(overflowToShield(5, 3, 0, 0), { healed: 3, shield: 0 }, '无遗物不转护盾');
  assert.deepEqual(overflowToShield(2, 10, 4, 10), { healed: 2, shield: 4 }, '未溢出不加盾');
});

test('替身：仅首次致命伤生效', () => {
  assert.equal(shouldDeathSave(3, 5, true, false), true);
  assert.equal(shouldDeathSave(3, 5, true, true), false, '本层已用过');
  assert.equal(shouldDeathSave(3, 5, false, false), false, '没有遗物');
  assert.equal(shouldDeathSave(9, 5, true, false), false, '非致命伤');
  assert.equal(shouldDeathSave(5, 5, true, false), true, '刚好归零也算致命');
});

// -------- 状态与面板联动 --------

test('状态单例：放置 / 取出 / 占用格数 / 订阅', () => {
  relicState.reset();
  let events = 0;
  const off = relicState.subscribe(() => { events++; });
  assert.equal(relicState.place(R.Ember, 0, 0, 1, 1), true);
  assert.equal(relicState.count, 1);
  assert.equal(relicState.usedCells, 1);
  assert.equal(relicState.place(R.Ember, 0, 0, 1, 1), false, '重复 id 位置重叠拒绝');
  assert.equal(relicState.remove(R.Ember), true);
  assert.equal(relicState.usedCells, 0);
  assert.equal(events, 2, '成功放置与取出各触发一次，失败放置不触发');
  off();
  relicState.reset();
});

test('取出进入待放置栏，换向重放后移出', () => {
  relicState.reset();
  assert.equal(relicState.place(R.ChainSwap, 0, 0, 2, 1), true);
  assert.equal(relicState.remove(R.ChainSwap), true);
  assert.deepEqual(relicState.stash, [R.ChainSwap], '取出后进入待放置栏');
  assert.equal(relicState.usedCells, 0, '格子立即释放');
  assert.equal(relicState.place(R.ChainSwap, 0, 1, 1, 2), true, '待放置遗物可换向重放');
  assert.deepEqual(relicState.stash, [], '重放后移出待放置栏');
  assert.equal(relicState.addToStash(R.ChainSwap), false, '已在板上的遗物不能再进待放置栏');
  relicState.reset();
});

test('遗物变化自动刷新武器面板', () => {
  weaponState.reset();
  weaponState.inv.loadouts[0][S.Mid] = part(S.Mid, 10, 4, [G.Attack, G.Attack, G.Attack, G.Attack]);
  weaponState.recalc();
  assert.equal(weaponState.stats.bonusAttack, 22, '词条 10 + 四颗攻击宝石 12');

  relicState.place(R.FullSocket, 0, 0, 2, 2);
  assert.equal(weaponState.stats.bonusAttack, 32, '镶满把部位词条再算一次');
  relicState.remove(R.FullSocket);
  assert.equal(weaponState.stats.bonusAttack, 22);
});
