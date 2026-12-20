// 遗物战斗消费点的纯函数：护盾吸收、吸血溢出、致命伤拦截。零引擎依赖。
/** 护盾先吃伤害，返回剩余伤害与剩余护盾 */
export function absorbShield(damage: number, shield: number): { damage: number; shield: number; absorbed: number } {
  const absorbed = Math.min(Math.max(0, shield), Math.max(0, damage));
  return { damage: Math.max(0, damage - absorbed), shield: Math.max(0, shield - absorbed), absorbed };
}

/** 吸血溢出转护盾：先补满缺口，溢出部分转护盾并受上限约束 */
export function overflowToShield(
  healAmount: number,
  missingHp: number,
  shield: number,
  cap: number,
): { healed: number; shield: number } {
  const heal = Math.max(0, healAmount);
  const healed = Math.min(Math.max(0, missingHp), heal);
  const overflow = heal - healed;
  const nextShield = cap > 0 ? Math.min(cap, Math.max(0, shield) + overflow) : Math.max(0, shield);
  return { healed, shield: nextShield };
}

/** 每层首次致命伤是否由替身挡下 */
export function shouldDeathSave(hp: number, damage: number, enabled: boolean, used: boolean): boolean {
  return enabled && !used && hp - damage <= 0;
}
