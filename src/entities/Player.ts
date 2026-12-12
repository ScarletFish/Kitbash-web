import Phaser from 'phaser';
import { CFG } from '../config';
import { weaponState } from '../weapon/state';
import { getBasic, getHeavy, getQ, getE, type MoveDef, type BuffDef } from '../weapon/skills';
import { WeaponView } from '../weapon/weaponView';

// 玩家：加速度移动 + 鼠标朝向 + 三武器招式（普攻/蓄力重击/Q/E）+ 翻滚无敌帧
export class Player {
  scene: Phaser.Scene;
  sprite: Phaser.Physics.Arcade.Sprite;
  weapon: WeaponView;
  body: Phaser.Physics.Arcade.Body;

  hp: number = CFG.player.hpMax;
  maxHp: number = CFG.player.hpMax;
  energy: number = CFG.player.energyMax; // 技力
  gold = 0;

  private lastAttack = 0;
  private lastHeavy = 0;
  private lastQ = 0;
  private lastE = 0;
  private lastDodge = 0;
  private lastHit = 0;
  private dodgeUntil = 0;
  private invulnUntil = 0;
  private attackHeld = false;    // 左键/空格按住状态
  private chargeSince = 0;       // 按下时刻（蓄力计时起点）
  isCharging = false;
  chargeRatio = 0;
  facing = 0;

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private dodgeDir = new Phaser.Math.Vector2(0, 0);

  // 招式执行回调（由 GameScene 实现命中判定与特效）
  onAttack?: (move: MoveDef, x: number, y: number, angle: number, dmgMult: number) => void;
  onSkillQ?: (def: BuffDef, x: number, y: number) => void;
  onSkillE?: (def: MoveDef, x: number, y: number, angle: number, targetX: number, targetY: number, dmgMult: number) => void;
  onDodge?: () => void;
  onDeath?: () => void;
  onChargeChange?: (charging: boolean, ratio: number) => void;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.scene = scene;
    this.sprite = scene.physics.add.sprite(x, y, 'hero').setDepth(20);
    this.body = this.sprite.body as Phaser.Physics.Arcade.Body;
    this.body.setCollideWorldBounds(true);
    this.body.setSize(12, 14);
    this.body.setOffset(2, 4);

    this.weapon = new WeaponView(scene, x, y);
    this.syncWeaponTexture();

