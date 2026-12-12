import Phaser from 'phaser';
import { CFG } from '../config';
import { hex } from '../palette';
import { buildTextures, pixelText } from '../textures';
import { Player } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { weaponState } from '../weapon/state';
import { getHeavy, type MoveDef } from '../weapon/skills';
import { rollPart, rollGem } from '../weapon/catalog';
import { PartSlot, WeaponType as WT } from '../weapon/types';

const P = CFG.palette;

interface Projectile {
  sprite: Phaser.GameObjects.Image;
  vx: number; vy: number; dmg: number; kind: string; life: number;
}
interface Drop {
  sprite: Phaser.GameObjects.Image;
  kind: 'coin' | 'potion' | 'part' | 'gem';
  bob: number;
  partData?: import('../weapon/types').PartInstance;
  gemData?: import('../weapon/types').GemType;
}

export class GameScene extends Phaser.Scene {
  player!: Player;
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  drops: Drop[] = [];

  layer = 1;
  kills = 0;
  private enemiesToSpawn = 0;
  private spawnTimer = 0;
  private portal?: Phaser.GameObjects.Image;
  private portalActive = false;

  private hud!: Phaser.GameObjects.Container;
  private hpBar!: Phaser.GameObjects.Graphics;
  private energyBar!: Phaser.GameObjects.Graphics;
  private hudTexts: Record<string, Phaser.GameObjects.BitmapText> = {};
  private toast?: Phaser.GameObjects.BitmapText;
  private toastTimer?: Phaser.Time.TimerEvent;
  private chargeTip?: Phaser.GameObjects.Container;
  private chargeBar?: Phaser.GameObjects.Graphics;
  private chargeText?: Phaser.GameObjects.BitmapText;

  constructor() { super('game'); }

  preload() {
    if (!this.cache.bitmapFont.exists('vonwaon')) {
      this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    }
  }

  init(data: { layer?: number }) {
    this.layer = data?.layer ?? 1;
    this.enemies = []; this.projectiles = []; this.drops = [];
    this.enemiesToSpawn = 0; this.portalActive = false; this.kills = 0;
  }

