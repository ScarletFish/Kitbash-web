import Phaser from 'phaser';
import { CFG } from '../config';
import { gameState } from '../gameState';
import { weaponState } from '../weapon/state';
import { getBasic, getHeavy, getQ, getE, MoveKind, type MoveDef, type BuffDef } from '../weapon/skills';
import { WeaponView } from '../weapon/weaponView';

// 玩家：加速度移动 + 鼠标朝向 + 三武器招式（普攻/蓄力重击/Q/E）+ 翻滚无敌帧
export class Player {
  scene: Phaser.Scene;
  sprite: Phaser.Physics.Arcade.Sprite;
  weapon: WeaponView;
  body: Phaser.Physics.Arcade.Body;

  get hp() { return gameState.hp; }
  set hp(v: number) { gameState.hp = v; }
  get maxHp() { return gameState.maxHp; }
  set maxHp(v: number) { gameState.maxHp = v; }
  get energy() { return gameState.energy; }
  set energy(v: number) { gameState.energy = v; }
  get maxEnergy() { return gameState.maxEnergy; }
  set maxEnergy(v: number) { gameState.maxEnergy = v; }
  get gold() { return gameState.gold; }
  set gold(v: number) { gameState.gold = v; }

  private layer: number;
  private dodgeCharges = 2;
  private dodgeRechargeAt = 0;
  private lastAttack = 0;
  private lastHeavy = 0;
  private lastQ = -99999;
  private lastE = -99999;
  private dodgeUntil = 0;
  private invulnUntil = 0;
  private attackHeld = false;    // 左键/空格按住状态
  private chargeSince = 0;       // 按下时刻（蓄力计时起点）
  private swingIndex = 0;        // 单击方向左右交替
  isCharging = false;
  chargeRatio = 0;
  facing = 0;

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private dodgeDir = new Phaser.Math.Vector2(0, 0);
  private unsubWeapon?: () => void;

  // 招式执行回调（由 GameScene 实现命中判定与特效）
  onAttack?: (move: MoveDef, x: number, y: number, angle: number, dmgMult: number, heavy: boolean) => void;
  onSkillQ?: (def: BuffDef, x: number, y: number) => void;
  onSkillE?: (def: MoveDef, x: number, y: number, angle: number, targetX: number, targetY: number, dmgMult: number) => void;
  onDodge?: () => void;
  onDeath?: () => void;
  onChargeChange?: (charging: boolean, ratio: number) => void;

  constructor(scene: Phaser.Scene, x: number, y: number, layer = 1) {
    this.scene = scene;
    this.layer = layer;
    gameState.setLayer(layer);
    this.sprite = scene.physics.add.sprite(x, y, 'hero_idle_0').setDepth(20);
    this.body = this.sprite.body as Phaser.Physics.Arcade.Body;
    this.body.setCollideWorldBounds(true);
    this.body.setSize(12, 24);
    this.body.setOffset(2, 4);
    // 起始播放 idle 动画（外部素材 knight_m 尺寸 16×28）
    if (scene.anims.exists('hero_idle')) this.sprite.play('hero_idle');

    this.weapon = new WeaponView(scene, x, y);
    this.syncWeaponTexture();

    const kb = scene.input.keyboard!;
    this.keys = {
      W: kb.addKey('W'), A: kb.addKey('A'), S: kb.addKey('S'), D: kb.addKey('D'),
      UP: kb.addKey('UP'), DOWN: kb.addKey('DOWN'), LEFT: kb.addKey('LEFT'), RIGHT: kb.addKey('RIGHT'),
      SHIFT: kb.addKey('SHIFT'), SPACE: kb.addKey('SPACE'),
      Q: kb.addKey('Q'), E: kb.addKey('E'),
    };
    this.unsubWeapon = weaponState.subscribe(() => this.refreshStats());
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
      // 身体朝向：面朝鼠标方向（素材默认朝右）
      this.sprite.setFlipX(Math.cos(this.facing) < 0);
      // 转向助力：boost 随夹角连续变化（Celeste 手感曲线）
      // dot=1（同向）→1×，dot=0（直角）→1.4×，dot=-1（掉头）→1.8×
      const vNow = this.body.velocity;
      const speedNow = Math.hypot(vNow.x, vNow.y);
      let turnBoost = 1;
      if (speedNow > 50 && dir.lengthSq() > 0) {
        const dot = (dir.x * vNow.x + dir.y * vNow.y) / speedNow;
        turnBoost = 1 + (1 - Math.max(-1, dot)) * 0.4;
      }
      const accel = dir.lengthSq() > 0 ? CFG.player.accel * turnBoost : CFG.player.decel;
      const target = dir.clone().scale(CFG.player.speed);
      const vx = this.moveTowards(this.body.velocity.x, target.x, accel * dt);
      const vy = this.moveTowards(this.body.velocity.y, target.y, accel * dt);
      this.body.setVelocity(vx, vy);

      // 动画切换：移动用 run，停止用 idle
      const speedSq = vx * vx + vy * vy;
      const moving = speedSq > 30;
      const runKey = 'hero_run', idleKey = 'hero_idle';
      const targetAnim = moving && this.scene.anims.exists(runKey) ? runKey : idleKey;
      if (this.sprite.anims.currentAnim?.key !== targetAnim) {
        if (this.scene.anims.exists(targetAnim)) this.sprite.play(targetAnim);
      }
    }

