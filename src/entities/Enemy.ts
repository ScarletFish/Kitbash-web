import Phaser from 'phaser';
import { CFG, EnemyKind, type MinionSpec } from '../config';
import { enemyStatsForLayer } from '../enemyStats';
import { addEnemyGlow } from '../fx/RoomLights';

// 敌人：三种小怪 + Boss，各有特征化前摇提示
export class Enemy {
  scene: Phaser.Scene;
  sprite: Phaser.Physics.Arcade.Sprite;
  body: Phaser.Physics.Arcade.Body;
  kind: EnemyKind | 'boss';
  hp: number;
  maxHp: number;
  damage: number;
  private speed: number;

  private nextAtk = 0;
  private windupUntil = 0;
  private winding = false;
  private telegraph?: Phaser.GameObjects.Graphics;
  private hpBar?: Phaser.GameObjects.Graphics;
  private glow?: Phaser.GameObjects.PointLight;
  private stunnedUntil = 0;
  private ringCount = 0;

  onShoot?: (x: number, y: number, angle: number, speed: number, dmg: number, kind: string) => void;
  onBomb?: (x: number, y: number, dmg: number) => void;
  onDeath?: (e: Enemy) => void;
  onSlamHit?: (x: number, y: number, radius: number, dmg: number) => void;

  constructor(scene: Phaser.Scene, x: number, y: number, kind: EnemyKind | 'boss', layer: number) {
    this.scene = scene;
    this.kind = kind;
    const spec = kind === 'boss' ? CFG.boss : CFG.enemies[kind as EnemyKind];
    const stats = enemyStatsForLayer(kind, layer);

    // 用外部帧（fallback 单图在 textures.ts 里）
    const texBase = kind === 'boss' ? 'boss_idle_0' : `enemy_${kind}_idle_0`;
    const tex = scene.textures.exists(texBase) ? texBase : `enemy_${kind}`;

    this.sprite = scene.physics.add.sprite(x, y, tex).setDepth(15);
    this.body = this.sprite.body as Phaser.Physics.Arcade.Body;
    this.body.setCollideWorldBounds(true);
    if (kind === 'boss') {
      this.body.setSize(26, 26);
    } else {
      this.body.setSize(12, 12);
    }

    // 起始播放 idle 动画
    const idleAnim = kind === 'boss' ? 'boss_idle' : `enemy_${kind}_idle`;
    if (scene.anims.exists(idleAnim)) this.sprite.play(idleAnim);

    this.maxHp = this.hp = stats.hp;
    this.damage = stats.damage;
    this.speed = stats.speed;
    this.nextAtk = scene.time.now + 600 + Math.random() * 800;
    this.telegraph = scene.add.graphics().setDepth(14);
    this.hpBar = scene.add.graphics().setDepth(16);
    this.glow = addEnemyGlow(scene, x, y, kind === 'boss');
    this.drawHpBar();
  }

  /** 头顶血条：Boss 更宽，跟随本帧位置 */
  private drawHpBar() {
    const g = this.hpBar!;
    const w = this.isBoss ? 40 : 20;
    const y = this.y - (this.isBoss ? 24 : 15);
    const ratio = Math.max(0, this.hp / this.maxHp);
    g.clear();
    g.fillStyle(0x000000, 0.8); g.fillRect(this.x - w / 2 - 1, y - 1, w + 2, 5);
    g.fillStyle(this.isBoss ? 0xff4444 : 0x8fd468, 1); g.fillRect(this.x - w / 2, y, w * ratio, 3);
  }

  get x() { return this.sprite.x; }
  get y() { return this.sprite.y; }
  get isDead() { return this.hp <= 0; }
  get isBoss() { return this.kind === 'boss'; }

  update(time: number, delta: number, playerX: number, playerY: number) {
    if (this.isDead) return;
    this.telegraph!.clear();
    this.drawHpBar();
    if (this.glow) { this.glow.x = this.x; this.glow.y = this.y; }

    if (time < this.stunnedUntil) {
      this.body.setVelocity(0, 0);
      this.sprite.setTint(0x666666);
      return;
    }
    this.sprite.clearTint();

    const dist = Phaser.Math.Distance.Between(this.x, this.y, playerX, playerY);
    const angle = Phaser.Math.Angle.Between(this.x, this.y, playerX, playerY);
    const spec = this.kind === 'boss' ? CFG.boss : CFG.enemies[this.kind as EnemyKind];

    if (this.winding) {
      this.body.setVelocity(0, 0);
      // 前摇预警可视化
      this.drawTelegraph(angle);
      if (time >= this.windupUntil) {
        this.winding = false;
        this.executeAttack(angle, time, playerX, playerY);
      }
      return;
    }

    // 靠近玩家 / 保持在射程
    if (this.kind === 'melee' || this.kind === 'boss') {
      if (dist > (this.isBoss ? 40 : 20)) {
        this.body.setVelocity(Math.cos(angle) * this.speed, Math.sin(angle) * this.speed);
      } else {
        this.body.setVelocity(0, 0);
      }
    } else if (this.kind === 'archer') {
      if (dist > 150) this.body.setVelocity(Math.cos(angle) * this.speed, Math.sin(angle) * this.speed);
      else if (dist < 90) this.body.setVelocity(-Math.cos(angle) * this.speed, -Math.sin(angle) * this.speed);
      else this.body.setVelocity(0, 0);
    } else if (this.kind === 'bomber') {
      if (dist > 70) this.body.setVelocity(Math.cos(angle) * this.speed, Math.sin(angle) * this.speed);
      else this.body.setVelocity(0, 0);
    }

    // 攻击判定
    if (time > this.nextAtk && dist < this.attackRange()) {
      this.winding = true;
      const windup = this.isBoss ? 500 : (spec as MinionSpec).windup;
      this.windupUntil = time + windup;
    }

    // 朝向
    this.sprite.setFlipX(Math.cos(angle) < 0);

    // 动画切换：根据移动速度在 idle/run 之间切换
    const vx = this.body.velocity.x, vy = this.body.velocity.y;
    const moving = vx * vx + vy * vy > 20;
    const kindKey = this.isBoss ? 'boss' : `enemy_${this.kind}`;
    const runKey = `${kindKey}_run`, idleKey = `${kindKey}_idle`;
    const targetAnim = moving && this.scene.anims.exists(runKey) ? runKey : idleKey;
    if (this.sprite.anims.currentAnim?.key !== targetAnim) {
      if (this.scene.anims.exists(targetAnim)) this.sprite.play(targetAnim);
    }
  }