  create() {
    buildTextures(this);
    weaponState.giveStarterKit();
    this.physics.world.setBounds(0, 0, CFG.room.w, CFG.room.h);
    this.cameras.main.setBackgroundColor(P.bg);

    this.buildRoom();
    this.setupPlayer();
    this.setupHUD();

    this.enemiesToSpawn = 5 + this.layer * 2;
    this.spawnTimer = 0;
    this.showToast(`第 ${this.layer} 层 · 敌人来袭`, P.accent);

    // 快捷键：B 商店，I 背包，ESC 暂停
    this.input.keyboard?.on('keydown-B', () => this.openOverlay('shop'));
    this.input.keyboard?.on('keydown-I', () => this.openOverlay('inventory'));
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.scene.isActive('overlay')) return;
      this.openPause();
    });
  }

  private openOverlay(mode: 'shop' | 'inventory') {
    if (this.scene.isActive('overlay')) return;
    this.scene.pause();
    this.scene.launch('overlay', { mode });
  }

  private openPause() {
    if (this.scene.isActive('pause')) return;
    this.scene.pause();
    this.scene.launch('pause');
  }

  // ---------- 房间 ----------
  private buildRoom() {
    const { w, h, wall } = CFG.room;
    const t = 32;
    for (let row = 0; row < h / t; row++) {
      for (let col = 0; col < w / t; col++) {
        const px = col * t + t / 2;
        const py = row * t + t / 2;
        const isWall = row < wall / t || row >= h / t - wall / t || col < wall / t || col >= w / t - wall / t;
        const key = isWall ? 'wall' : `floor${(col + row) % 2}`;
        this.add.image(px, py, key).setDepth(isWall ? 2 : 0);
      }
    }
    // 四角暖色光晕
    [[70, 70], [w - 70, 70], [70, h - 70], [w - 70, h - 70]].forEach(([x, y]) => {
      const glow = this.add.circle(x, y, 24, 0xffaa33, 0.05).setDepth(1);
      this.tweens.add({ targets: glow, alpha: { from: 0.1, to: 0.02 }, duration: 900, yoyo: true, repeat: -1 });
    });
  }

  private setupPlayer() {
    this.player = new Player(this, CFG.room.w / 2, CFG.room.h - 70);
    this.player.onAttack = (move, x, y, a, dmgMult) => this.executeMove(move, x, y, a, dmgMult);
    this.player.onSkillQ = (def) => {
      this.showToast(`${def.name}！`, def.color);
      this.ringEffect(this.player.x, this.player.y, def.color, 90);
    };
    this.player.onSkillE = (def, x, y, a, tx, ty, dmgMult) => {
      if (def.name === '金身') {
        this.showToast('金身 · 无敌 5 秒', def.color);
        this.ringEffect(this.player.x, this.player.y, def.color, 80);
      } else {
        // 圣剑：落在鼠标处；三向地裂：以玩家为中心
        const cx = def.name === '圣剑' ? tx : x;
        const cy = def.name === '圣剑' ? ty : y;
        this.executeMove(def, cx, cy, a, dmgMult);
      }
    };
    this.player.onChargeChange = (charging, ratio) => this.updateChargeTip(charging, ratio);
    this.player.onDodge = () => this.burst(this.player.x, this.player.y, P.accent, 6);
    this.player.onDeath = () => {
      this.showToast('YOU DIED', 0xff4444);
      this.time.delayedCall(1200, () => { weaponState.reset(); this.scene.restart({ layer: 1 }); });
    };
  }

  // ---------- HUD ----------
  private setupHUD() {
    this.hud = this.add.container(0, 0).setDepth(50).setScrollFactor(0);
    const panel = this.add.graphics();
    panel.fillStyle(0x000000, 0.5);
    panel.fillRoundedRect(8, 8, 214, 64, 4);
    panel.lineStyle(1, 0xffffff, 0.12);
    panel.strokeRoundedRect(8, 8, 214, 64, 4);
    this.hud.add(panel);

    this.hpBar = this.add.graphics();
    this.energyBar = this.add.graphics();
    this.hud.add([this.hpBar, this.energyBar]);

    const mk = (x: number, y: number, anchorX = 0) => {
      const t = pixelText(this, x, y, '', 16, hex(P.text)).setOrigin(anchorX, 0).setDepth(51);
      this.hud.add(t);
      return t;
    };
    this.hudTexts.layer = mk(232, 12);
    this.hudTexts.gold = mk(232, 34);
    this.hudTexts.wave = mk(CFG.view.w - 12, 12, 1);
    this.hudTexts.hint = mk(CFG.view.w / 2, CFG.view.h - 22, 0.5);
    this.hudTexts.hint.setText('左键普攻  长按蓄力  Q/E 技能  Shift 翻滚  I 背包  B 商店  ESC 暂停');
    this.hudTexts.hint.setTint(Phaser.Display.Color.HexStringToColor(hex(P.textDim)).color);
  }

  private drawHUD() {
    const s = weaponState.stats;
    const hp = this.player.hp / Math.max(1, this.player.maxHp);
    const en = this.player.energy / CFG.player.energyMax;
    this.hpBar.clear();
    this.hpBar.fillStyle(0x000000, 0.85); this.hpBar.fillRect(16, 16, 198, 14);
    this.hpBar.fillStyle(P.hp, 1); this.hpBar.fillRect(16, 16, 198 * hp, 14);
    this.hpBar.lineStyle(1, 0xffffff, 0.25); this.hpBar.strokeRect(16, 16, 198, 14);

    this.energyBar.clear();
    this.energyBar.fillStyle(0x000000, 0.85); this.energyBar.fillRect(16, 36, 198, 9);
    this.energyBar.fillStyle(P.energy, 1); this.energyBar.fillRect(16, 36, 198 * en, 9);

    const wname = ['骑士剑', '长枪', '巨斧'][weaponState.weaponType];
    this.hudTexts.layer.setText(`第 ${this.layer} 层 · ${wname}`).setTint(Phaser.Display.Color.HexStringToColor(hex(P.accent)).color);
    this.hudTexts.gold.setText(`◆${this.player.gold} 攻${5 + s.bonusAttack} 防${s.bonusDefensePercent}% 速${100 + s.bonusAttackSpeedPercent}%`).setTint(Phaser.Display.Color.HexStringToColor(hex(P.gold)).color);
    const alive = this.enemies.filter(e => !e.isDead).length;
    this.hudTexts.wave.setText(this.portalActive ? '✦ 已清场' : `敌人 ${alive + this.enemiesToSpawn}`)
      .setTint(Phaser.Display.Color.HexStringToColor(this.portalActive ? '#8fd468' : hex(P.text)).color);
  }

  private alchemyGold(): number {
    return 1 + weaponState.stats.alchemyGoldPerKill;
  }

  // ---------- 战斗：通用招式执行 ----------
  private executeMove(move: MoveDef, x: number, y: number, angle: number, dmgMult: number) {
    const attack = weaponState.stats.bonusAttack;
    const baseDamage = (5 + attack); // 基础5 + 面板攻击加成
    const damage = Math.max(1, Math.round(baseDamage * move.mult * dmgMult));
    let hit = false;

    const damageEnemy = (e: Enemy) => {
      if (e.isDead) return;
      e.takeDamage(damage);
      hit = true;
      const ls = weaponState.stats.bonusLifestealPercent;
      if (ls > 0) this.player.heal(Math.ceil(damage * ls / 100));
    };

    if (move.shape === 'sector') {
      const arc = move.arc ?? 1.15;
      for (const e of this.enemies) {
        if (e.isDead) continue;
        const dist = Phaser.Math.Distance.Between(x, y, e.x, e.y);
        if (dist > move.range + (e.isBoss ? 12 : 5)) continue;
        const ea = Phaser.Math.Angle.Between(x, y, e.x, e.y);
        if (Math.abs(Phaser.Math.Angle.Wrap(ea - angle)) < arc / 2) damageEnemy(e);
      }
      this.sectorEffect(x, y, angle, move.range, arc, move.color);
    } else if (move.shape === 'line') {
      const unit = new Phaser.Math.Vector2(Math.cos(angle), Math.sin(angle));
      for (const e of this.enemies) {
        if (e.isDead) continue;
        const delta = new Phaser.Math.Vector2(e.x - x, e.y - y);
        const along = delta.dot(unit);
        if (along < 0 || along > move.range + (e.isBoss ? 12 : 6)) continue;
        const perp = Math.abs(delta.x * unit.y - delta.y * unit.x);
        if (perp <= (move.width ?? 16) / 2 + (e.isBoss ? 10 : 5)) damageEnemy(e);
      }
      this.lineEffect(x, y, angle, move.range, move.width ?? 16, move.color);
      // 斧的重击：破地额外裂痕（Q buff）
      if (move.name === '裂地砸' && this.time.now < weaponState.extraCrackUntil) {
        this.lineEffect(x, y, angle, move.range + 30, 18, move.color);
      }
    } else if (move.shape === 'circle') {
      for (const e of this.enemies) {
        if (e.isDead) continue;
        if (Phaser.Math.Distance.Between(x, y, e.x, e.y) <= move.range + (e.isBoss ? 12 : 5)) damageEnemy(e);
      }
      this.ringEffect(x, y, move.color, move.range * 2);
    } else if (move.shape === 'multi') {
      const hits = move.hits ?? 3;
      for (let i = 0; i < hits; i++) {
        const a = angle + (i - (hits - 1) / 2) * (move.arc ?? 0.9);
        for (const e of this.enemies) {
          if (e.isDead) continue;
          const dist = Phaser.Math.Distance.Between(x, y, e.x, e.y);
          if (dist > move.range + (e.isBoss ? 12 : 5)) continue;
          const ea = Phaser.Math.Angle.Between(x, y, e.x, e.y);
          if (Math.abs(Phaser.Math.Angle.Wrap(ea - a)) < 0.45) damageEnemy(e);
        }
        this.time.delayedCall(i * 90, () => this.lineEffect(x, y, a, move.range, 14, move.color));
      }
    }
    if (hit) this.burst(x, y, move.color, 3);
  }

  private sectorEffect(x: number, y: number, angle: number, range: number, arc: number, color: number) {
    const g = this.add.graphics().setDepth(19);
    g.lineStyle(4, color, 0.95);
    g.beginPath(); g.arc(x, y, range, angle - arc / 2, angle + arc / 2, false); g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
  }

  private lineEffect(x: number, y: number, angle: number, range: number, width: number, color: number) {
    const g = this.add.graphics().setDepth(19);
    const ex = x + Math.cos(angle) * range, ey = y + Math.sin(angle) * range;
    const perpX = -Math.sin(angle) * width / 2, perpY = Math.cos(angle) * width / 2;
    g.fillStyle(color, 0.5);
    g.fillPoints([
      new Phaser.Math.Vector2(x + perpX, y + perpY), new Phaser.Math.Vector2(ex + perpX, ey + perpY),
      new Phaser.Math.Vector2(ex - perpX, ey - perpY), new Phaser.Math.Vector2(x - perpX, y - perpY),
    ], true);
    g.lineStyle(2, color, 0.95); g.strokeLineShape(new Phaser.Geom.Line(x, y, ex, ey));
    this.tweens.add({ targets: g, alpha: 0, duration: 200, onComplete: () => g.destroy() });
  }

  private ringEffect(x: number, y: number, color: number, diameter: number) {
    const g = this.add.graphics().setDepth(19);
    g.lineStyle(3, color, 0.9); g.strokeCircle(x, y, diameter / 2);
    this.tweens.add({ targets: g, alpha: 0, scale: 1.6, duration: 320, onComplete: () => g.destroy() });
  }

  private spawnProjectile(x: number, y: number, angle: number, speed: number, dmg: number, kind: string) {
    if (kind === 'melee_swing') {
      if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) < CFG.player.attackRange + 8) {
        const pa = Phaser.Math.Angle.Between(x, y, this.player.x, this.player.y);
        if (Math.abs(Phaser.Math.Angle.Wrap(pa - angle)) < 0.9) this.player.takeDamage(dmg);
      }
      const arc = this.add.graphics().setDepth(18);
      arc.lineStyle(4, 0xff6666, 0.9);
      arc.beginPath(); arc.arc(x, y, CFG.player.attackRange, angle - 0.9, angle + 0.9, false); arc.strokePath();
      this.tweens.add({ targets: arc, alpha: 0, duration: 200, onComplete: () => arc.destroy() });
      return;
    }
    const tex = kind === 'arrow' ? 'arrow' : kind === 'bomb' ? 'bomb' : 'px';
    const sprite = this.add.image(x, y, tex).setDepth(18);
    if (kind === 'orb') sprite.setScale(5).setTint(0xff5252);
    this.projectiles.push({ sprite, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, dmg, kind, life: 2600 });
  }

  private onEnemyDeath(e: Enemy) {
    this.kills++;
    this.burst(e.x, e.y, e.isBoss ? 0xff5252 : 0xffffff, e.isBoss ? 18 : 8);
    const rng = Math.random;
    if (e.isBoss || rng() < 0.35) this.spawnDrop(e.x, e.y, 'coin');
    if (rng() < 0.1) this.spawnDrop(e.x + 8, e.y, 'potion');
    // 部件掉落：约 25%；宝石掉落：约 40%（对应策划案 5.3）
    if (e.isBoss || rng() < 0.25) {
      const slot = ([PartSlot.Head, PartSlot.Mid, PartSlot.Rear, PartSlot.Tip] as const)[Math.floor(rng() * 4)];
      const weapon = ([WT.KnightSword, WT.Spear, WT.Axe] as const)[Math.floor(rng() * 3)];
      const part = rollPart(slot, weapon, this.layer, rng);
      this.spawnDrop(e.x - 10, e.y, 'part', part);
    }
    if (rng() < 0.4) this.spawnDrop(e.x + 10, e.y - 6, 'gem', undefined, rollGem(rng));
    e.destroy();
  }

  private spawnDrop(
    x: number, y: number, kind: Drop['kind'],
    partData?: Drop['partData'], gemData?: Drop['gemData'],
  ) {
    const tex = kind === 'part' ? 'sword' : kind === 'gem' ? 'coin' : kind;
    const sprite = this.add.image(x, y, tex).setDepth(8);
    if (kind === 'part') { sprite.setScale(0.7).setTint(0xd8d8e8).setRotation(Math.PI / 4); }
    if (kind === 'gem') { sprite.setScale(1.4).setTint(0x66ddff); }
    this.drops.push({ sprite, kind, bob: Math.random() * 6.28, partData, gemData });
  }

  private burst(x: number, y: number, color: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 30 + Math.random() * 70;
      const p = this.add.image(x, y, 'px').setTint(color).setScale(1 + Math.random() * 2).setDepth(22);
      this.tweens.add({
        targets: p, x: x + Math.cos(a) * s * 0.4, y: y + Math.sin(a) * s * 0.4,
        alpha: 0, scale: 0, duration: 280 + Math.random() * 220, onComplete: () => p.destroy(),
      });
    }
  }

  private showToast(msg: string, color: number) {
    this.toast?.destroy();
    this.toastTimer?.remove();
    this.toast = pixelText(this, CFG.view.w / 2, 84, msg, 16, '#' + color.toString(16).padStart(6, '0'))
      .setOrigin(0.5).setDepth(60);
    this.tweens.add({ targets: this.toast, y: 68, alpha: 0, delay: 700, duration: 700,
      onComplete: () => { this.toast?.destroy(); this.toast = undefined; } });
  }

  /** 蓄力 tooltip：跟随玩家头顶，显示招式名与蓄力进度 */
  private updateChargeTip(charging: boolean, ratio: number) {
    if (charging && !this.chargeTip) {
      this.chargeTip = this.add.container(0, 0).setDepth(62).setScrollFactor(0);
      const bg = this.add.graphics();
      bg.fillStyle(0x000000, 0.85);
      bg.fillRoundedRect(-52, -14, 104, 26, 3);
      bg.lineStyle(1, P.accent, 0.7);
      bg.strokeRoundedRect(-52, -14, 104, 26, 3);
      this.chargeBar = this.add.graphics();
      const heavy = getHeavy(weaponState.weaponType);
      this.chargeText = pixelText(this, 0, -11, `${heavy.name} 蓄力`, 16, hex(P.accent)).setOrigin(0.5, 0);
      this.chargeTip.add([bg, this.chargeBar, this.chargeText]);
    }
    if (!charging) {
      this.chargeTip?.destroy();
      this.chargeTip = this.chargeBar = this.chargeText = undefined;
      return;
    }
    this.chargeTip!.setPosition(this.player.x, this.player.y - 34);
    const pct = Math.round(ratio * 100);
    this.chargeText!.setText(`${getHeavy(weaponState.weaponType).name}  ${pct}%`);
    const g = this.chargeBar!;
    g.clear();
    g.fillStyle(0x333333, 1); g.fillRect(-46, 4, 92, 5);
    g.fillStyle(ratio >= 1 ? 0xffd24a : P.accent, 1); g.fillRect(-46, 4, 92 * ratio, 5);
  }

  // ---------- 主循环 ----------
  update(time: number, delta: number) {
    if (!this.player) return;
    this.player.update(time, delta);

    // 敌人生成
    if (this.enemiesToSpawn > 0 && time > this.spawnTimer) {
      this.spawnTimer = time + 360;
      const isBossWave = this.layer % 3 === 0 && this.enemiesToSpawn === 1;
      const x = isBossWave ? CFG.room.w / 2 : 60 + Math.random() * (CFG.room.w - 120);
      const y = isBossWave ? 72 : 60 + Math.random() * (CFG.room.h - 120);
      const kind = isBossWave ? 'boss' : (['melee', 'archer', 'bomber'] as const)[Math.floor(Math.random() * 3)];
      const e = new Enemy(this, x, y, kind);
      e.onShoot = (ex, ey, a, s, d, k) => this.spawnProjectile(ex, ey, a, s, d, k);
      e.onSlamHit = (ex, ey, r, d) => { if (Phaser.Math.Distance.Between(ex, ey, this.player.x, this.player.y) < r) this.player.takeDamage(d); };
      e.onDeath = (en) => this.onEnemyDeath(en);
      this.enemies.push(e);
      if (isBossWave) this.showToast('BOSS 出现！', 0xff5252);
      this.enemiesToSpawn--;
    }

    for (const e of this.enemies) e.update(time, delta, this.player.x, this.player.y);

    // 弹丸
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.sprite.x += p.vx * delta / 1000;
      p.sprite.y += p.vy * delta / 1000;
      p.life -= delta;
      if (p.kind === 'orb') p.sprite.rotation += delta * 0.01;
      if (Phaser.Math.Distance.Between(p.sprite.x, p.sprite.y, this.player.x, this.player.y) < 12) {
        this.player.takeDamage(p.dmg);
        this.burst(p.sprite.x, p.sprite.y, 0xff8888, 5);
        p.sprite.destroy(); this.projectiles.splice(i, 1); continue;
      }
      if (p.life <= 0 || p.sprite.x < 0 || p.sprite.x > CFG.room.w || p.sprite.y < 0 || p.sprite.y > CFG.room.h) {
        if (p.kind === 'bomb') {
          this.burst(p.sprite.x, p.sprite.y, 0xff8844, 10);
          if (Phaser.Math.Distance.Between(p.sprite.x, p.sprite.y, this.player.x, this.player.y) < 44) this.player.takeDamage(p.dmg);
        }
        p.sprite.destroy(); this.projectiles.splice(i, 1);
      }
    }

    // 掉落磁吸与拾取
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.bob += delta * 0.005;
      const dist = Phaser.Math.Distance.Between(d.sprite.x, d.sprite.y, this.player.x, this.player.y);
      if (dist < 44 && dist > 1) {
        d.sprite.x += (this.player.x - d.sprite.x) * 0.1;
        d.sprite.y += (this.player.y - d.sprite.y) * 0.1;
      }
      if (dist < 12) {
        let picked = true;
        if (d.kind === 'coin') this.player.gold += this.alchemyGold();
        else if (d.kind === 'potion') this.player.heal(6);
        else if (d.kind === 'part') {
          picked = d.partData ? weaponState.inv.addPart(d.partData) : false;
          if (picked) this.showToast(`获得部件 · ${['首','中','后','末'][d.partData!.slot]}`, 0xffcc66);
        } else if (d.kind === 'gem') {
          picked = d.gemData != null && weaponState.inv.addGem(d.gemData);
          if (picked) this.showToast('获得宝石', 0x66ddff);
        }
        if (picked) {
          const color = d.kind === 'coin' ? P.gold : d.kind === 'potion' ? P.hp : d.kind === 'gem' ? 0x66ddff : 0xffcc66;
          this.burst(d.sprite.x, d.sprite.y, color, 4);
          d.sprite.destroy(); this.drops.splice(i, 1);
        }
      }
    }

    // 清场 → 传送门 → 下一层
    const alive = this.enemies.filter(e => !e.isDead);
    if (!this.portalActive && this.enemiesToSpawn === 0 && alive.length === 0) {
      this.portalActive = true;
      this.portal = this.add.image(CFG.room.w / 2, CFG.room.h - CFG.room.wall - 26, 'portal').setDepth(6).setInteractive({ useHandCursor: true });
      this.tweens.add({ targets: this.portal, alpha: 0.55, yoyo: true, repeat: -1, duration: 600 });
      this.showToast('传送门已开启 — 进入下一层', P.accent);
    }
    if (this.portalActive && this.portal &&
        Phaser.Math.Distance.Between(this.portal.x, this.portal.y, this.player.x, this.player.y) < 22) {
      this.portalActive = false;
      this.scene.restart({ layer: this.layer + 1 });
    }

    this.drawHUD();
  }
}
