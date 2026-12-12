// 程序化纹理 fallback：外部素材缺失时的备份方案。
// hero/enemy/boss/floor/wall/coin/potion/arrow/bomb 等由 MenuScene.preload() 先加载外部 PNG。
import Phaser from 'phaser';
import { CFG } from './config';

const P = CFG.palette;

function pixelArt(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

/** 外部素材加载成功的 key 集合（由 preload 阶段填充） */
const EXTERNAL_KEYS = new Set([
  // Hero
  'hero_idle_0','hero_idle_1','hero_idle_2','hero_idle_3',
  'hero_run_0','hero_run_1','hero_run_2','hero_run_3',
  // Goblin (近战)
  'goblin_idle_0','goblin_idle_1','goblin_idle_2','goblin_idle_3',
  'goblin_run_0','goblin_run_1','goblin_run_2','goblin_run_3',
  // Skelet (远程)
  'skelet_idle_0','skelet_idle_1','skelet_idle_2','skelet_idle_3',
  'skelet_run_0','skelet_run_1','skelet_run_2','skelet_run_3',
  // Imp (炸弹)
  'imp_idle_0','imp_idle_1','imp_idle_2','imp_idle_3',
  'imp_run_0','imp_run_1','imp_run_2','imp_run_3',
  // Boss
  'boss_idle_0','boss_idle_1','boss_idle_2','boss_idle_3',
  'boss_run_0','boss_run_1','boss_run_2','boss_run_3',
  // 地图
  'floor0','floor1','wall',
  // 道具
  'coin_0','coin_1','coin_2','coin_3',
  'bomb_0','bomb_1','bomb_2',
  'potion','arrow',
]);

/** 程序化 fallback：外部图缺失时补位 */
export function buildTextures(scene: Phaser.Scene) {
  // ---- hero fallback（16×20）----
  if (!scene.textures.exists('hero_idle_0')) {
    pixelArt(scene, 'hero_idle_0', 16, 20, (g) => {
      g.fillStyle(0x3a2418, 1); g.fillRect(4, 1, 8, 4);
      g.fillStyle(0xf0c090, 1); g.fillRect(4, 4, 8, 5);
      g.fillStyle(0x222, 1); g.fillRect(5, 6, 1, 1); g.fillRect(10, 6, 1, 1);
      g.fillStyle(P.armor, 1); g.fillRect(3, 9, 10, 7);
      g.fillStyle(P.armorDark, 1); g.fillRect(3, 14, 10, 2);
      g.fillStyle(0xf0c090, 1); g.fillRect(1, 10, 2, 4); g.fillRect(13, 10, 2, 4);
      g.fillStyle(P.grout, 1); g.fillRect(4, 16, 3, 4); g.fillRect(9, 16, 3, 4);
    });
  }

  // ---- 敌人 fallback（16×16）----
  const enemyBody = (key: string, color: number, eye: number, horns: boolean) => {
    if (!scene.textures.exists(key)) {
      pixelArt(scene, key, 16, 16, (g) => {
        if (horns) { g.fillStyle(0x2a1020, 1); g.fillRect(3, 0, 3, 3); g.fillRect(10, 0, 3, 3); }
        g.fillStyle(color, 1); g.fillRect(2, 3, 12, 11);
        g.fillStyle(0x000000, 0.25); g.fillRect(2, 12, 12, 2);
        g.fillStyle(eye, 1); g.fillRect(4, 6, 3, 2); g.fillRect(9, 6, 3, 2);
        g.fillStyle(0xffffff, 0.5); g.fillRect(4, 6, 1, 1); g.fillRect(9, 6, 1, 1);
      });
    }
  };
  enemyBody('enemy_melee', CFG.enemies.melee.color, 0xffeeee, true);
  enemyBody('enemy_archer', CFG.enemies.archer.color, 0xeeffee, false);
  enemyBody('enemy_bomber', CFG.enemies.bomber.color, 0xffeeff, false);

  // ---- Boss fallback（32×32）----
  if (!scene.textures.exists('boss_idle_0')) {
    pixelArt(scene, 'boss_idle_0', 32, 32, (g) => {
      g.fillStyle(0x2a0810, 1);
      g.fillRect(4, 2, 5, 6); g.fillRect(23, 2, 5, 6);
      g.fillStyle(CFG.boss.color, 1); g.fillRect(4, 6, 24, 20);
      g.fillStyle(0x7a1020, 1); g.fillRect(4, 22, 24, 4);
      g.fillStyle(0xffee00, 1); g.fillRect(8, 12, 5, 4); g.fillRect(19, 12, 5, 4);
      g.fillStyle(0x000, 1); g.fillRect(10, 13, 2, 2); g.fillRect(21, 13, 2, 2);
      g.fillStyle(0xffffff, 1); g.fillRect(12, 20, 3, 2); g.fillRect(17, 20, 3, 2);
    });
  }

  // ---- 地砖 fallback（32×32 带轻微噪点变化）----
  [0, 1].forEach((variant) => {
    if (!scene.textures.exists(`floor${variant}`)) {
      pixelArt(scene, `floor${variant}`, 32, 32, (g) => {
        g.fillStyle(variant ? P.floorAlt : P.floor, 1);
        g.fillRect(0, 0, 32, 32);
        g.fillStyle(P.grout, 1);
        g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32);
        g.fillStyle(0xffffff, 0.03);
        g.fillRect(2, 2, 12, 2); g.fillRect(18, 14, 8, 2);
        if (variant) { g.fillRect(6, 22, 6, 2); }
      });
    }
  });

  // ---- 墙体 fallback（32×32）----
  if (!scene.textures.exists('wall')) {
    pixelArt(scene, 'wall', 32, 32, (g) => {
      g.fillStyle(P.wall, 1); g.fillRect(0, 0, 32, 32);
      g.fillStyle(P.wallTop, 1); g.fillRect(0, 0, 32, 6);
      g.fillStyle(P.grout, 1);
      g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32);
      g.fillRect(0, 16, 32, 1); g.fillRect(16, 16, 1, 16);
    });
  }

  // ---- 掉落/弹丸 fallback ----
  if (!scene.textures.exists('coin_0')) {
    pixelArt(scene, 'coin_0', 8, 8, (g) => {
      g.fillStyle(0xb8860b, 1); g.fillRect(1, 1, 6, 6);
      g.fillStyle(P.gold, 1); g.fillRect(2, 1, 4, 6); g.fillRect(1, 2, 6, 4);
      g.fillStyle(0xfff5b0, 1); g.fillRect(2, 2, 2, 2);
    });
  }
  if (!scene.textures.exists('potion')) {
    pixelArt(scene, 'potion', 8, 10, (g) => {
      g.fillStyle(0x222, 1); g.fillRect(3, 0, 2, 2);
      g.fillStyle(0xe05252, 1); g.fillRect(2, 2, 4, 7);
      g.fillStyle(0xff8888, 1); g.fillRect(2, 2, 1, 5);
    });
  }
  if (!scene.textures.exists('arrow')) {
    pixelArt(scene, 'arrow', 8, 3, (g) => {
      g.fillStyle(0xdddd88, 1); g.fillRect(0, 1, 7, 1);
      g.fillStyle(0xffffff, 1); g.fillRect(7, 0, 1, 3);
    });
  }
  if (!scene.textures.exists('bomb_0')) {
    pixelArt(scene, 'bomb_0', 10, 10, (g) => {
      g.fillStyle(0x222, 1); g.fillRect(2, 2, 6, 6);
      g.fillStyle(0x555, 1); g.fillRect(3, 3, 2, 2);
      g.fillStyle(0xff8844, 1); g.fillRect(7, 0, 2, 2);
    });
  }

  // ---- 保留：白色方块 + 武器 + 传送门（无外部图）----
  if (!scene.textures.exists('px')) {
    pixelArt(scene, 'px', 2, 2, (g) => { g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 2, 2); });
  }
  if (!scene.textures.exists('sword')) {
    pixelArt(scene, 'sword', 4, 22, (g) => {
      g.fillStyle(0xd8d8e8, 1); g.fillRect(1, 0, 2, 16);
      g.fillStyle(0x9a9ab0, 1); g.fillRect(0, 0, 1, 16);
      g.fillStyle(0xc9a227, 1); g.fillRect(0, 16, 4, 2);
      g.fillStyle(0x8a5a2b, 1); g.fillRect(1, 18, 2, 4);
    });
  }
  if (!scene.textures.exists('spear')) {
    pixelArt(scene, 'spear', 4, 28, (g) => {
      g.fillStyle(0xc8b8a0, 1); g.fillRect(1, 4, 2, 18);
      g.fillStyle(0xe8f0ff, 1); g.fillRect(1, 0, 2, 4); g.fillRect(0, 2, 4, 2);
      g.fillStyle(0x8a5a2b, 1); g.fillRect(0, 22, 4, 2);
    });
  }
  if (!scene.textures.exists('axe')) {
    pixelArt(scene, 'axe', 12, 22, (g) => {
      g.fillStyle(0x8a5a2b, 1); g.fillRect(5, 8, 2, 14);
      g.fillStyle(0xd8a060, 1); g.fillRect(1, 0, 10, 9);
      g.fillStyle(0xf0c080, 1); g.fillRect(1, 0, 2, 9);
      g.fillStyle(0x9a6030, 1); g.fillRect(5, 0, 2, 9);
    });
  }
  if (!scene.textures.exists('portal')) {
    pixelArt(scene, 'portal', 24, 32, (g) => {
      g.fillStyle(0x2a1608, 1); g.fillRect(2, 2, 20, 30);
      g.fillStyle(P.portal, 0.85); g.fillRect(4, 4, 16, 26);
      g.fillStyle(P.portalBright, 0.9); g.fillRect(8, 6, 8, 22);
      g.fillStyle(0xffffff, 0.7); g.fillRect(11, 8, 2, 18);
    });
  }
}

