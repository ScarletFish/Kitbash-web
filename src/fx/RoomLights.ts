// 房间光照：一层整场冷雾（烘焙径向渐变）+ 角色 / 敌人 / 传送门的加色光斑。
// 不开 lights 系统，光只做叠加，不改地板墙砖的像素，改观感只动顶部几组常量 + palette 的 fog/glow/enemyGlow
import Phaser from 'phaser';
import { CFG } from '../config';

const P = CFG.palette;

// 冷雾：中心最淡、四角最浓。radius 是椭圆长轴相对房间宽度的比例
const FOG = { centerAlpha: 0.05, edgeAlpha: 0.66, radius: 0.58 };
const PLAYER = { radius: 64, intensity: 0.15 };
const PORTAL = { radius: 84, intensity: 0.32 };
const ENEMY = { radius: 28, intensity: 0.06 };
const ENEMY_BOSS = { radius: 62, intensity: 0.18 };

const rgb = (n: number) => [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff] as const;

/** 整场冷雾：一张与房间等大的椭圆径向渐变，压在场景之上、敌人之下（depth 5） */
export function installFog(scene: Phaser.Scene) {
  const { w, h } = CFG.room;
  const key = `room_fog_${P.name}`;
  if (!scene.textures.exists(key)) {
    const canvas = scene.textures.createCanvas(key, w, h)!;
    const ctx = canvas.getContext();
    const [r, g, b] = rgb(P.fog);
    const cx = w / 2;
    const cy = h * 0.5;
    const radius = w * FOG.radius;
    const mid = FOG.centerAlpha + (FOG.edgeAlpha - FOG.centerAlpha) * 0.42;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, (h / w) * 1.18);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    grad.addColorStop(0, `rgba(${r},${g},${b},${FOG.centerAlpha})`);
    grad.addColorStop(0.55, `rgba(${r},${g},${b},${mid})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},${FOG.edgeAlpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.restore();

    // 顶部漏光：从上沿往下淡出的冷白，给整场一个光源方向
    const top = ctx.createLinearGradient(0, 0, 0, h * 0.42);
    top.addColorStop(0, 'rgba(176,190,212,0.13)');
    top.addColorStop(0.55, 'rgba(176,190,212,0.05)');
    top.addColorStop(1, 'rgba(176,190,212,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h * 0.42);

    canvas.refresh();
  }
  scene.add.image(w / 2, h / 2, key).setDepth(5);
}

/** 墙脚投影 + 墙顶高光：贴图是平的，靠这两笔把墙的厚度立起来 */
export function installDepthShading(scene: Phaser.Scene) {
  const { w, h, wall } = CFG.room;
  const x0 = wall;
  const y0 = wall;
  const x1 = w - wall;
  const y1 = h - wall;
  const g = scene.add.graphics().setDepth(4);

  // 墙顶高光：三层向外衰减的亮带，比单根硬线更像砖面的受光
  for (let i = 0; i < 3; i++) {
    g.lineStyle(1, P.glow, 0.085 - i * 0.025);
    g.strokeRect(x0 - i, y0 - i, x1 - x0 + i * 2, y1 - y0 + i * 2);
  }

  const steps = 9;
  const reach = 16;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * reach;
    g.lineStyle(1, 0x000000, 0.38 * (1 - i / steps) ** 1.5);
    g.lineBetween(x0, y0 + t, x1, y0 + t);
    g.lineBetween(x0, y1 - t, x1, y1 - t);
    g.lineBetween(x0 + t, y0, x0 + t, y1);
    g.lineBetween(x1 - t, y0, x1 - t, y1);
  }
}

/** 玩家随身光：位置由 GameScene.update 每帧同步 */
export function addPlayerGlow(scene: Phaser.Scene, x: number, y: number) {
  return scene.add.pointlight(x, y, P.glow, PLAYER.radius, PLAYER.intensity, 0.05).setDepth(23);
}

/** 敌人微光：随敌人移动，BOSS 换成血红且更大更亮 */
export function addEnemyGlow(scene: Phaser.Scene, x: number, y: number, boss: boolean) {
  const spec = boss ? ENEMY_BOSS : ENEMY;
  const color = boss ? P.hp : P.enemyGlow;
  return scene.add.pointlight(x, y, color, spec.radius, spec.intensity, 0.08).setDepth(13);
}

/** 传送门自发光：开门时调用一次 */
export function addPortalGlow(scene: Phaser.Scene, x: number, y: number) {
  const glow = scene.add.pointlight(x, y, P.portalBright, PORTAL.radius, PORTAL.intensity, 0.06).setDepth(24);
  scene.tweens.add({
    targets: glow,
    intensity: { from: PORTAL.intensity * 0.7, to: PORTAL.intensity * 1.2 },
    scale: { from: 0.9, to: 1.08 },
    duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
  });
  return glow;
}

/** 一次性闪光：击杀等瞬间亮斑，衰减完自己销毁 */
export function flash(scene: Phaser.Scene, x: number, y: number, color: number, radius = 70, intensity = 0.9) {
  const glow = scene.add.pointlight(x, y, color, radius, intensity, 0.08).setDepth(24);
  scene.tweens.add({
    targets: glow, intensity: 0, scale: 1.6,
    duration: 220, ease: 'Quad.easeOut', onComplete: () => glow.destroy(),
  });
  return glow;
}
