// 战斗特效模块：纯 Phaser.Graphics + Tween 渲染，不处理任何游戏逻辑。
// 从 GameScene 抽离，接收 scene 上下文 + 参数即渲染即销毁。
import Phaser from 'phaser';

/** 手持武器的视觉位置（GameScene 同逻辑搬过来做数学工具） */
export function handPoint(x: number, y: number, angle: number) {
  return { x: x + Math.cos(angle) * 8, y: y + Math.sin(angle) * 8 };
}

/** 剑：填充扇形 + 外缘弧线 + 内侧斜切 */
export function slashEffect(scene: Phaser.Scene, x: number, y: number, angle: number, range: number, arc: number, color: number) {
  const g = scene.add.graphics().setDepth(19);
  g.slice(x, y, range, angle - arc / 2, angle + arc / 2, false);
  g.fillStyle(color, 0.24); g.fillPath();
  g.lineStyle(4, color, 0.95); g.strokePath();
  g.lineStyle(2, 0xffffff, 0.7);
  g.beginPath(); g.arc(x, y, range * 0.72, angle - arc / 2 * 0.8, angle + arc / 2 * 0.8, false); g.strokePath();
  scene.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
}

/** 枪：窄长突刺锥，沿方向前后拉伸 */
export function thrustEffect(scene: Phaser.Scene, x: number, y: number, angle: number, range: number, color: number) {
  const g = scene.add.graphics().setDepth(19);
  const tx = x + Math.cos(angle) * range, ty = y + Math.sin(angle) * range;
  const px = -Math.sin(angle) * 7, py = Math.cos(angle) * 7;
  g.fillStyle(color, 0.6);
  g.fillPoints([
    new Phaser.Math.Vector2(x + px, y + py), new Phaser.Math.Vector2(tx, ty),
    new Phaser.Math.Vector2(x - px, y - py),
  ], true);
  g.lineStyle(2, 0xffffff, 0.9); g.strokeLineShape(new Phaser.Geom.Line(x, y, tx, ty));
  scene.tweens.add({ targets: g, alpha: 0, duration: 170, onComplete: () => g.destroy() });
}

/** 斧：一段厚重斧刃弧绕角色横扫一圈（world 坐标逐帧跟随玩家武器位置） */
export function spinEffect(
  scene: Phaser.Scene, x: number, y: number, range: number, color: number,
  getPlayerHand: () => { x: number; y: number },
) {
  const g = scene.add.graphics().setDepth(19);
  const band = range * 0.42;
  g.lineStyle(band, color, 0.42); g.strokeCircle(0, 0, range - band / 2);
  g.lineStyle(4, color, 0.95); g.strokeCircle(0, 0, range);
  g.lineStyle(2, 0xffffff, 0.8); g.strokeCircle(0, 0, range - 2);
  g.setPosition(x, y);
  scene.tweens.add({
    targets: g, alpha: 0, duration: 260,
    onUpdate: () => { const hp = getPlayerHand(); g.setPosition(hp.x, hp.y); },
    onComplete: () => g.destroy(),
  });
}

/** 剑气：宽幅直线光束 + 双侧辉光 */
export function beamEffect(scene: Phaser.Scene, x: number, y: number, angle: number, range: number, width: number, color: number) {
  const g = scene.add.graphics().setDepth(19);
  const ex = x + Math.cos(angle) * range, ey = y + Math.sin(angle) * range;
  const px = -Math.sin(angle) * width / 2, py = Math.cos(angle) * width / 2;
  g.fillStyle(color, 0.55);
  g.fillPoints([
    new Phaser.Math.Vector2(x + px, y + py), new Phaser.Math.Vector2(ex + px, ey + py),
    new Phaser.Math.Vector2(ex - px, ey - py), new Phaser.Math.Vector2(x - px, y - py),
  ], true);
  g.lineStyle(3, 0xffffff, 0.95); g.strokeLineShape(new Phaser.Geom.Line(x, y, ex, ey));
  g.lineStyle(1, color, 0.8);
  g.strokeLineShape(new Phaser.Geom.Line(x + px * 1.6, y + py * 1.6, ex + px * 1.6, ey + py * 1.6));
  g.strokeLineShape(new Phaser.Geom.Line(x - px * 1.6, y - py * 1.6, ex - px * 1.6, ey - py * 1.6));
  scene.tweens.add({ targets: g, alpha: 0, duration: 240, onComplete: () => g.destroy() });
}

