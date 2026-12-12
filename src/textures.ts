// 程序化像素纹理：全部用 Graphics 画出来，不依赖任何外部图片资源。
// 这正是 Web 栈做 Demo 的优势——美术缺位时，代码就能顶上，且随时可调。
import Phaser from 'phaser';
import { CFG } from './config';

const P = CFG.palette;

function pixelArt(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

export function buildTextures(scene: Phaser.Scene) {
  // ---- 地砖（32px，带轻微噪点变化）----
  [0, 1].forEach((variant) => {
    pixelArt(scene, `floor${variant}`, 32, 32, (g) => {
      g.fillStyle(variant ? P.floorAlt : P.floor, 1);
      g.fillRect(0, 0, 32, 32);
      g.fillStyle(P.grout, 1);
      g.fillRect(0, 0, 32, 1);
      g.fillRect(0, 0, 1, 32);
      g.fillStyle(0xffffff, 0.03);
      g.fillRect(2, 2, 12, 2);
      g.fillRect(18, 14, 8, 2);
      if (variant) { g.fillRect(6, 22, 6, 2); }
    });
  });

  // ---- 墙体（32px）----
  pixelArt(scene, 'wall', 32, 32, (g) => {
    g.fillStyle(P.wall, 1); g.fillRect(0, 0, 32, 32);
    g.fillStyle(P.wallTop, 1); g.fillRect(0, 0, 32, 6);
    g.fillStyle(P.grout, 1);
    g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32);
    g.fillRect(0, 16, 32, 1); g.fillRect(16, 16, 1, 16);
  });

  // ---- 玩家（16x20，正面小英雄）----
  pixelArt(scene, 'hero', 16, 20, (g) => {
    // 头发
    g.fillStyle(0x3a2418, 1); g.fillRect(4, 1, 8, 4);
    // 脸
    g.fillStyle(0xf0c090, 1); g.fillRect(4, 4, 8, 5);
    g.fillStyle(0x222, 1); g.fillRect(5, 6, 1, 1); g.fillRect(10, 6, 1, 1);
    // 身体（主题色铠甲）
    g.fillStyle(P.armor, 1); g.fillRect(3, 9, 10, 7);
    g.fillStyle(P.armorDark, 1); g.fillRect(3, 14, 10, 2);
    // 手
    g.fillStyle(0xf0c090, 1); g.fillRect(1, 10, 2, 4); g.fillRect(13, 10, 2, 4);
    // 腿
    g.fillStyle(P.grout, 1); g.fillRect(4, 16, 3, 4); g.fillRect(9, 16, 3, 4);
  });

  // ---- 武器：剑（跟随鼠标旋转）----
  pixelArt(scene, 'sword', 4, 22, (g) => {
    g.fillStyle(0xd8d8e8, 1); g.fillRect(1, 0, 2, 16);
    g.fillStyle(0x9a9ab0, 1); g.fillRect(0, 0, 1, 16);
    g.fillStyle(0xc9a227, 1); g.fillRect(0, 16, 4, 2);
    g.fillStyle(0x8a5a2b, 1); g.fillRect(1, 18, 2, 4);
  });

  // ---- 武器：长枪（细长枪身 + 三角枪头）----
  pixelArt(scene, 'spear', 4, 28, (g) => {
    g.fillStyle(0xc8b8a0, 1); g.fillRect(1, 4, 2, 18);       // 枪杆
    g.fillStyle(0xe8f0ff, 1); g.fillRect(1, 0, 2, 4); g.fillRect(0, 2, 4, 2); // 枪头
    g.fillStyle(0x8a5a2b, 1); g.fillRect(0, 22, 4, 2);      // 缠柄
  });

  // ---- 武器：巨斧（宽刃 + 短柄）----
  pixelArt(scene, 'axe', 12, 22, (g) => {
    g.fillStyle(0x8a5a2b, 1); g.fillRect(5, 8, 2, 14);      // 斧柄
    g.fillStyle(0xd8a060, 1); g.fillRect(1, 0, 10, 9);      // 宽刃
    g.fillStyle(0xf0c080, 1); g.fillRect(1, 0, 2, 9);       // 刃高光
    g.fillStyle(0x9a6030, 1); g.fillRect(5, 0, 2, 9);       // 刃中脊
  });

  // ---- 敌人 ----
  const enemyBody = (key: string, color: number, eye: number, horns: boolean) => {
    pixelArt(scene, key, 16, 16, (g) => {
      if (horns) {
        g.fillStyle(0x2a1020, 1); g.fillRect(3, 0, 3, 3); g.fillRect(10, 0, 3, 3);
      }
      g.fillStyle(color, 1); g.fillRect(2, 3, 12, 11);
      g.fillStyle(0x000000, 0.25); g.fillRect(2, 12, 12, 2);
      g.fillStyle(eye, 1); g.fillRect(4, 6, 3, 2); g.fillRect(9, 6, 3, 2);
      g.fillStyle(0xffffff, 0.5); g.fillRect(4, 6, 1, 1); g.fillRect(9, 6, 1, 1);
    });
  };
  enemyBody('enemy_melee', CFG.enemies.melee.color, 0xffeeee, true);
  enemyBody('enemy_archer', CFG.enemies.archer.color, 0xeeffee, false);
  enemyBody('enemy_bomber', CFG.enemies.bomber.color, 0xffeeff, false);

  // ---- Boss（32x32 恶魔）----
  pixelArt(scene, 'boss', 32, 32, (g) => {
    g.fillStyle(0x2a0810, 1);
    g.fillRect(4, 2, 5, 6); g.fillRect(23, 2, 5, 6); // 角
    g.fillStyle(CFG.boss.color, 1); g.fillRect(4, 6, 24, 20);
    g.fillStyle(0x7a1020, 1); g.fillRect(4, 22, 24, 4);
    g.fillStyle(0xffee00, 1); g.fillRect(8, 12, 5, 4); g.fillRect(19, 12, 5, 4);
    g.fillStyle(0x000, 1); g.fillRect(10, 13, 2, 2); g.fillRect(21, 13, 2, 2);
    g.fillStyle(0xffffff, 1); g.fillRect(12, 20, 3, 2); g.fillRect(17, 20, 3, 2);
  });

  // ---- 掉落物 ----
  pixelArt(scene, 'coin', 8, 8, (g) => {
    g.fillStyle(0xb8860b, 1); g.fillRect(1, 1, 6, 6);
    g.fillStyle(P.gold, 1); g.fillRect(2, 1, 4, 6); g.fillRect(1, 2, 6, 4);
    g.fillStyle(0xfff5b0, 1); g.fillRect(2, 2, 2, 2);
  });
  pixelArt(scene, 'potion', 8, 10, (g) => {
    g.fillStyle(0x222, 1); g.fillRect(3, 0, 2, 2);
    g.fillStyle(0xe05252, 1); g.fillRect(2, 2, 4, 7);
    g.fillStyle(0xff8888, 1); g.fillRect(2, 2, 1, 5);
  });

  // ---- 弹丸 ----
  pixelArt(scene, 'arrow', 8, 3, (g) => {
    g.fillStyle(0xdddd88, 1); g.fillRect(0, 1, 7, 1);
    g.fillStyle(0xffffff, 1); g.fillRect(7, 0, 1, 3);
  });
  pixelArt(scene, 'bomb', 10, 10, (g) => {
    g.fillStyle(0x222, 1); g.fillRect(2, 2, 6, 6);
    g.fillStyle(0x555, 1); g.fillRect(3, 3, 2, 2);
    g.fillStyle(0xff8844, 1); g.fillRect(7, 0, 2, 2);
  });

  // ---- 传送门 ----
  pixelArt(scene, 'portal', 24, 32, (g) => {
    g.fillStyle(0x2a1608, 1); g.fillRect(2, 2, 20, 30);
    g.fillStyle(P.portal, 0.85); g.fillRect(4, 4, 16, 26);
    g.fillStyle(P.portalBright, 0.9); g.fillRect(8, 6, 8, 22);
    g.fillStyle(0xffffff, 0.7); g.fillRect(11, 8, 2, 18);
  });

  // ---- 白色方块（粒子/通用）----
  pixelArt(scene, 'px', 2, 2, (g) => {
    g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 2, 2);
  });
}

export function pixelText(
  scene: Phaser.Scene,
  x: number, y: number, text: string,
  size: 16 | 32 = 16, color = '#ffffff',
): Phaser.GameObjects.BitmapText {
  return scene.add.bitmapText(x, y, 'vonwaon', text, size).setTint(Phaser.Display.Color.HexStringToColor(color).color);
}
