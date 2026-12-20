// 全局配置：数值集中管理，方便手感调优（对应策划案数值 + Demo 自补值）
import { ACTIVE_PALETTE } from './palette';

export const CFG = {
  view: { w: 640, h: 360 },
  room: { w: 640, h: 360, wall: 28 },

  player: {
    speed: 125,          // 最大速度 px/s（参考 Celeste 140）
    accel: 1200,         // 加速度（Celeste 哲学：accel > decel，启动脆）
    decel: 900,          // 减速度（自然刹车比加速慢 → 惯性拖尾感）
    hpMax: 20,
    dodgeSpeed: 320,     // 翻滚速度（与 speed 同比例）
    dodgeTime: 260,      // 翻滚时长 ms
    dodgeInvuln: 300,    // 无敌帧 ms
    attackCd: 320,
    chargeMinMs: 300,
    attackRange: 46,
    attackArc: 1.15,     // 扇形弧度
    attackDamage: 6,
    hitInvuln: 600,
    swapCd: 4000,        // 套装切换冷却 ms
  },

  enemies: {
    melee:  { hp: 20, speed: 46, damage: 4, atkRange: 26, windup: 480, cd: 1100, color: 0xe05252 },
    archer: { hp: 14, speed: 34, damage: 3, atkRange: 220, windup: 700, cd: 1600, color: 0x66bb6a },
    bomber: { hp: 26, speed: 40, damage: 6, atkRange: 90, windup: 900, cd: 1800, color: 0xab47bc },
  },

  boss: { hp: 200, speed: 30, damage: 9, slamCd: 2600, ringCd: 4200, color: 0xff5252 },

  // 主题色板（集中定义在 palette.ts，换主题只改 ACTIVE_PALETTE）
  palette: ACTIVE_PALETTE,
} as const;

export type EnemyKind = 'melee' | 'archer' | 'bomber';

/** 小怪配置：有 windup/atkRange/cd */
export interface MinionSpec {
  hp: number; speed: number; damage: number; color: number;
  atkRange: number; windup: number; cd: number;
}

/** Boss 配置：有 slamCd/ringCd，无前摇/射程/冷却 */
export interface BossSpec {
  hp: number; speed: number; damage: number; color: number;
  slamCd: number; ringCd: number;
}
