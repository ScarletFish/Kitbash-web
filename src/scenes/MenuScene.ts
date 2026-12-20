import Phaser from 'phaser';
import { buildTextures, registerAnimations, pixelText } from '../textures';
import { loadPartTextures } from '../weapon/partTextures';
import { CFG } from '../config';
import { hex } from '../palette';
import { readSave, restoreSave, resetProgress } from '../save';

const P = CFG.palette;

export class MenuScene extends Phaser.Scene {
  private startBtn!: Phaser.GameObjects.Container;
  private stars: Phaser.GameObjects.Image[] = [];

  constructor() { super('menu'); }

  preload() {
    this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    loadPartTextures(this);

    // ---- Hero 动画帧（骑士 16×28）----
    for (let i = 0; i < 4; i++) {
      this.load.image(`hero_idle_${i}`, `art/entities/knight_m_idle_anim_f${i}.png`);
      this.load.image(`hero_run_${i}`,  `art/entities/knight_m_run_anim_f${i}.png`);
    }
    // ---- 近战敌人 goblin（16×16）----
    for (let i = 0; i < 4; i++) {
      this.load.image(`goblin_idle_${i}`, `art/entities/goblin_idle_anim_f${i}.png`);
      this.load.image(`goblin_run_${i}`,  `art/entities/goblin_run_anim_f${i}.png`);
    }
    // ---- 远程敌人 skelet（16×16）----
    for (let i = 0; i < 4; i++) {
      this.load.image(`skelet_idle_${i}`, `art/entities/skelet_idle_anim_f${i}.png`);
      this.load.image(`skelet_run_${i}`,  `art/entities/skelet_run_anim_f${i}.png`);
    }
    // ---- 炸弹敌人 imp（16×16）----
    for (let i = 0; i < 4; i++) {
      this.load.image(`imp_idle_${i}`, `art/entities/imp_idle_anim_f${i}.png`);
      this.load.image(`imp_run_${i}`,  `art/entities/imp_run_anim_f${i}.png`);
    }
    // ---- Boss big_demon（32×36）----
    for (let i = 0; i < 4; i++) {
      this.load.image(`boss_idle_${i}`, `art/entities/big_demon_idle_anim_f${i}.png`);
      this.load.image(`boss_run_${i}`,  `art/entities/big_demon_run_anim_f${i}.png`);
    }

    // ---- 地砖 / 墙体 / 装饰（16×16，buildRoom 里放大 2x = 32px）----
    for (let i = 1; i <= 8; i++) this.load.image(`floor${i}`, `art/tiles/floor_${i}.png`);
    this.load.image('floor0', 'art/tiles/floor_1.png');
    const wallKeys = [
      'wall', 'wall_left', 'wall_right', 'wall_mid',
      'wall_top_left', 'wall_top_mid', 'wall_top_right',
      'wall_edge_left', 'wall_edge_right', 'wall_edge_mid_left', 'wall_edge_mid_right',
      'wall_edge_top_left', 'wall_edge_top_right', 'wall_edge_bottom_left', 'wall_edge_bottom_right',
      'wall_hole_1', 'wall_hole_2', 'column', 'column_wall',
    ];
    wallKeys.forEach((k) => this.load.image(k, `art/tiles/${k === 'wall' ? 'wall_mid' : k}.png`));
    this.load.image('skull', 'art/props/skull.png');
    this.load.image('crate', 'art/props/crate.png');
    this.load.image('chest', 'art/props/chest_full_open_anim_f0.png');
    for (const c of ['red', 'blue', 'green', 'yellow']) this.load.image(`banner_${c}`, `art/props/wall_banner_${c}.png`);
    this.load.image('fountain_top', 'art/props/wall_fountain_top_1.png');
    this.load.image('fountain_basin', 'art/props/wall_fountain_basin_blue_anim_f0.png');
    this.load.image('goo', 'art/props/wall_goo.png');
    this.load.image('hole', 'art/props/hole.png');

    // ---- 掉落物 & 弹丸 ----
    for (let i = 0; i < 4; i++) this.load.image(`coin_${i}`, `art/props/coin_anim_f${i}.png`);
    for (let i = 0; i < 3; i++) this.load.image(`bomb_${i}`, `art/props/bomb_f${i}.png`);
    this.load.image('potion', 'art/props/flask_red.png');
    this.load.image('arrow',  'art/props/weapon_arrow.png');
  }

  create() {
    buildTextures(this);
    registerAnimations(this);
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

    // 存档入口
    const save = readSave();
    if (import.meta.env.DEV) console.log('[menu]', save ? `continue layer=${save.layer}` : 'new game', location.origin);
    this.startBtn = this.makeButton(CFG.view.w / 2, 202, 200, 40, save ? `继续游戏（第${save.layer}层）` : '开始游戏', true, () => {
      if (save) restoreSave(save);
      else resetProgress();
      this.startGame(save ? save.layer : 1, save?.cleared ?? false);
    });
    if (save) {
      this.makeButton(CFG.view.w / 2, 250, 160, 30, '重新开始', false, () => {
        resetProgress();
        this.startGame(1, false);
      });
    }

    // 操作说明入口
    this.makeButton(CFG.view.w / 2, save ? 298 : 252, 160, 34, '操作说明', false, () => {
      this.cameras.main.fadeOut(200, 0, 0, 0);
      this.time.delayedCall(210, () => this.scene.start('help'));
    });

    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.applyDeepLink();
  }

  private startGame(layer: number, cleared: boolean) {
    this.cameras.main.fadeOut(250, 0, 0, 0);
    this.time.delayedCall(260, () => this.scene.start('game', { layer, cleared }));
  }

  private applyDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const target = params.get('scene');
    if (target === 'help') {
      this.time.delayedCall(0, () => this.scene.start('help'));
      return;
    }
    if (target !== 'game' && target !== 'pause' && target !== 'relic' && !params.get('ui')) return;

    const save = params.get('save') === '1' ? readSave() : null;
    if (save) restoreSave(save);
    const rawLayer = Number(params.get('layer'));
    const layer = Number.isFinite(rawLayer) && rawLayer >= 1
      ? Math.min(999, Math.floor(rawLayer))
      : save?.layer ?? 1;
    this.time.delayedCall(0, () => this.scene.start('game', { layer, cleared: save?.cleared ?? false }));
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
