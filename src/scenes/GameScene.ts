import Phaser from 'phaser';
import { CFG } from '../config';
import { enemyCountForWave } from '../enemyStats';
import { gameState } from '../gameState';
import { writeSave, setRoomCleared } from '../save';
import { Player } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { weaponState } from '../weapon/state';
import { getHeavy, type MoveDef, MoveKind } from '../weapon/skills';
import { rollPart, rollGem } from '../weapon/catalog';
import { PartSlot, WeaponType as WT } from '../weapon/types';
import {
  slashEffect, thrustEffect, spinEffect, beamEffect, crackEffect,
  fallEffect, ringEffect, burst, meleeArc, handPoint,
} from '../fx/CombatFx';
import { createHudView, type HudView } from '../ui/HudView';
import { installFog, installDepthShading, addPlayerGlow, addPortalGlow, flash } from '../fx/RoomLights';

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

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class GameScene extends Phaser.Scene {
  player!: Player;
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  drops: Drop[] = [];

  layer = 1;
  private cleared = false;
  private enemiesToSpawn = 0;
  private spawnTimer = 0;
  private portal?: Phaser.GameObjects.Image;
  private portalActive = false;
  private portalArmed = false;
  private playerLight?: Phaser.GameObjects.PointLight;
  /** 本层 Boss 清场的三选一是否已发放，避免重复触发 */
  private relicRewardGiven = false;

  private hud!: HudView;

  constructor() { super('game'); }

  preload() {
    if (!this.cache.bitmapFont.exists('vonwaon')) {
      this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    }
  }

  init(data: { layer?: number; cleared?: boolean }) {
    this.layer = data?.layer ?? 1;
    this.cleared = data?.cleared ?? false;
    if (import.meta.env.DEV) console.log('[game] init', `layer=${this.layer}`, `cleared=${this.cleared}`, location.origin);
    setRoomCleared(this.cleared);
    this.enemies = []; this.projectiles = []; this.drops = [];
    this.enemiesToSpawn = 0; this.portalActive = false; this.portalArmed = false;
    this.relicRewardGiven = false;
  }

  create() {
    this.physics.world.setBounds(0, 0, CFG.room.w, CFG.room.h);
    this.cameras.main.setBackgroundColor(P.bg);

    installFog(this);
    this.buildRoom();
    this.setupPlayer();

    // HUD（独立渲染模块）
    this.hud = createHudView();
    this.hud.create(this);

    this.enemiesToSpawn = this.cleared ? 0 : enemyCountForWave(this.layer);
    this.spawnTimer = 0;
    if (this.cleared) this.openPortal();
    else this.hud.showToast(`第 ${this.layer} 层 · 敌人来袭`, P.accent);
    writeSave();

    this.input.keyboard?.on('keydown-B', () => this.openOverlay('shop'));
    this.input.keyboard?.on('keydown-I', () => this.openOverlay('inventory'));
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.scene.isActive('overlay')) return;
      this.openPause();
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.player?.destroy();
      this.hud?.destroy();
    });

    const params = new URLSearchParams(window.location.search);
    const ui = params.get('ui');
    if (ui === 'inventory' || ui === 'shop') {
      this.openOverlay(ui, params.get('tab') === 'relic' ? 'relic' : undefined);
    } else if (params.get('scene') === 'pause') this.openPause();
    else if (params.get('scene') === 'relic') this.openRelicReward();
  }

  private openOverlay(mode: 'shop' | 'inventory', tab?: 'weapon' | 'relic') {
    if (this.scene.isActive('overlay') || this.scene.isActive('relicReward')) return;
    this.scene.pause();
    this.scene.launch('overlay', { mode, tab });
  }

  private openPause() {
    if (this.scene.isActive('pause') || this.scene.isActive('relicReward')) return;
    this.scene.pause();
    this.scene.launch('pause');
  }

  // ---------- 遗物奖励 ----------
  private openRelicReward() {
    if (this.scene.isActive('relicReward') || this.scene.isActive('overlay') || this.scene.isActive('pause')) return;
    this.scene.pause();
    this.scene.launch('relicReward');
  }

  /** 奖励界面关闭后回写一条 HUD 提示 */
  showRewardToast(msg: string) {
    this.hud.showToast(msg, P.accent);
  }

  // ---------- 房间 ----------
  private buildRoom() {
    const { w, h, wall } = CFG.room;
    const cell = 32;
    const rows = Math.ceil(h / cell);
    const cols = Math.ceil(w / cell);
    const wallRows = Math.ceil(wall / cell);
    const theme = P.name;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const px = col * cell + cell / 2;
        const py = row * cell + cell / 2;
        const isWall = row < wallRows || row >= rows - wallRows || col < wallRows || col >= cols - wallRows;
        if (isWall) {
          this.placeWall(col, row, px, py, wallRows, rows, cols);
        } else {
          const key = this.pickFloor(col, row, theme);
          this.add.image(px, py, key).setScale(2).setDepth(0);
        }
      }
    }

    this.scatterDecor(theme, wallRows, rows, cols);
    installDepthShading(this);
  }

  private placeWall(col: number, row: number, px: number, py: number, wt: number, rows: number, cols: number) {
    const atTop = row < wt;
    const atLeft = col < wt;
    const atRight = col >= cols - wt;

    // 全实心墙砖打底：wall_top_* 与 wall_edge_top_* 只有下 4 行有像素，
    // 直接铺会露出透明缺口，必须垫在实心砖上再叠压条。
    let base = 'wall_mid';
    if (atLeft) base = 'wall_left';
    else if (atRight) base = 'wall_right';
    this.add.image(px, py, base).setScale(2).setDepth(2);

    if (atTop) {
      const cap = atLeft ? 'wall_edge_top_left' : atRight ? 'wall_edge_top_right' : 'wall_top_mid';
      this.add.image(px, py, cap).setScale(2).setDepth(3);
    }
  }

  private pickFloor(col: number, row: number, theme: string): string {
    const seed = this.layer * 131 + 17;
    const wornChance = theme === 'ash' ? 0.16 : theme === 'moss' ? 0.22 : 0.2;
    const cleanChance = 0.12;
    const n = hash2(col, row, seed);
    const isWorn = hash2(Math.floor(col / 2), Math.floor(row / 2), seed + 1) < wornChance;
    let variant: number;
    if (isWorn) {
      variant = [2, 4, 6, 7, 8][Math.floor(hash2(col, row, seed + 2) * 5)];
    } else if (n < cleanChance) {
      variant = [3, 5][Math.floor(hash2(col, row, seed + 3) * 2)];
    } else {
      variant = 1;
    }
    return `floor${variant}`;
  }

  private scatterDecor(theme: string, wt: number, rows: number, cols: number) {
    const wallChance = 0.1;
    const floorChance = 0.03;
    const themeProps = theme === 'moss' ? ['goo', 'hole'] : ['skull', 'hole'];
    const wallProps = theme === 'ember'
      ? ['banner_red']
      : theme === 'moss'
        ? ['banner_green']
        : ['banner_blue'];

    for (let row = wt; row < rows - wt; row++) {
      for (let col = wt; col < cols - wt; col++) {
        const n = hash2(col, row, this.layer * 977 + 313);
        if (n > floorChance) continue;
        const key = themeProps[Math.floor(hash2(col, row, this.layer * 977 + 701) * themeProps.length)];
        this.add.image(col * 32 + 16, row * 32 + 16, key).setScale(2).setDepth(1).setAlpha(0.8);
      }
    }

    for (let col = wt; col < cols - wt; col++) {
      const row = 0;
      if (hash2(col, row, this.layer * 541 + 89) > wallChance) continue;
      const key = wallProps[Math.floor(hash2(col, row, this.layer * 541 + 211) * wallProps.length)];
      this.add.image(col * 32 + 16, row * 32 + 16, key).setScale(2).setDepth(3);
    }
  }

  private setupPlayer() {
    this.player = new Player(this, CFG.room.w / 2, CFG.room.h - 90, this.layer);
    this.playerLight = addPlayerGlow(this, this.player.x, this.player.y);
    this.player.onAttack = (move, x, y, a, dmgMult, heavy, rangeMult) => this.executeMove(move, x, y, a, dmgMult, heavy, rangeMult);
    this.player.onSkillQ = (def) => {
      this.hud.showToast(`${def.name}！`, def.color);
      ringEffect(this, this.player.x, this.player.y, def.color, 90);
    };
    this.player.onSkillE = (def, x, y, a, tx, ty, dmgMult) => {
      if (def.kind === MoveKind.HolyStance) {
        this.hud.showToast('金身 · 无敌 5 秒', def.color);
        ringEffect(this, this.player.x, this.player.y, def.color, 80);
      } else {
        const cx = def.kind === MoveKind.HolySword ? tx : x;
        const cy = def.kind === MoveKind.HolySword ? ty : y;
        this.executeMove(def, cx, cy, a, dmgMult, true);
      }
    };
    this.player.onChargeChange = (charging, ratio) => {
      this.hud.setCharge(charging, ratio, this.player.x, this.player.y, getHeavy(weaponState.weaponType).name);
    };
    this.player.onDodge = () => burst(this, this.player.x, this.player.y, P.accent, 6);
    this.player.onLoadoutSwap = (index) => {
      const name = ['骑士剑', '长枪', '巨斧'][weaponState.weaponType];
      this.hud.showToast(`套装 ${index === 0 ? 'A' : 'B'} · ${name}`, P.accent);
    };
    this.player.onSwapBlocked = (msg) => this.hud.showToast(msg, 0xffcc66);
    this.player.onDeathSave = () => this.hud.showToast('替身 · 保留 1 血', 0xffcc66);
    this.player.onDeath = () => {
      this.hud.showToast('YOU DIED', 0xff4444);
      this.time.delayedCall(1200, () => { weaponState.reset(); gameState.reset(1); this.scene.restart({ layer: 1, cleared: false }); });
    };
  }

  private alchemyGold(): number {
    return 1 + weaponState.stats.alchemyGoldPerKill;
  }

  // ---------- 战斗：通用招式执行 ----------
  private executeMove(move: MoveDef, x: number, y: number, angle: number, dmgMult: number, heavy = false, rangeMult = 1) {
    const attack = weaponState.stats.bonusAttack;
    const baseDamage = 5 + attack;
    const damage = Math.max(1, Math.round(baseDamage * move.mult * dmgMult));
    let hit = false;

    const damageEnemy = (e: Enemy) => {
      if (e.isDead) return;
      e.takeDamage(damage);
      hit = true;
      this.player.gainTech(e.isDead ? 5 : (heavy ? 2 : 1));
      const ls = weaponState.stats.bonusLifestealPercent;
      if (ls > 0) this.player.gainLifesteal(Math.ceil(damage * ls / 100));
    };

    if (move.shape === 'sector') {
      const arc = move.arc ?? 1.15;
      const fxPoint = handPoint(x, y, angle);
      const fxRange = (move.range + (move.fx === 'slash' ? 16 : 0)) * rangeMult;
      for (const e of this.enemies) {
        if (e.isDead) continue;
        const dist = Phaser.Math.Distance.Between(fxPoint.x, fxPoint.y, e.x, e.y);
        if (dist > fxRange + (e.isBoss ? 12 : 5)) continue;
        const ea = Phaser.Math.Angle.Between(fxPoint.x, fxPoint.y, e.x, e.y);
        if (Math.abs(Phaser.Math.Angle.Wrap(ea - angle)) < arc / 2) damageEnemy(e);
      }
      if (move.fx === 'spin') spinEffect(this, fxPoint.x, fxPoint.y, fxRange, move.color, () => {
        const hp = handPoint(this.player.x, this.player.y, this.player.facing);
        return { x: hp.x, y: hp.y };
      });
      else if (move.fx === 'thrust') thrustEffect(this, fxPoint.x, fxPoint.y, angle, fxRange, move.color);
      else slashEffect(this, fxPoint.x, fxPoint.y, angle, fxRange, arc, move.color);
    } else if (move.shape === 'line') {
      const unit = new Phaser.Math.Vector2(Math.cos(angle), Math.sin(angle));
      const rawSegs = move.segments ?? [{ len: move.range, width: move.width ?? 16 }];
      const segs = rawSegs.map(s => ({ len: s.len * rangeMult, width: s.width }));
      for (const e of this.enemies) {
        if (e.isDead) continue;
        const delta = new Phaser.Math.Vector2(e.x - x, e.y - y);
        const along = delta.dot(unit);
        const perp = Math.abs(delta.x * unit.y - delta.y * unit.x);
        let struck = false;
        for (const seg of segs) {
          if (along >= 0 && along <= seg.len + (e.isBoss ? 12 : 6)
            && perp <= seg.width / 2 + (e.isBoss ? 10 : 5)) { struck = true; break; }
        }
        if (struck) damageEnemy(e);
      }
      if (move.fx === 'crack') {
        for (const seg of segs) crackEffect(this, x, y, angle, seg.len, move.color);
      } else beamEffect(this, x, y, angle, move.range * rangeMult, move.width ?? 16, move.color);
      if (move.kind === MoveKind.CrackGround && this.time.now < weaponState.extraCrackUntil) {
        crackEffect(this, x, y, angle, (move.range + 30) * rangeMult, move.color);
      }
    } else if (move.shape === 'circle') {
      const radius = move.range * rangeMult;
      for (const e of this.enemies) {
        if (e.isDead) continue;
        if (Phaser.Math.Distance.Between(x, y, e.x, e.y) <= radius + (e.isBoss ? 12 : 5)) damageEnemy(e);
      }
      if (move.fx === 'fall' && move.range > 0) fallEffect(this, x, y, move.color, radius);
      else ringEffect(this, x, y, move.color, radius * 2);
    } else if (move.shape === 'multi') {
      const hits = move.hits ?? 3;
      if (move.fx === 'thrust') {
        const hp = handPoint(x, y, angle);
        const ux = Math.cos(angle), uy = Math.sin(angle);
        const step = 26;
        const segLen = move.range * 1.8 * rangeMult;
        const spread = 0.4;
        for (let i = 0; i < hits; i++) {
          const a = angle + Phaser.Math.FloatBetween(-spread, spread);
          const ax = Math.cos(a), ay = Math.sin(a);
          const ox = hp.x + ux * (i * step), oy = hp.y + uy * (i * step);
          for (const e of this.enemies) {
            if (e.isDead) continue;
            const dx = e.x - ox, dy = e.y - oy;
            const along = dx * ax + dy * ay;
            const perp = Math.abs(dx * ay - dy * ax);
            if (along >= 0 && along <= segLen + (e.isBoss ? 12 : 6)
              && perp <= 11 + (e.isBoss ? 10 : 5)) damageEnemy(e);
          }
          this.time.delayedCall(i * 85, () => thrustEffect(this, ox, oy, a, segLen, move.color));
        }
      } else {
        for (let i = 0; i < hits; i++) {
          const a = angle + (i - (hits - 1) / 2) * (move.arc ?? 0.9);
          for (const e of this.enemies) {
            if (e.isDead) continue;
            const dist = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (dist > move.range * rangeMult + (e.isBoss ? 12 : 5)) continue;
            const ea = Phaser.Math.Angle.Between(x, y, e.x, e.y);
            if (Math.abs(Phaser.Math.Angle.Wrap(ea - a)) < 0.45) damageEnemy(e);
          }
          this.time.delayedCall(i * 90, () => crackEffect(this, x, y, a, move.range, move.color));
        }
      }
    }
    if (hit) burst(this, x, y, move.color, 3);
  }

  // ---------- 敌弹 / 炸弹 ----------
  private spawnProjectile(x: number, y: number, angle: number, speed: number, dmg: number, kind: string) {
    if (kind === 'melee_swing') {
      if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) < CFG.player.attackRange + 8) {
        const pa = Phaser.Math.Angle.Between(x, y, this.player.x, this.player.y);
        if (Math.abs(Phaser.Math.Angle.Wrap(pa - angle)) < 0.9) this.player.takeDamage(dmg);
      }
      meleeArc(this, x, y, angle, CFG.player.attackRange);
      return;
    }
    const sprite = this.add.image(x, y, 'arrow').setDepth(18);
    // arrow 贴图默认朝上 (-π/2)，补偿后指向 angle 方向
    sprite.setRotation(angle + Math.PI / 2);
    if (kind === 'orb') sprite.setScale(1.4).setTint(0xff80c8);
    this.projectiles.push({ sprite, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, dmg, kind, life: 3000 });
  }

  private spawnBombWarning(x: number, y: number, dmg: number) {
    const radius = 34;
    const g = this.add.graphics().setDepth(7);
    const ring = { r: 8 };
    const tween = this.tweens.add({
      targets: ring, r: radius, duration: 2000, ease: 'Linear',
      onUpdate: () => {
        g.clear();
        g.lineStyle(2, 0xff5040, 0.9); g.strokeCircle(x, y, ring.r);
        g.fillStyle(0xff3020, 0.16); g.fillCircle(x, y, ring.r);
      },
    });
    this.time.delayedCall(2000, () => {
      tween.stop(); g.destroy();
      burst(this, x, y, 0xff8844, 10);
      ringEffect(this, x, y, 0xffa040, radius * 2);
      if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) <= radius) {
        this.player.takeDamage(dmg);
      }
    });
  }

  private onEnemyDeath(e: Enemy) {
    gameState.addKills();
    flash(this, e.x, e.y, e.isBoss ? P.hp : P.glow, e.isBoss ? 110 : 54, e.isBoss ? 1.1 : 0.6);
    burst(this, e.x, e.y, e.isBoss ? 0xff5252 : 0xffffff, e.isBoss ? 18 : 8);
    const rng = Math.random;
    if (e.isBoss || rng() < 0.35) this.spawnDrop(e.x, e.y, 'coin');
    if (rng() < 0.1) this.spawnDrop(e.x + 8, e.y, 'potion');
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
    let tex = kind === 'part' ? 'sword' : kind === 'gem' ? 'coin_0' : kind;
    if (!this.textures.exists(tex)) tex = 'coin'; // fallback
    const sprite = this.add.image(x, y, tex).setDepth(8);
    if (kind === 'coin') {
      sprite.setScale(1.8);
      if (this.anims.exists('coin_anim')) {
        const coinSprite = this.physics.add.sprite(x, y, 'coin_0').setDepth(8);
        coinSprite.setScale(1.8);
        if (this.anims.exists('coin_anim')) coinSprite.play('coin_anim');
        sprite.destroy();
        // 替换 drops 里的 sprite
        this.drops.push({ sprite: coinSprite, kind, bob: Math.random() * 6.28, partData, gemData });
        return;
      }
    } else if (kind === 'part') {
      sprite.setScale(0.7).setTint(0xd8d8e8).setRotation(Math.PI / 4);
    } else if (kind === 'gem') {
      sprite.setScale(1.4).setTint(0x66ddff);
    }
    this.drops.push({ sprite, kind, bob: Math.random() * 6.28, partData, gemData });
  }

  private openPortal() {
    this.portalActive = true;
    this.portal = this.add.image(CFG.room.w / 2, CFG.room.h - CFG.room.wall - 26, 'portal').setDepth(6).setInteractive({ useHandCursor: true });
    this.tweens.add({ targets: this.portal, alpha: 0.55, yoyo: true, repeat: -1, duration: 600 });
    addPortalGlow(this, this.portal.x, this.portal.y);
    this.hud.showToast('传送门已开启 — 进入下一层', P.accent);
  }

  // ---------- 主循环 ----------
  update(time: number, delta: number) {
    if (!this.player) return;
    this.player.update(time, delta);
    if (this.playerLight) {
      this.playerLight.x = this.player.x;
      this.playerLight.y = this.player.y;
    }

    // 敌人生成
    if (this.enemiesToSpawn > 0 && time > this.spawnTimer) {
      this.spawnTimer = time + 360;
      const isBossWave = this.layer % 3 === 0 && this.enemiesToSpawn === 1;
      const x = isBossWave ? CFG.room.w / 2 : 60 + Math.random() * (CFG.room.w - 120);
      const y = isBossWave ? 72 : 60 + Math.random() * (CFG.room.h - 120);
      const kind = isBossWave ? 'boss' : (['melee', 'archer', 'bomber'] as const)[Math.floor(Math.random() * 3)];
      const e = new Enemy(this, x, y, kind, this.layer);
      e.onShoot = (ex, ey, a, s, d, k) => this.spawnProjectile(ex, ey, a, s, d, k);
      e.onBomb = (bx, by, d) => this.spawnBombWarning(bx, by, d);
      e.onSlamHit = (ex, ey, r, d) => { if (Phaser.Math.Distance.Between(ex, ey, this.player.x, this.player.y) < r) this.player.takeDamage(d); };
      e.onDeath = (en) => this.onEnemyDeath(en);
      this.enemies.push(e);
      if (isBossWave) this.hud.showToast('BOSS 出现！', 0xff5252);
      this.enemiesToSpawn--;
    }

    for (const e of this.enemies) e.update(time, delta, this.player.x, this.player.y);

    // 弹丸
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.sprite.x += p.vx * delta / 1000;
      p.sprite.y += p.vy * delta / 1000;
      p.life -= delta;
      if (Phaser.Math.Distance.Between(p.sprite.x, p.sprite.y, this.player.x, this.player.y) < 11) {
        this.player.takeDamage(p.dmg);
        burst(this, p.sprite.x, p.sprite.y, 0xff8888, 5);
        p.sprite.destroy(); this.projectiles.splice(i, 1); continue;
      }
      if (p.life <= 0 || p.sprite.x < 0 || p.sprite.x > CFG.room.w || p.sprite.y < 0 || p.sprite.y > CFG.room.h) {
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
          if (picked) this.hud.showToast(`获得部件 · ${['首','中','后','末'][d.partData!.slot]}`, 0xffcc66);
        } else if (d.kind === 'gem') {
          picked = d.gemData != null && weaponState.inv.addGem(d.gemData);
          if (picked) this.hud.showToast('获得宝石', 0x66ddff);
        }
        if (picked) {
          const color = d.kind === 'coin' ? P.gold : d.kind === 'potion' ? P.hp : d.kind === 'gem' ? 0x66ddff : 0xffcc66;
          burst(this, d.sprite.x, d.sprite.y, color, 4);
          d.sprite.destroy(); this.drops.splice(i, 1);
        }
      }
    }

    // 清场 → 传送门 → 下一层
    const alive = this.enemies.filter(e => !e.isDead);
    if (!this.portalActive && this.enemiesToSpawn === 0 && alive.length === 0) {
      this.cleared = true;
      setRoomCleared(true);
      this.openPortal();
      writeSave();
      // 每 3 层 Boss 清场必出遗物三选一
      if (this.layer % 3 === 0 && !this.relicRewardGiven) {
        this.relicRewardGiven = true;
        this.time.delayedCall(420, () => this.openRelicReward());
      }
    }
    if (this.portalActive && this.portal) {
      const dist = Phaser.Math.Distance.Between(this.portal.x, this.portal.y, this.player.x, this.player.y);
      if (dist > 34) this.portalArmed = true;
      if (this.portalArmed && dist < 22) {
        this.portalActive = false;
        this.scene.restart({ layer: this.layer + 1, cleared: false });
      }
    }

    this.hud.draw({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      shield: this.player.shield,
      energy: this.player.energy,
      maxEnergy: this.player.maxEnergy,
      gold: this.player.gold,
      layer: this.layer,
      weaponType: weaponState.weaponType,
      loadout: weaponState.loadoutIndex,
      stats: weaponState.stats,
      enemies: this.enemies,
      enemiesToSpawn: this.enemiesToSpawn,
      portalActive: this.portalActive,
      ...this.player.cooldownInfo(),
    });
  }
}
