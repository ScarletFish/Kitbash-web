import Phaser from 'phaser';
import { CFG } from '../config';
import { gameState } from '../gameState';
import { hex } from '../palette';
import { pixelText } from '../textures';
import { weaponState } from '../weapon/state';

const P = CFG.palette;

export class PauseScene extends Phaser.Scene {
  constructor() { super('pause'); }

  preload() {
    if (!this.cache.bitmapFont.exists('vonwaon')) {
      this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    }
  }

  create() {
    const cx = CFG.view.w / 2;
    const cy = CFG.view.h / 2;

    this.add.rectangle(0, 0, CFG.view.w, CFG.view.h, 0x000000, 0.78).setOrigin(0).setInteractive();

    const W = 240, H = 202;
    const panel = this.add.graphics();
    panel.fillStyle(P.panel, 1);
    panel.fillRoundedRect(cx - W / 2, cy - H / 2, W, H, 8);
    panel.lineStyle(2, P.accent, 0.8);
    panel.strokeRoundedRect(cx - W / 2, cy - H / 2, W, H, 8);
    panel.fillStyle(P.accent, 0.9);
    panel.fillRoundedRect(cx - W / 2, cy - H / 2, W, 4, 2);

    pixelText(this, cx, cy - H / 2 + 18, '暂停', 16, hex(P.accent)).setOrigin(0.5);

    this.makeButton(cx, cy - 24, 176, 34, '继续游戏', true, () => this.resumeGame());
    this.makeButton(cx, cy + 20, 176, 34, '重新开始', false, () => this.restartGame());
    this.makeButton(cx, cy + 64, 176, 34, '返回主菜单', false, () => this.toMenu());

    this.input.keyboard?.on('keydown-ESC', () => this.resumeGame());
  }

  private makeButton(x: number, y: number, w: number, h: number, label: string, primary: boolean, onClick: () => void) {
    const bg = this.add.graphics();
    const draw = (hover: boolean) => {
      bg.clear();
      bg.fillStyle(primary ? (hover ? P.accentHover : P.accent) : P.panelAlt, hover ? 1 : 0.92);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5);
      bg.lineStyle(1, 0xffffff, hover ? 0.5 : 0.2);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
    };
    draw(false);
    const txt = pixelText(this, 0, 0, label, 16, primary ? hex(P.onAccent) : hex(P.text)).setOrigin(0.5);
    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
    const container = this.add.container(x, y, [bg, txt, zone]);
    zone.on('pointerover', () => { draw(true); container.setScale(1.03); });
    zone.on('pointerout', () => { draw(false); container.setScale(1); });
    zone.on('pointerdown', onClick);
    return container;
  }

  private resumeGame() {
    this.scene.resume('game');
    this.scene.stop();
  }

  private restartGame() {
    weaponState.reset();
    gameState.reset(1);
    const game = this.scene.get('game');
    this.scene.resume('game');
    game.scene.restart({ layer: 1 });
    this.scene.stop();
  }

  private toMenu() {
    weaponState.reset();
    gameState.reset(1);
    this.scene.stop('game');
    this.scene.switch('menu');
  }
}