/** 地裂：锯齿折线，沿方向延伸 */
export function crackEffect(scene: Phaser.Scene, x: number, y: number, angle: number, range: number, color: number) {
  const g = scene.add.graphics().setDepth(19);
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const px = -uy, py = ux;
  const pts: Phaser.Math.Vector2[] = [new Phaser.Math.Vector2(x, y)];
  const steps = 7;
  for (let i = 1; i <= steps; i++) {
    const d = range * i / steps;
    const off = (i % 2 ? 1 : -1) * (3 + Math.random() * 5);
    pts.push(new Phaser.Math.Vector2(x + ux * d + px * off, y + uy * d + py * off));
  }
  g.lineStyle(3, color, 0.95); g.strokePoints(pts, false);
  g.lineStyle(1, 0xffffff, 0.7); g.strokePoints(pts, false);
  scene.tweens.add({ targets: g, alpha: 0, duration: 300, onComplete: () => g.destroy() });
}

/** 圣剑：落点十字光柱 + 双环 */
export function fallEffect(scene: Phaser.Scene, x: number, y: number, color: number, radius: number) {
  const g = scene.add.graphics().setDepth(19);
  g.fillStyle(color, 0.3);
  g.fillRect(x - 5, y - radius * 1.6, 10, radius * 2.2);
  g.fillRect(x - radius * 0.8, y - 5, radius * 1.6, 10);
  g.lineStyle(3, 0xffffff, 0.95);
  g.lineBetween(x, y - radius * 1.6, x, y + radius * 0.6);
  g.lineStyle(2, color, 0.9);
  g.strokeCircle(x, y, radius);
  g.strokeCircle(x, y, radius * 0.6);
  scene.tweens.add({ targets: g, alpha: 0, duration: 340, onComplete: () => g.destroy() });
}

/** 通用直线光束（beamEffect 的简化版） */
export function lineEffect(scene: Phaser.Scene, x: number, y: number, angle: number, range: number, width: number, color: number) {
  const g = scene.add.graphics().setDepth(19);
  const ex = x + Math.cos(angle) * range, ey = y + Math.sin(angle) * range;
  const perpX = -Math.sin(angle) * width / 2, perpY = Math.cos(angle) * width / 2;
  g.fillStyle(color, 0.5);
  g.fillPoints([
    new Phaser.Math.Vector2(x + perpX, y + perpY), new Phaser.Math.Vector2(ex + perpX, ey + perpY),
    new Phaser.Math.Vector2(ex - perpX, ey - perpY), new Phaser.Math.Vector2(x - perpX, y - perpY),
  ], true);
  g.lineStyle(2, color, 0.95); g.strokeLineShape(new Phaser.Geom.Line(x, y, ex, ey));
  scene.tweens.add({ targets: g, alpha: 0, duration: 200, onComplete: () => g.destroy() });
}

/** 爆炸环：从小变大向外扩散 */
export function ringEffect(scene: Phaser.Scene, x: number, y: number, color: number, diameter: number) {
  const g = scene.add.graphics().setDepth(19);
  const grow = { r: diameter / 2 };
  scene.tweens.add({
    targets: grow, r: diameter * 0.8, duration: 320,
    onUpdate: () => { g.clear(); g.lineStyle(3, color, 0.9); g.strokeCircle(x, y, grow.r); },
    onComplete: () => g.destroy(),
  });
}

/** 击中粒子爆散 */
export function burst(scene: Phaser.Scene, x: number, y: number, color: number, count: number) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 30 + Math.random() * 70;
    const p = scene.add.image(x, y, 'px').setTint(color).setScale(1 + Math.random() * 2).setDepth(22)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
      targets: p, x: x + Math.cos(a) * s * 0.4, y: y + Math.sin(a) * s * 0.4,
      alpha: 0, scale: 0, duration: 280 + Math.random() * 220, onComplete: () => p.destroy(),
    });
  }
}

/** 敌人近战扇形预警弧（melee_swing projectile 特效） */
export function meleeArc(scene: Phaser.Scene, x: number, y: number, angle: number, attackRange: number) {
  const arc = scene.add.graphics().setDepth(18);
  arc.lineStyle(4, 0xff6666, 0.9);
  arc.beginPath(); arc.arc(x, y, attackRange, angle - 0.9, angle + 0.9, false); arc.strokePath();
  scene.tweens.add({ targets: arc, alpha: 0, duration: 200, onComplete: () => arc.destroy() });
}