    // 翻滚：原项目两次充能，用尽后 1 秒回满；不消耗技力
    if (this.dodgeCharges === 0 && time >= this.dodgeRechargeAt) this.dodgeCharges = 2;
    if (Phaser.Input.Keyboard.JustDown(k.SHIFT) && this.dodgeCharges > 0 && dir.lengthSq() > 0) {
      this.dodgeCharges--;
      if (this.dodgeCharges === 0) this.dodgeRechargeAt = time + 1000;
      this.dodgeUntil = time + CFG.player.dodgeTime;
      this.invulnUntil = Math.max(this.invulnUntil, time + CFG.player.dodgeInvuln);
      this.dodgeDir.copy(dir);
      this.onDodge?.();
    }

    const w = weaponState.weaponType;

    // Q 技能：增益类
    if (Phaser.Input.Keyboard.JustDown(k.Q)) this.tryCastQ(time, w);

    // E 技能
    if (Phaser.Input.Keyboard.JustDown(k.E)) this.tryCastE(time, w, world);

    // 左键 / 空格：单击一次出一段普攻；按住 ≥300ms 转蓄力，松手释放重击
    // 蓄满时长按武器：剑/枪 2s、斧 1.5s；倍率剑 1.5→2.5、枪/斧 1.5→2.0
    const held = ptr.leftButtonDown() || k.SPACE.isDown;
    const chargeMs = w === 2 ? 1500 : 2000;
    if (held && !this.attackHeld) {
      this.attackHeld = true;
      this.chargeSince = time;
      this.tryBasic(time, w);
    } else if (held && this.attackHeld) {
      const heldTime = time - this.chargeSince;
      if (heldTime >= CFG.player.chargeMinMs) {
        this.chargeRatio = Math.min(1, heldTime / chargeMs);
        this.isCharging = true;
        this.onChargeChange?.(true, this.chargeRatio);
      }
    } else if (!held && this.attackHeld) {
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
    const reach = this.isDodging ? 6 : 8;
    this.weapon.setAim(this.facing);
    this.weapon.setPosition(this.x + Math.cos(this.facing) * reach, this.y + Math.sin(this.facing) * reach);
    this.weapon.update(time, delta);

    // 受击闪烁
    this.sprite.setAlpha(this.isInvulnerable ? (Math.floor(time / 60) % 2 ? 0.4 : 1) : 1);
  }

  /** 原项目命中回技力：普攻每目标 +1，重击 +2，击杀 +5 */
  gainTech(amount: number) {
    gameState.gainTech(amount);
  }

