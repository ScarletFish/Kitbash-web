// 套装切换与技能冷却的纯判定：零引擎依赖，供 Player / state 复用并可直接单测。

export type SwapResult = 'ok' | 'same' | 'cooldown' | 'incomplete' | 'none';

/** 按键映射：1 → 套装 A(0)，2 → 套装 B(1)；无输入返回 -1 */
export function loadoutKeyTarget(oneDown: boolean, twoDown: boolean): number {
  if (oneDown) return 0;
  if (twoDown) return 1;
  return -1;
}

/** 套装切换判定：无输入 / 同套 / 冷却中 / 四部位未凑齐都返回非 ok */
export function canSwap(input: {
  target: number;
  active: number;
  now: number;
  cdUntil: number;
  complete: boolean;
}): SwapResult {
  if (input.target < 0) return 'none';
  if (input.target === input.active) return 'same';
  if (input.now < input.cdUntil) return 'cooldown';
  if (!input.complete) return 'incomplete';
  return 'ok';
}

/** 截止时间戳剩余毫秒，已结束返回 0 */
export function remainingMs(until: number, now: number): number {
  return Math.max(0, until - now);
}

/** 指定套装的技能冷却剩余毫秒，已结束返回 0 */
export function skillRemaining(
  lastAt: readonly number[],
  loadout: number,
  cd: number,
  now: number,
): number {
  const last = lastAt[loadout];
  if (last == null) return 0;
  return Math.max(0, last + cd - now);
}

/** 指定套装的技能是否已就绪 */
export function skillReady(
  lastAt: readonly number[],
  loadout: number,
  cd: number,
  now: number,
): boolean {
  return skillRemaining(lastAt, loadout, cd, now) <= 0;
}
