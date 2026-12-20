// Boss 清场奖励：遗物三选一，选中直接收进待放置栏，之后在 I 面板遗物页签自由拖拽落位。
import Phaser from 'phaser';
import { CFG } from '../config';
import { hex } from '../palette';
import { pixelText } from '../textures';
import { relicState } from '../relic/state';
import { rollRelicChoices, type RelicDef } from '../relic/catalog';
import { RELIC_SIZE_NAMES, RELIC_TAG_NAMES } from '../relic/types';
import type { GameScene } from './GameScene';

const P = CFG.palette;
const W = CFG.view.w;
const H = CFG.view.h;

/** 按字数硬换行（位图字体没有自动折行） */
function wrap(text: string, perLine: number): string[] {
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += perLine) lines.push(text.slice(i, i + perLine));
  return lines;
}

export class RelicRewardScene extends Phaser.Scene {
  private choices: RelicDef[] = [];
  private content!: Phaser.GameObjects.Container;

  constructor() { super('relicReward'); }

  preload() {
    if (!this.cache.bitmapFont.exists('vonwaon')) {
      this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    }
  }

  init() {
    this.choices = rollRelicChoices();
  }

  create() {
    this.add.rectangle(0, 0, W, H, 0x000000, 0.88).setOrigin(0).setInteractive();
    this.content = this.add.container(0, 0);
    this.renderChoices();

    this.input.keyboard?.on('keydown-ESC', () => this.skip());
  }

  private renderChoices() {
    this.content.add(pixelText(this, W / 2, 28, '遗物 · 三选一', 16, hex(P.accent)).setOrigin(0.5).setScale(1.6));
    this.content.add(pixelText(this, W / 2, 56, 'Boss 清场奖励：选一件收入待放置栏', 16, hex(P.textMuted)).setOrigin(0.5));

    const cardW = 176, cardH = 212, gap = 16;
    const total = this.choices.length * cardW + (this.choices.length - 1) * gap;
    const startX = (W - total) / 2;
    this.choices.forEach((d, i) => this.drawCard(d, startX + i * (cardW + gap), 84, cardW, cardH));

    this.drawButton(W / 2 - 50, 310, 100, 24, '跳过', () => this.skip());
  }

  /** 跳过本次遗物奖励，不获得任何遗物 */
  private skip() {
    this.finish('已跳过遗物选择');
  }

  private drawCard(d: RelicDef, x: number, y: number, w: number, h: number) {
    const g = this.add.graphics();
    g.fillStyle(P.panelAlt, 1);
    g.fillRoundedRect(x, y, w, h, 6);
    g.lineStyle(2, P.borderLit, 1);
    g.strokeRoundedRect(x, y, w, h, 6);
    g.fillStyle(P.accent, 0.85);
    g.fillRoundedRect(x, y, w, 3, 2);
    this.content.add(g);

    this.content.add(pixelText(this, x + w / 2, y + 14, d.name, 16, hex(P.text)).setOrigin(0.5).setScale(1.4));
    this.content.add(pixelText(this, x + w / 2, y + 44, `${RELIC_SIZE_NAMES[d.size]} · ${RELIC_TAG_NAMES[d.tag]}`, 16, hex(P.accent)).setOrigin(0.5));
    this.content.add(pixelText(this, x + w / 2, y + 64, `占用 ${d.shape.w * d.shape.h} 格 · ◆${d.price}`, 16, hex(P.textMuted)).setOrigin(0.5));

    wrap(d.effect, 10).forEach((line, i) => {
      this.content.add(pixelText(this, x + 12, y + 92 + i * 18, line, 16, hex(P.textBody)));
    });

    this.content.add(pixelText(this, x + w / 2, y + h - 30, '点击收进待放置栏', 16, hex(P.textDim)).setOrigin(0.5));

    const zone = this.add.zone(x + w / 2, y + h / 2, w, h).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.choose(d);
    });
    this.content.add(zone);
  }

  // ---------- 操作 ----------

  /** 选中直接收进待放置栏，落位在 I 面板遗物页签自由拖拽完成 */
  private choose(d: RelicDef) {
    relicState.addToStash(d.id);
    this.finish(`遗物已收入待放置栏 · ${d.name}`);
  }

  private finish(message: string) {
    const game = this.scene.get('game') as GameScene;
    this.scene.resume('game');
    game.showRewardToast(message);
    this.scene.stop();
  }

  private drawButton(x: number, y: number, w: number, h: number, label: string, onClick: () => void) {
    const g = this.add.graphics();
    const paint = (hover: boolean) => {
      g.clear();
      g.fillStyle(hover ? P.slotSelected : P.panelAlt, 1);
      g.fillRoundedRect(x, y, w, h, 4);
      g.lineStyle(1, hover ? P.accent : P.border, 1);
      g.strokeRoundedRect(x, y, w, h, 4);
    };
    paint(false);
    this.content.add(g);
    this.content.add(pixelText(this, x + w / 2, y + 4, label, 16, hex(P.text)).setOrigin(0.5, 0));
    const zone = this.add.zone(x + w / 2, y + h / 2, w, h).setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => paint(true));
    zone.on('pointerout', () => paint(false));
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      onClick();
    });
    this.content.add(zone);
  }
}
