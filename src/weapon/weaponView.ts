// 手持武器表现：四段部件拼装，以「末」部件为旋转轴心。
// 对齐原版 WeaponView.cs：整把武器跟随鼠标，挥砍扫过扇形、突刺沿方向前后位移。
import Phaser from 'phaser';
import { partTexKey } from './partTextures';
import { PART_SLOTS, type PartInstance } from './types';

const SEG_GAP = 16; // 相邻部件间距（16px 手持贴图一整格）

export class WeaponView {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private segments: Phaser.GameObjects.Image[] = [];

  private aim = 0;
  private swingFrom = 0;
  private swingArc = 0;
  private swingTime = -1;
  private swingDur = 0.16;

  private thrusting = false;
  private thrustTime = 0;
  private thrustDur = 0.15;
  private thrustDist = 0;
  private thrustDir = new Phaser.Math.Vector2(1, 0);
  private homeX = 0;
  private homeY = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.scene = scene;
    this.homeX = x;
    this.homeY = y;
    this.container = scene.add.container(x, y).setDepth(21);

    PART_SLOTS.forEach((slot) => {
      const seg = scene.add.image(0, -(3 - slot) * SEG_GAP, partTexKey(0, slot, 16));
      seg.setOrigin(0.5, 0.5);
      this.segments.push(seg);
      this.container.add(seg);
    });
  }

  /** 换装备后逐段刷新贴图：每段的武器类型取自身 part，插槽固定为首/中/后/末 */
  setParts(equipped: (PartInstance | null)[]) {
    PART_SLOTS.forEach((slot, i) => {
      const part = equipped[slot];
      const tex = part ? partTexKey(part.weapon, slot, 16) : partTexKey(0, slot, 16);
      this.segments[i].setTexture(tex);
    });
  }

  /** 每帧由 Player 传入鼠标方向（Phaser 弧度） */
  setAim(angle: number) {
    this.aim = angle;
  }

  /** 挥砍：以静止角为中心扫过 arcRad 弧度 */
  playSwing(arcRad: number, duration: number) {
    if (this.thrusting) return;
    this.swingArc = arcRad;
    this.swingDur = Math.max(0.05, duration);
    this.swingTime = 0;
  }

  /** 突刺：沿方向正弦前后位移 */
  playThrust(direction: number, distance: number, duration: number) {
    this.thrusting = true;
    this.thrustTime = 0;
    this.thrustDur = Math.max(0.05, duration);
    this.thrustDist = distance;
    this.thrustDir.set(Math.cos(direction), Math.sin(direction));
  }

  setPosition(x: number, y: number) {
    this.homeX = x;
    this.homeY = y;
    if (!this.thrusting) this.container.setPosition(x, y);
  }

  update(_time: number, delta: number) {
    const dt = delta / 1000;

    if (this.thrusting) {
      this.thrustTime += dt / this.thrustDur;
      const k = Math.sin(Math.min(1, this.thrustTime) * Math.PI);
      this.container.setPosition(
        this.homeX + this.thrustDir.x * this.thrustDist * k,
        this.homeY + this.thrustDir.y * this.thrustDist * k,
      );
      if (this.thrustTime >= 1) {
        this.thrusting = false;
        this.container.setPosition(this.homeX, this.homeY);
      }
      return;
    }

    const base = this.aim + Math.PI / 2;
    let angle = base;
    if (this.swingTime >= 0) {
      this.swingTime += dt / this.swingDur;
      const t = this.swingTime >= 1 ? 1 : this.swingTime;
      const eased = t * t * (3 - 2 * t); // SmoothStep
      angle = base - this.swingArc / 2 + this.swingArc * eased;
      if (this.swingTime >= 1) this.swingTime = -1;
    }
    this.container.setRotation(angle);
  }

  destroy() {
    this.container.destroy();
  }
}
