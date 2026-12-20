// HUD 渲染：生命/技力/金币 + 层数/武器/敌人计数 + 蓄力 tooltip + Toast
// 只负责 Phaser 渲染，业务数据由 GameScene 注入。
import Phaser from 'phaser';
import { CFG } from '../config';
import { hex } from '../palette';
import { pixelText } from '../textures';
import type { WeaponStats } from '../weapon/types';
import type { Enemy } from '../entities/Enemy';

const P = CFG.palette;

// 左上状态板：生命、技力、金币
const PANEL = { x: 8, y: 8, w: 210, h: 64 };
const BAR_X = 16;
const BAR_W = 136;
const HP_Y = 17;
const HP_H = 11;
const EN_Y = 34;
const EN_H = 8;
const NUM_X = PANEL.x + PANEL.w - 8;

// 右上信息板：层数、武器、剩余敌人
const INFO = { x: CFG.view.w - 112, y: 8, w: 104, h: 64 };
const INFO_X = INFO.x + INFO.w - 8;

const tint = (color: number) => Phaser.Display.Color.HexStringToColor(hex(color)).color;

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
  /** 血偿护盾值，0 表示无护盾 */
  shield: number;
  energy: number;
  maxEnergy: number;
  gold: number;
  layer: number;
  weaponType: number;
  stats: WeaponStats;
  enemies: Enemy[];
  enemiesToSpawn: number;
  portalActive: boolean;
  qRemaining: number;
  qTotal: number;
  eRemaining: number;
  eTotal: number;
  loadout: number;
  swapRemaining: number;
  swapTotal: number;
}

