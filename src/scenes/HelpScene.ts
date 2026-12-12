import Phaser from 'phaser';
import { pixelText } from '../textures';
import { CFG } from '../config';
import { hex } from '../palette';

const P = CFG.palette;

export class HelpScene extends Phaser.Scene {
  constructor() { super('help'); }

  create() {
    this.cameras.main.setBackgroundColor(P.bg);
    const cx = CFG.view.w / 2;

    pixelText(this, cx, 20, '操作说明', 16, hex(P.accent)).setOrigin(0.5, 0);
    const rule = this.add.graphics();
    rule.lineStyle(1, P.accent, 0.35);
    rule.lineBetween(70, 46, CFG.view.w - 70, 46);

    const rows: Array<[string, string]> = [
      ['移动', 'WASD / 方向键'],
      ['普攻', '左键点击 · 单击一次出一段'],
      ['重击', '左键按住蓄力，松手释放'],
      ['技能', 'Q / E 招式（命中回技力）'],
      ['翻滚', 'Shift（两次充能，短暂无敌）'],
      ['背包', 'I 打开 / ESC 关闭'],
      ['商店', 'B 打开 / ESC 关闭'],
      ['暂停', 'ESC 打开暂停菜单'],
    ];
    rows.forEach(([key, value], i) => {
      const y = 56 + i * 23;
      pixelText(this, 96, y, key, 16, hex(P.textDim)).setOrigin(0, 0);
      pixelText(this, 178, y, value, 16, hex(P.textBody)).setOrigin(0, 0);
    });

    const divider = this.add.graphics();
    divider.lineStyle(1, P.border, 0.7);
    divider.lineBetween(70, 236, CFG.view.w - 70, 236);
    pixelText(this, 96, 244, '背包', 16, hex(P.textDim)).setOrigin(0, 0);
    pixelText(this, 178, 244, '点部件→点部位装备  点宝石→点槽位镶嵌', 16, hex(P.textBody)).setOrigin(0, 0);
    pixelText(this, 178, 266, '右键销毁物品  ·  清场后踩传送门下一层', 16, hex(P.textBody)).setOrigin(0, 0);
    pixelText(this, cx, 292, '每 3 层一个 Boss  换首部件即换整套招式', 16, hex(P.textDim)).setOrigin(0.5, 0);

    const bw = 140, bh = 30, by = 318;
    const btn = this.add.graphics();
    const draw = (hover: boolean) => {
      btn.clear();
      btn.fillStyle(hover ? P.accentHover : P.panelAlt, 1);
      btn.fillRoundedRect(cx - bw / 2, by, bw, bh, 4);
      btn.lineStyle(1, 0xffffff, hover ? 0.5 : 0.2);
      btn.strokeRoundedRect(cx - bw / 2, by, bw, bh, 4);
    };
    draw(false);
    pixelText(this, cx, by + bh / 2, '返回主菜单', 16, hex(P.text)).setOrigin(0.5, 0.5);
    const zone = this.add.zone(cx, by + bh / 2, bw, bh).setInteractive({ useHandCursor: true });

    const back = () => {
      this.cameras.main.fadeOut(180, 0, 0, 0);
      this.time.delayedCall(190, () => this.scene.start('menu'));
    };
    zone.on('pointerover', () => draw(true));
    zone.on('pointerout', () => draw(false));
    zone.on('pointerdown', back);
    this.input.keyboard?.on('keydown-ESC', back);

    this.cameras.main.fadeIn(200, 0, 0, 0);
  }
}
