// HUD 渲染：血条/技力条/金币/层数/敌人计数/招式名 + 蓄力 tooltip + Toast
// 只负责 Phaser 渲染，业务数据由 GameScene 注入。
import Phaser from 'phaser';
import { CFG } from '../config';
import { hex } from '../palette';
import { pixelText } from '../textures';
import type { WeaponStats } from '../weapon/types';
import type { Enemy } from '../entities/Enemy';

const P = CFG.palette;

export interface HudView {
  /** 初始化：创建容器 + 所有位图对象，挂到 scene */
  create(scene: Phaser.Scene): void;
  /** 每帧渲染：血条/技力条/金币/层数/敌人计数 */
  draw(params: HudDrawParams): void;
  /** 蓄力 tooltip：跟随玩家头顶，显示招式名与蓄力进度 */
  setCharge(charging: boolean, ratio: number, playerX: number, playerY: number, heavyName: string): void;
  /** Toast 横幅提示 */
  showToast(msg: string, color: number): void;
  /** 释放所有 Phaser 对象 */
  destroy(): void;
}

export interface HudDrawParams {
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  gold: number;
  layer: number;
  weaponType: number;
  stats: WeaponStats;
  enemies: Enemy[];
  enemiesToSpawn: number;
  portalActive: boolean;
}

export function createHudView(): HudView {
  let scene: Phaser.Scene;
  let hud: Phaser.GameObjects.Container;
  let hpBar: Phaser.GameObjects.Graphics;
  let energyBar: Phaser.GameObjects.Graphics;
  let techText: Phaser.GameObjects.BitmapText;
  let layerText: Phaser.GameObjects.BitmapText;
  let goldText: Phaser.GameObjects.BitmapText;
  let waveText: Phaser.GameObjects.BitmapText;

  let toast: Phaser.GameObjects.BitmapText | undefined;
  let toastTimer: Phaser.Time.TimerEvent | undefined;
  let chargeTip: Phaser.GameObjects.Container | undefined;
  let chargeBar: Phaser.GameObjects.Graphics | undefined;
  let chargeText: Phaser.GameObjects.BitmapText | undefined;

  return {
    create(s: Phaser.Scene) {
      scene = s;
      hud = s.add.container(0, 0).setDepth(50).setScrollFactor(0);

      const panel = s.add.graphics();
      panel.fillStyle(0x000000, 0.5);
      panel.fillRoundedRect(8, 8, 214, 64, 4);
      panel.lineStyle(1, 0xffffff, 0.12);
      panel.strokeRoundedRect(8, 8, 214, 64, 4);
      hud.add(panel);

      hpBar = s.add.graphics();
      energyBar = s.add.graphics();
      hud.add([hpBar, energyBar]);

      techText = pixelText(s, 232, 54, '', 16, hex(P.energy)).setOrigin(0, 0);
      layerText = pixelText(s, 232, 12, '', 16, hex(P.text)).setOrigin(0, 0);
      goldText = pixelText(s, 232, 34, '', 16, hex(P.text)).setOrigin(0, 0);
      waveText = pixelText(s, CFG.view.w - 12, 12, '', 16, hex(P.text)).setOrigin(1, 0);

      hud.add([techText, layerText, goldText, waveText]);
      const hint = pixelText(s, CFG.view.w / 2, CFG.view.h - 22, '左键普攻  长按蓄力  Q/E 技能  Shift 翻滚  I 背包  B 商店  ESC 暂停', 16, hex(P.textDim));
      hint.setOrigin(0.5);
      hint.setTint(Phaser.Display.Color.HexStringToColor(hex(P.textDim)).color);
      hud.add(hint);
    },

    draw(p: HudDrawParams) {
      const hp = p.hp / Math.max(1, p.maxHp);
      const en = p.energy / p.maxEnergy;

      hpBar.clear();
      hpBar.fillStyle(0x000000, 0.85); hpBar.fillRect(16, 16, 198, 14);
      hpBar.fillStyle(P.hp, 1); hpBar.fillRect(16, 16, 198 * hp, 14);
      hpBar.lineStyle(1, 0xffffff, 0.25); hpBar.strokeRect(16, 16, 198, 14);

      energyBar.clear();
      energyBar.fillStyle(0x000000, 0.85); energyBar.fillRect(16, 36, 198, 9);
      energyBar.fillStyle(P.energy, 1); energyBar.fillRect(16, 36, 198 * en, 9);

      techText.setText(`技力 ${Math.floor(p.energy)}/${p.maxEnergy}`)
        .setTint(Phaser.Display.Color.HexStringToColor(hex(P.energy)).color);

      const wname = ['骑士剑', '长枪', '巨斧'][p.weaponType];
      layerText.setText(`第 ${p.layer} 层 · ${wname}`)
        .setTint(Phaser.Display.Color.HexStringToColor(hex(P.accent)).color);

      goldText.setText(`◆${p.gold} 攻${5 + p.stats.bonusAttack} 防${p.stats.bonusDefensePercent}% 速${100 + p.stats.bonusAttackSpeedPercent}%`)
        .setTint(Phaser.Display.Color.HexStringToColor(hex(P.gold)).color);

      const alive = p.enemies.filter(e => !e.isDead).length;
      waveText.setText(p.portalActive ? '✦ 已清场' : `敌人 ${alive + p.enemiesToSpawn}`)
        .setTint(Phaser.Display.Color.HexStringToColor(p.portalActive ? '#8fd468' : hex(P.text)).color);
    },

    setCharge(charging, ratio, playerX, playerY, heavyName) {
      if (charging && !chargeTip) {
        chargeTip = scene.add.container(0, 0).setDepth(62).setScrollFactor(0);
        const bg = scene.add.graphics();
        bg.fillStyle(0x000000, 0.85);
        bg.fillRoundedRect(-52, -14, 104, 26, 3);
        bg.lineStyle(1, P.accent, 0.7);
        bg.strokeRoundedRect(-52, -14, 104, 26, 3);
        chargeBar = scene.add.graphics();
        chargeText = pixelText(scene, 0, -11, `${heavyName} 蓄力`, 16, hex(P.accent)).setOrigin(0.5, 0);
        chargeTip.add([bg, chargeBar, chargeText]);
      }
      if (!charging) {
        chargeTip?.destroy();
        chargeTip = chargeBar = chargeText = undefined;
        return;
      }
      chargeTip!.setPosition(playerX, playerY - 34);
      const pct = Math.round(ratio * 100);
      chargeText!.setText(`${heavyName}  ${pct}%`);
      const g = chargeBar!;
      g.clear();
      g.fillStyle(0x333333, 1); g.fillRect(-46, 4, 92, 5);
      g.fillStyle(ratio >= 1 ? 0xffd24a : P.accent, 1); g.fillRect(-46, 4, 92 * ratio, 5);
    },

    showToast(msg, color) {
      toast?.destroy();
      toastTimer?.remove();
      toast = pixelText(scene, CFG.view.w / 2, 84, msg, 16, '#' + color.toString(16).padStart(6, '0'))
        .setOrigin(0.5).setDepth(60);
      scene.tweens.add({ targets: toast, y: 68, alpha: 0, delay: 700, duration: 700,
        onComplete: () => { toast?.destroy(); toast = undefined; } });
    },

    destroy() {
      toast?.destroy();
      toastTimer?.remove();
      chargeTip?.destroy();
      hud?.destroy();
    },
  };
}