export function createHudView(): HudView {
  let scene: Phaser.Scene;
  let hud: Phaser.GameObjects.Container;
  let hpGhostBar: Phaser.GameObjects.Graphics;
  let hpBar: Phaser.GameObjects.Graphics;
  let energyBar: Phaser.GameObjects.Graphics;
  let hpText: Phaser.GameObjects.BitmapText;
  let energyText: Phaser.GameObjects.BitmapText;
  let goldText: Phaser.GameObjects.BitmapText;
  let layerText: Phaser.GameObjects.BitmapText;
  let weaponText: Phaser.GameObjects.BitmapText;
  let waveText: Phaser.GameObjects.BitmapText;
  let qSkillText: Phaser.GameObjects.BitmapText;
  let eSkillText: Phaser.GameObjects.BitmapText;
  let qCdText: Phaser.GameObjects.Text;
  let eCdText: Phaser.GameObjects.Text;
  let skillRing: Phaser.GameObjects.Graphics;
  let loadoutRing: Phaser.GameObjects.Graphics;
  let loadoutKeyA: Phaser.GameObjects.BitmapText;
  let loadoutKeyB: Phaser.GameObjects.BitmapText;
  let swapCdText: Phaser.GameObjects.Text;
  let ghostHp: number | undefined;

  let toast: Phaser.GameObjects.BitmapText | undefined;
  let toastTimer: Phaser.Time.TimerEvent | undefined;
  let chargeTip: Phaser.GameObjects.Container | undefined;
  let chargeBar: Phaser.GameObjects.Graphics | undefined;
  let chargeText: Phaser.GameObjects.BitmapText | undefined;

  const panelBox = (g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number) => {
    g.fillStyle(0x000000, 0.55);
    g.fillRoundedRect(x, y, w, h, 4);
    g.lineStyle(1, 0xffffff, 0.12);
    g.strokeRoundedRect(x, y, w, h, 4);
  };

  return {
    create(s: Phaser.Scene) {
      scene = s;
      hud = s.add.container(0, 0).setDepth(50).setScrollFactor(0);

      const bg = s.add.graphics();
      panelBox(bg, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
      panelBox(bg, INFO.x, INFO.y, INFO.w, INFO.h);
      hud.add(bg);

      hpGhostBar = s.add.graphics();
      hpBar = s.add.graphics();
      energyBar = s.add.graphics();
      hud.add([hpGhostBar, hpBar, energyBar]);

      hpText = pixelText(s, NUM_X, 12, '', 16, hex(P.text)).setOrigin(1, 0);
      energyText = pixelText(s, NUM_X, 29, '', 16, hex(P.energy)).setOrigin(1, 0);
      goldText = pixelText(s, BAR_X, 46, '', 16, hex(P.gold)).setOrigin(0, 0);
      layerText = pixelText(s, INFO_X, 10, '', 16, hex(P.accent)).setOrigin(1, 0);
      weaponText = pixelText(s, INFO_X, 28, '', 16, hex(P.text)).setOrigin(1, 0);
      waveText = pixelText(s, INFO_X, 46, '', 16, hex(P.text)).setOrigin(1, 0);
      skillRing = s.add.graphics();
      qSkillText = pixelText(s, 18, 82, 'Q', 16, hex(P.text)).setOrigin(0.5);
      eSkillText = pixelText(s, 40, 82, 'E', 16, hex(P.text)).setOrigin(0.5);
      qCdText = s.add.text(18, 93, '', { fontFamily: 'monospace', fontSize: '10px', color: hex(P.textBody) }).setOrigin(0.5, 0);
      eCdText = s.add.text(40, 93, '', { fontFamily: 'monospace', fontSize: '10px', color: hex(P.textBody) }).setOrigin(0.5, 0);
      loadoutRing = s.add.graphics();
      loadoutKeyA = pixelText(s, 72, 82, '1', 16, hex(P.textDim)).setOrigin(0.5);
      loadoutKeyB = pixelText(s, 98, 82, '2', 16, hex(P.textDim)).setOrigin(0.5);
      swapCdText = s.add.text(85, 96, '', { fontFamily: 'monospace', fontSize: '10px', color: hex(P.textBody) }).setOrigin(0.5, 0);
      hud.add([hpText, energyText, goldText, layerText, weaponText, waveText, skillRing, qSkillText, eSkillText, qCdText, eCdText,
        loadoutRing, loadoutKeyA, loadoutKeyB, swapCdText]);

      const hint = pixelText(s, CFG.view.w / 2, CFG.view.h - 22,
        '左键普攻  长按蓄力  Q/E 技能  Shift 翻滚  1/2 换套装  I 背包  B 商店  ESC 暂停', 16, hex(P.textDim)).setOrigin(0.5);
      hud.add(hint);
    },

    draw(p: HudDrawParams) {
      const maxHp = Math.max(1, p.maxHp);
      const hpRatio = Phaser.Math.Clamp(p.hp / maxHp, 0, 1);
      const maxEn = Math.max(1, p.maxEnergy);
      const enRatio = Phaser.Math.Clamp(p.energy / maxEn, 0, 1);

      if (ghostHp === undefined || ghostHp < p.hp || ghostHp > maxHp) ghostHp = p.hp;
      ghostHp = Math.max(p.hp, ghostHp - maxHp * 0.015);
      const ghostRatio = Phaser.Math.Clamp(ghostHp / maxHp, 0, 1);

      const low = hpRatio <= 0.3;
      const pulse = low ? 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(scene.time.now / 160)) : 1;

      hpGhostBar.clear();
      hpGhostBar.fillStyle(0x000000, 0.88);
      hpGhostBar.fillRect(BAR_X, HP_Y, BAR_W, HP_H);
      hpGhostBar.fillStyle(0xffc0b8, 0.5);
      hpGhostBar.fillRect(BAR_X, HP_Y, BAR_W * ghostRatio, HP_H);

      hpBar.clear();
      hpBar.fillStyle(low ? 0xff5a5a : P.hp, pulse);
      hpBar.fillRect(BAR_X, HP_Y, BAR_W * hpRatio, HP_H);
      hpBar.fillStyle(0xffffff, 0.16);
      hpBar.fillRect(BAR_X, HP_Y, BAR_W * hpRatio, 3);
      hpBar.lineStyle(1, 0x000000, 0.32);
      for (let mark = 5; mark < maxHp; mark += 5) {
        const x = BAR_X + (BAR_W * mark) / maxHp;
        hpBar.lineBetween(x, HP_Y, x, HP_Y + HP_H);
      }
      hpBar.lineStyle(1, 0xffffff, 0.22);
      hpBar.strokeRect(BAR_X, HP_Y, BAR_W, HP_H);

      energyBar.clear();
      energyBar.fillStyle(0x000000, 0.88);
      energyBar.fillRect(BAR_X, EN_Y, BAR_W, EN_H);
      energyBar.fillStyle(P.energy, 0.95);
      energyBar.fillRect(BAR_X, EN_Y, BAR_W * enRatio, EN_H);
      energyBar.lineStyle(1, 0xffffff, 0.14);
      energyBar.strokeRect(BAR_X, EN_Y, BAR_W, EN_H);

      hpText.setText(`${Math.max(0, Math.ceil(p.hp))}/${p.maxHp}${p.shield > 0 ? ` +${p.shield}` : ''}`)
        .setTint(tint(low ? 0xff9a94 : P.text));
      energyText.setText(`${Math.floor(p.energy)}/${p.maxEnergy}`).setTint(tint(P.energy));
      goldText.setText(`◆ ${p.gold}`).setTint(tint(P.gold));

      layerText.setText(`第 ${p.layer} 层`).setTint(tint(P.accent));
      weaponText.setText(`${['骑士剑', '长枪', '巨斧'][p.weaponType]} · ${p.loadout === 0 ? 'A' : 'B'}`);

      const alive = p.enemies.filter(e => !e.isDead).length;
      waveText.setText(p.portalActive ? '已清场' : `敌人 ${alive + p.enemiesToSpawn}`)
        .setTint(tint(p.portalActive ? 0x8fd468 : P.textBody));

      const drawSkill = (
        x: number, remaining: number, total: number,
        labelText: Phaser.GameObjects.BitmapText, cdText: Phaser.GameObjects.Text,
      ) => {
        const ready = remaining <= 0;
        const ratio = ready ? 1 : Math.max(0, 1 - remaining / Math.max(1, total));
        const cy = 82;
        const r = 10;
        skillRing.fillStyle(0x000000, 0.6);
        skillRing.fillCircle(x, cy, r + 1);
        skillRing.lineStyle(2, 0xffffff, 0.18);
        skillRing.strokeCircle(x, cy, r);
        skillRing.lineStyle(2, ready ? P.accent : P.energy, 0.95);
        skillRing.beginPath();
        skillRing.arc(x, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio, false);
        skillRing.strokePath();
        labelText.setTint(tint(ready ? P.accent : P.textDim));
        cdText.setText(ready ? '' : `${Math.ceil(remaining / 1000)}`)
          .setColor(hex(P.textBody));
      };
      skillRing.clear();
      drawSkill(18, p.qRemaining, p.qTotal, qSkillText, qCdText);
      drawSkill(40, p.eRemaining, p.eTotal, eSkillText, eCdText);

      loadoutRing.clear();
      const drawLoadoutKey = (x: number, index: number, label: Phaser.GameObjects.BitmapText) => {
        const active = p.loadout === index;
        loadoutRing.fillStyle(0x000000, 0.6);
        loadoutRing.fillCircle(x, 82, 10);
        loadoutRing.lineStyle(2, active ? P.accent : 0xffffff, active ? 0.95 : 0.18);
        loadoutRing.strokeCircle(x, 82, 10);
        label.setTint(tint(active ? P.accent : (p.swapRemaining > 0 ? P.textDim : P.textBody)));
      };
      drawLoadoutKey(72, 0, loadoutKeyA);
      drawLoadoutKey(98, 1, loadoutKeyB);
      swapCdText.setText(p.swapRemaining > 0 ? `${(p.swapRemaining / 1000).toFixed(1)}` : '')
        .setColor(hex(P.textDim));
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