    const kb = scene.input.keyboard!;
    this.keys = {
      W: kb.addKey('W'), A: kb.addKey('A'), S: kb.addKey('S'), D: kb.addKey('D'),
      UP: kb.addKey('UP'), DOWN: kb.addKey('DOWN'), LEFT: kb.addKey('LEFT'), RIGHT: kb.addKey('RIGHT'),
      SHIFT: kb.addKey('SHIFT'), SPACE: kb.addKey('SPACE'),
      Q: kb.addKey('Q'), E: kb.addKey('E'),
    };
  }

  /** 换装备后逐段刷新手持贴图 */
  syncWeaponTexture() {
    this.weapon.setParts(weaponState.inv.equipped);
  }

  /** 面板攻速百分比（100 = 原速） */
  get attackSpeedPercent(): number {
    let p = 100 + weaponState.stats.bonusAttackSpeedPercent;
    if (this.scene.time.now < weaponState.aspdBuffUntil) p += 40;
    return p;
  }

  private effectiveCd(baseCd: number): number {
    return baseCd * 100 / Math.max(40, this.attackSpeedPercent);
  }

  private moveTowards(current: number, target: number, amount: number): number {
    if (current < target) return Math.min(current + amount, target);
    if (current > target) return Math.max(current - amount, target);
    return current;
  }

  get x() { return this.sprite.x; }
  get y() { return this.sprite.y; }
  get isDead() { return this.hp <= 0; }
  get isInvulnerable() {
    return this.scene.time.now < this.invulnUntil || this.scene.time.now < weaponState.holyStanceUntil;
  }
  get isDodging() { return this.scene.time.now < this.dodgeUntil; }

  update(time: number, delta: number) {
    if (this.isDead) return;
    const dt = delta / 1000;
    const k = this.keys;

    // 朝向：鼠标相对玩家
    const ptr = this.scene.input.activePointer;
    const world = this.scene.cameras.main.getWorldPoint(ptr.x, ptr.y);
    this.facing = Phaser.Math.Angle.Between(this.x, this.y, world.x, world.y);

    // 输入方向
    const dir = new Phaser.Math.Vector2(0, 0);
    if (k.A.isDown || k.LEFT.isDown) dir.x -= 1;
    if (k.D.isDown || k.RIGHT.isDown) dir.x += 1;
    if (k.W.isDown || k.UP.isDown) dir.y -= 1;
    if (k.S.isDown || k.DOWN.isDown) dir.y += 1;
    if (dir.lengthSq() > 0) dir.normalize();

    // 翻滚：锁定方向高速位移 + 无敌 + 贴图旋转
    if (this.isDodging) {
      this.body.setVelocity(this.dodgeDir.x * CFG.player.dodgeSpeed, this.dodgeDir.y * CFG.player.dodgeSpeed);
      this.sprite.setRotation(this.sprite.rotation + delta * 0.025);
    } else {
      this.sprite.setRotation(0);
      const target = dir.clone().scale(CFG.player.speed);
      const accel = dir.lengthSq() > 0 ? CFG.player.accel : CFG.player.decel;
      const vx = this.moveTowards(this.body.velocity.x, target.x, accel * dt);
      const vy = this.moveTowards(this.body.velocity.y, target.y, accel * dt);
      this.body.setVelocity(vx, vy);
    }

    // 触发翻滚
    if (Phaser.Input.Keyboard.JustDown(k.SHIFT) && time > this.lastDodge + CFG.player.dodgeCd && dir.lengthSq() > 0) {
      this.lastDodge = time;
      this.dodgeUntil = time + CFG.player.dodgeTime;
      this.invulnUntil = Math.max(this.invulnUntil, time + CFG.player.dodgeInvuln);
      this.dodgeDir.copy(dir);
      this.energy = Math.max(0, this.energy - 18);
      this.onDodge?.();
    }

    const w = weaponState.weaponType;

    // Q 技能：增益类
    if (Phaser.Input.Keyboard.JustDown(k.Q)) this.tryCastQ(time, w);

    // E 技能
    if (Phaser.Input.Keyboard.JustDown(k.E)) this.tryCastE(time, w, world);

    // 左键 / 空格：按下普攻；按住 >200ms 进入蓄力态（停止普攻连发）；松手释放重击
    // 蓄满时长按武器：剑/枪 2s、斧 1.5s；倍率剑 1.5→2.5、枪/斧 1.5→2.0
    const held = ptr.leftButtonDown() || k.SPACE.isDown;
    if (held && !this.attackHeld) {
      this.attackHeld = true;
      this.chargeSince = time;
      this.tryBasic(time, w);
    } else if (held && this.attackHeld) {
      const heldTime = time - this.chargeSince;
      const chargeMs = w === 2 ? 1500 : 2000;
      if (heldTime >= 200) {
        // 蓄力态：停止普攻连发，更新蓄力进度
        this.chargeRatio = Math.min(1, heldTime / chargeMs);
        this.isCharging = true;
        this.onChargeChange?.(true, this.chargeRatio);
      } else {
        // 短按窗口：按冷却普攻连发
        const basic = getBasic(w);
        if (time > this.lastAttack + this.effectiveCd(basic.cd)) this.tryBasic(time, w);
      }
    } else if (!held && this.attackHeld) {
      // 松手：蓄力态则释放重击，否则只有按下时的普攻
      this.attackHeld = false;
      if (this.isCharging) {
        this.isCharging = false;
        this.onChargeChange?.(false, 0);
        if (time > this.lastHeavy + 300) {
          const mult = w === 0 ? 1.5 + this.chargeRatio : 1.5 + this.chargeRatio * 0.5;
          this.tryHeavy(time, w, mult);
        }
      }
    }

    // 四段武器跟随鼠标（末部件为轴心），动作由招式触发
    const reach = this.isDodging ? 12 : 16;
    this.weapon.setAim(this.facing);
    this.weapon.setPosition(this.x + Math.cos(this.facing) * reach, this.y + Math.sin(this.facing) * reach);
    this.weapon.update(time, delta);

    // 受击闪烁
    this.sprite.setAlpha(this.isInvulnerable ? (Math.floor(time / 60) % 2 ? 0.4 : 1) : 1);
    this.energy = Math.min(CFG.player.energyMax, this.energy + dt * 4);
  }

  private dmgMultiplier(): number {
    return this.scene.time.now < weaponState.damageBuffUntil ? 1.5 : 1;
  }

  private tryBasic(time: number, w: number) {
    const basic = getBasic(w as 0);
    if (time < this.lastAttack + this.effectiveCd(basic.cd)) return;
    this.lastAttack = time;
    this.energy = Math.min(CFG.player.energyMax, this.energy + 5);
    this.playMoveVisual(basic, w);
    this.onAttack?.(basic, this.x, this.y, this.facing, this.dmgMultiplier());
  }

  private tryHeavy(time: number, w: number, chargeMult: number) {
    const heavy = getHeavy(w as 0);
    this.lastHeavy = time;
    this.playMoveVisual(heavy, w);
    this.onAttack?.(heavy, this.x, this.y, this.facing, this.dmgMultiplier() * chargeMult);
  }

  /** 招式动作：枪与剑气突刺用前后位移，其余用扇形挥砍 */
  private playMoveVisual(move: MoveDef, w: number) {
    if (move.shape === 'line' && w !== 2) {
      this.weapon.playThrust(this.facing, Math.min(10, move.range * 0.18), 0.15);
    } else if (move.shape === 'multi') {
      this.weapon.playThrust(this.facing, 8, 0.15);
    } else {
      this.weapon.playSwing(move.arc ?? 1.15, 0.16);
    }
  }

  private tryCastQ(time: number, w: number) {
    const q = getQ(w as 0);
    if (this.energy < q.techCost || time < this.lastQ + q.cd) return;
    this.lastQ = time;
    this.energy -= q.techCost;
    const until = time + q.duration;
    if (q.buff === 'damage') weaponState.damageBuffUntil = until;
    else if (q.buff === 'aspd') weaponState.aspdBuffUntil = until;
    else if (q.buff === 'crack') weaponState.extraCrackUntil = until;
    this.onSkillQ?.(q, this.x, this.y);
  }

  private tryCastE(time: number, w: number, world: Phaser.Math.Vector2) {
    const e = getE(w as 0);
    // 金身技：无技力时也检查（剑/斧需要扣技力）
    if (this.energy < e.techCost || time < this.lastE + e.cd) return;
    this.lastE = time;
    this.energy -= e.techCost;
    if (w === 1) {
      // 金身无敌
      weaponState.holyStanceUntil = time + 5000;
    }
    this.onSkillE?.(e, this.x, this.y, this.facing, world.x, world.y, this.dmgMultiplier());
  }

  takeDamage(dmg: number) {
    if (this.isInvulnerable || this.isDead) return false;
    const final = Math.max(0, Math.floor(dmg * (100 - weaponState.stats.bonusDefensePercent) / 100));
    this.hp = Math.max(0, this.hp - final);
    this.invulnUntil = this.scene.time.now + CFG.player.hitInvuln;
    this.body.setVelocity(-Math.cos(this.facing) * 120, -Math.sin(this.facing) * 120);
    if (this.isDead) this.onDeath?.();
    return true;
  }

  heal(amount: number) {
    const max = CFG.player.hpMax + weaponState.stats.bonusHealth;
    this.maxHp = max;
    this.hp = Math.min(max, this.hp + amount);
  }

  /** 装备变更后刷新属性上限 */
  refreshStats() {
    this.maxHp = CFG.player.hpMax + weaponState.stats.bonusHealth;
    this.hp = Math.min(this.hp, this.maxHp);
    this.syncWeaponTexture();
  }

  destroy() {
    this.sprite.destroy();
    this.weapon.destroy();
  }
}