/** 注册动画帧：外部 PNG 已在 preload 阶段加载 */
export function registerAnimations(scene: Phaser.Scene) {
  const addSeq = (animKey: string, prefix: string, count = 4, frameRate = 10) => {
    const frames: Phaser.Types.Animations.AnimationFrame[] = [];
    for (let i = 0; i < count; i++) {
      const key = `${prefix}_${i}`;
      if (scene.textures.exists(key)) {
        frames.push({ key, frame: 0 });
      }
    }
    if (frames.length > 0 && !scene.anims.exists(animKey)) {
      scene.anims.create({ key: animKey, frames, frameRate, repeat: -1 });
    }
  };

  // Hero
  addSeq('hero_idle', 'hero_idle', 4, 8);
  addSeq('hero_run',  'hero_run',  4, 14);

  // Enemies
  addSeq('enemy_melee_idle', 'goblin_idle', 4, 8);
  addSeq('enemy_melee_run',  'goblin_run',  4, 12);
  addSeq('enemy_archer_idle', 'skelet_idle', 4, 8);
  addSeq('enemy_archer_run',  'skelet_run',  4, 12);
  addSeq('enemy_bomber_idle', 'imp_idle', 4, 8);
  addSeq('enemy_bomber_run',  'imp_run',  4, 12);

  // Boss
  addSeq('boss_idle', 'boss_idle', 4, 6);
  addSeq('boss_run',  'boss_run',  4, 10);

  // 道具
  addSeq('coin_anim', 'coin', 4, 10);
  addSeq('bomb_anim', 'bomb', 3, 12);
}

export function pixelText(
  scene: Phaser.Scene,
  x: number, y: number, text: string,
  size: 16 | 32 = 16, color = '#ffffff',
): Phaser.GameObjects.BitmapText {
  return scene.add.bitmapText(x, y, 'vonwaon', text, size).setTint(Phaser.Display.Color.HexStringToColor(color).color);
}
