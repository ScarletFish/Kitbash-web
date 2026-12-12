// 原版武器部件贴图映射：三武器 × 四部位，16px 手持 / 34px 界面格。
// 贴图来自朋友 Unity 项目的 Resources/Art/Weapons，按首部件决定武器类型拼装。
import type Phaser from 'phaser';
import type { WeaponType, PartSlot } from './types';

export const WEAPON_PREFIX = ['sword', 'spear', 'axe'] as const;
export const SLOT_KEY = ['head', 'mid', 'rear', 'tip'] as const;

/** 生成贴图 key（与 MenuScene.preload 中注册的一致） */
export function partTexKey(weapon: WeaponType, slot: PartSlot, size: 16 | 34): string {
  return `${WEAPON_PREFIX[weapon]}_${SLOT_KEY[slot]}_${size}`;
}

/** 预加载全部部件贴图 */
export function loadPartTextures(scene: Phaser.Scene) {
  for (const prefix of WEAPON_PREFIX) {
    for (const key of SLOT_KEY) {
      for (const size of [16, 34] as const) {
        scene.load.image(`${prefix}_${key}_${size}`, `art/weapons/${prefix}_${key}_${size}.png`);
      }
    }
  }
}
