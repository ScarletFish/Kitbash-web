import Phaser from 'phaser';
import { buildTextures, pixelText } from '../textures';
import { CFG } from '../config';
import { hex } from '../palette';

const P = CFG.palette;

export class MenuScene extends Phaser.Scene {
  private startBtn!: Phaser.GameObjects.Container;
  private stars: Phaser.GameObjects.Image[] = [];

  constructor() { super('menu'); }

  preload() {
    this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
  }

  create() {
    buildTextures(this);
    this.cameras.main.setBackgroundColor(P.bg);

    // 背景：飘动的像素尘埃
    for (let i = 0; i < 30; i++) {
      const s = this.add.image(Math.random() * CFG.view.w, Math.random() * CFG.view.h, 'px')
        .setTint(P.dust).setAlpha(0.5).setScale(Math.random() * 2 + 1);
      this.stars.push(s);
    }

    // 标题
    const title = this.add.text(CFG.view.w / 2, 92, 'KITBASH', {
      fontFamily: '"Courier New", monospace', fontSize: '56px', color: hex(P.text), fontStyle: 'bold',
      stroke: '#000000', strokeThickness: 8,
    }).setOrigin(0.5);
    this.add.text(CFG.view.w / 2 + 2, 94, 'KITBASH', {
      fontFamily: '"Courier New", monospace', fontSize: '56px', color: hex(P.accent), fontStyle: 'bold',
    }).setOrigin(0.5).setAlpha(0.35);
    pixelText(this, CFG.view.w / 2, 134, '杀戮拼装 · 像素地牢', 16, hex(P.dim)).setOrigin(0.5);

    // 装饰线
    const line = this.add.graphics();
    line.lineStyle(1, P.accent, 0.4);
    line.lineBetween(CFG.view.w / 2 - 120, 160, CFG.view.w / 2 + 120, 160);

    // 开始按钮
    this.startBtn = this.makeButton(CFG.view.w / 2, 205, 200, 42, '开始游戏', true, () => {
      this.cameras.main.fadeOut(250, 0, 0, 0);
      this.time.delayedCall(260, () => this.scene.start('game', { layer: 1 }));
    });

    // 操作说明面板
    const panel = this.add.graphics();
    panel.fillStyle(0xffffff, 0.03);
    panel.fillRoundedRect(CFG.view.w / 2 - 210, 246, 420, 90, 6);
    panel.lineStyle(1, 0xffffff, 0.08);
    panel.strokeRoundedRect(CFG.view.w / 2 - 210, 246, 420, 90, 6);
    const controls = [
      'WASD / 方向键   移动',
      '鼠标朝向  ·  左键挥砍  ·  Shift 翻滚（无敌帧）',
      '清场后踩传送门进入下一层  ·  每 3 层一个 Boss',
    ];
    controls.forEach((c, i) => {
      pixelText(this, CFG.view.w / 2, 260 + i * 22, c, 16, i === 0 ? hex(P.textBody) : hex(P.textDim)).setOrigin(0.5, 0);
    });

    pixelText(this, CFG.view.w / 2, CFG.view.h - 24, 'Phaser 4 · 纯代码程序化像素美术', 16, hex(P.textDim)).setOrigin(0.5);

    this.cameras.main.fadeIn(300, 0, 0, 0);
  }

  private makeButton(x: number, y: number, w: number, h: number, label: string, primary: boolean, onClick: () => void) {
    const bg = this.add.graphics();
    const draw = (hover: boolean) => {
      bg.clear();
      bg.fillStyle(primary ? (hover ? P.accentHover : P.accent) : P.panelAlt, hover ? 1 : 0.9);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 5);
      bg.lineStyle(1, 0xffffff, hover ? 0.5 : 0.2);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
    };
    draw(false);
    const txt = pixelText(this, 0, 0, label, 16, primary ? hex(P.onAccent) : hex(P.text)).setOrigin(0.5);
    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
    const container = this.add.container(x, y, [bg, txt, zone]);
    zone.on('pointerover', () => { draw(true); this.tweens.add({ targets: container, scaleX: 1.04, scaleY: 1.04, duration: 100 }); });
    zone.on('pointerout', () => { draw(false); this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 100 }); });
    zone.on('pointerdown', onClick);
    this.tweens.add({ targets: container, y: y + 3, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return container;
  }

  update(_time: number, delta: number) {
    for (const s of this.stars) {
      s.y += delta * 0.012 * s.scaleX;
      if (s.y > CFG.view.h) { s.y = -4; s.x = Math.random() * CFG.view.w; }
    }
  }
}