  private tryBasic(time: number, w: number) {
    const basic = getBasic(w as 0);
    if (time < this.lastAttack + this.effectiveCd(basic.cd)) return;
    this.lastAttack = time;
    this.playMoveVisual(basic, w, this.swingIndex++);
    this.onAttack?.(basic, this.x, this.y, this.facing, this.dmgMultiplier(), false);
  }

  private dmgMultiplier(): number {
    return this.scene.time.now < weaponState.damageBuffUntil ? 1.5 : 1;
  }

  private tryHeavy(time: number, w: number, chargeMult: number) {
    const heavy = getHeavy(w as 0);
    this.lastHeavy = time;
    this.playMoveVisual(heavy, w);
    this.onAttack?.(heavy, this.x, this.y, this.facing, this.dmgMultiplier() * chargeMult, true);
  }

  /** 招式动作：枪与剑气突刺用前后位移，其余用扇形挥砍 */
  private playMoveVisual(move: MoveDef, w: number, swingIndex = 0) {
    if (w === 1 && move.kind === MoveKind.Thrust) {
      // 原项目枪普攻用突刺动作，判定为 90° 扇形
      this.weapon.playThrust(this.facing, 10, 0.15);
    } else if (move.shape === 'line' && w !== 2) {
      this.weapon.playThrust(this.facing, Math.min(10, move.range * 0.18), 0.15);
    } else if (move.shape === 'multi' && move.fx === 'thrust') {
      // 枪蓄力：四段突刺沿武器方向散射并逐段延伸
      const hits = move.hits ?? 4;
      for (let i = 0; i < hits; i++) {
        const a = this.facing + Phaser.Math.FloatBetween(-0.4, 0.4);
        this.scene.time.delayedCall(i * 85, () => this.weapon.playThrust(a, 12 + i * 4, 0.09));
      }
    } else if (move.shape === 'multi') {
      this.weapon.playThrust(this.facing, 8, 0.15);
    } else {
      const arc = move.arc ?? 1.15;
      this.weapon.playSwing(swingIndex % 2 === 0 ? arc : -arc, 0.16);
    }
  }

  private tryCastQ(time: number, w: number) {
    const q = getQ(w as 0);
    if (time < this.lastQ + q.cd || !gameState.spendTech(q.techCost)) return;
    this.lastQ = time;
    const until = time + q.duration;
    if (q.buff === 'damage') weaponState.damageBuffUntil = until;
    else if (q.buff === 'aspd') weaponState.aspdBuffUntil = until;
    else if (q.buff === 'crack') weaponState.extraCrackUntil = until;
    this.onSkillQ?.(q, this.x, this.y);
  }

  private tryCastE(time: number, w: number, world: Phaser.Math.Vector2) {
    const e = getE(w as 0);
    // 原项目：剑在战意增伤期间 E 消耗降为 5
    const cost = w === 0 && time < weaponState.damageBuffUntil ? 5 : e.techCost;
    if (time < this.lastE + e.cd || !gameState.spendTech(cost)) return;
    this.lastE = time;
    if (w === 1) {
      // 金身无敌
      weaponState.holyStanceUntil = time + 5000;
    }
    this.onSkillE?.(e, this.x, this.y, this.facing, world.x, world.y, this.dmgMultiplier());
  }

  cooldownInfo() {
    const qCd = getQ(weaponState.weaponType).cd;
    const eCd = getE(weaponState.weaponType).cd;
    const now = this.scene.time.now;
    return {
      qRemaining: Math.max(0, qCd - (now - this.lastQ)),
      qTotal: qCd,
      eRemaining: Math.max(0, eCd - (now - this.lastE)),
      eTotal: eCd,
    };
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
    gameState.heal(amount);
  }

  /** 装备变更后刷新属性上限 */
  refreshStats() {
    gameState.syncMaxHp(weaponState.stats.bonusHealth);
    this.syncWeaponTexture();
  }

  destroy() {
    this.unsubWeapon?.();
    this.sprite.destroy();
    this.weapon.destroy();
  }
}