  private attackRange(): number {
    if (this.isBoss) return 120;
    return (CFG.enemies[this.kind as EnemyKind] as MinionSpec).atkRange;
  }

  private drawTelegraph(angle: number) {
    const g = this.telegraph!;
    const color = this.isBoss ? 0xff2222 : 0xff4444;
    g.lineStyle(2, color, 0.9);
    if (this.kind === 'melee' || this.isBoss) {
      // 红光扇形劈砍预警
      g.slice(this.x, this.y, CFG.player.attackRange + 20, angle - 0.5, angle + 0.5, false);
      g.fillStyle(color, 0.18);
      g.fillPath();
      g.strokePath();
    } else if (this.kind === 'archer') {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      g.lineStyle(2, color, 0.9);
      for (let d = 12; d < 260; d += 15) {
        g.lineBetween(this.x + dx * d, this.y + dy * d, this.x + dx * (d + 8), this.y + dy * (d + 8));
      }
    } else if (this.kind === 'bomber') {
      // 同心圆爆炸预警
      g.strokeCircle(this.x, this.y, 46);
      g.strokeCircle(this.x, this.y, 30);
      g.fillStyle(color, 0.12);
      g.fillCircle(this.x, this.y, 46);
    }
  }

  private executeAttack(angle: number, time: number, playerX: number, playerY: number) {
    if (this.isBoss) {
      // Boss 交替：砸地 / 环形弹幕
      this.ringCount++;
      if (this.ringCount % 2 === 0) {
        // 环形 8 发弹幕
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 / 8) * i;
          this.onShoot?.(this.x, this.y, a, 130, this.damage, 'orb');
        }
        this.nextAtk = time + CFG.boss.ringCd;
      } else {
        // 范围砸地
        this.onSlamHit?.(this.x, this.y, 70, this.damage);
        this.spawnShockwave(this.x, this.y, 70);
        this.nextAtk = time + CFG.boss.slamCd;
      }
      return;
    }

    const spec = CFG.enemies[this.kind as EnemyKind];
    if (this.kind === 'archer') {
      // 原项目 ArrowProjectile：前摇结束瞬间锁定玩家方向，速度 9 单位/秒
      const aim = Phaser.Math.Angle.Between(this.x, this.y, playerX, playerY);
      this.onShoot?.(this.x, this.y, aim, 190, this.damage, 'arrow');
    } else if (this.kind === 'bomber') {
      // 原项目 BombWarning：在玩家位置投放预警圈，2 秒后爆炸
      this.onBomb?.(playerX, playerY, this.damage);
    } else {
      // 近战：扇形命中由 GameScene 的近战判定统一处理，这里发信号
      this.onShoot?.(this.x, this.y, angle, 0, this.damage, 'melee_swing');
    }
    this.nextAtk = time + (spec as MinionSpec).cd;
  }

  private spawnShockwave(x: number, y: number, radius: number) {
    const ring = this.scene.add.circle(x, y, 8, 0xff4444, 0.35).setStrokeStyle(3, 0xff6666, 0.9).setDepth(14);
    this.scene.tweens.add({ targets: ring, radius, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
  }

  takeDamage(dmg: number) {
    if (this.isDead) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(60, () => { if (!this.isDead) this.sprite.clearTint(); });
    // 击退
    this.body.setVelocity(this.body.velocity.x * 0.3, this.body.velocity.y * 0.3);
    if (this.isDead) {
      this.telegraph?.destroy();
      this.hpBar?.destroy();
      this.hpBar = undefined;
      this.onDeath?.(this);
    }
    return true;
  }

  stun(ms: number) { this.stunnedUntil = this.scene.time.now + ms; }

  destroy() {
    this.telegraph?.destroy();
    this.hpBar?.destroy();
    this.glow?.destroy();
    this.sprite.destroy();
  }
}
