import Phaser from 'phaser';
import { CFG } from '../config';
import { hex } from '../palette';
import { pixelText } from '../textures';
import { weaponState } from '../weapon/state';
import {
  PART_SLOTS, SLOT_NAMES, WEAPON_NAMES, GEM_NAMES,
  type PartInstance, type GemType, type PartSlot, GemType as G,
} from '../weapon/types';
import { getBasic, getHeavy, getQ, getE } from '../weapon/skills';

const P = CFG.palette;

type Pick =
  | { kind: 'partBag'; index: number }
  | { kind: 'gemBag'; index: number }
  | { kind: 'equipped'; slot: PartSlot }
  | { kind: 'socket'; slot: PartSlot; socket: number }
  | null;

// 覆盖层：武器系统界面（四部位装备 / 部件包 / 宝石包）+ 商店。
export class OverlayUI extends Phaser.Scene {
  private mode: 'inventory' | 'shop' = 'inventory';
  private root!: Phaser.GameObjects.Container;
  private goldText?: Phaser.GameObjects.BitmapText;
  private pick: Pick = null;
  private detailText?: Phaser.GameObjects.BitmapText;
  private layers: Phaser.GameObjects.GameObject[] = [];

  constructor() { super('overlay'); }

  preload() {
    if (!this.cache.bitmapFont.exists('vonwaon')) {
      this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    }
  }

  init(data: { mode?: 'inventory' | 'shop' }) {
    this.mode = data?.mode ?? 'inventory';
    this.pick = null;
    this.layers = [];
  }

  create() {
    const game = this.scene.get('game') as any;
    const shade = this.add.rectangle(0, 0, CFG.view.w, CFG.view.h, 0x000000, 0.75).setOrigin(0).setInteractive();
    shade.on('pointerdown', () => this.close());

    this.root = this.add.container(CFG.view.w / 2, CFG.view.h / 2);

    if (this.mode === 'inventory') this.buildWeaponUI(game);
    else this.buildShop(game);

    this.input.keyboard?.on('keydown-ESC', () => this.close());
    this.input.keyboard?.on('keydown-B', () => this.close());
    this.input.keyboard?.on('keydown-I', () => this.close());
  }

  /** 清空并重建动态层（装备/背包变化后刷新） */
  private rebuild(game: any) {
    this.layers.forEach(o => o.destroy());
    this.layers = [];
    this.buildWeaponUI(game, true);
  }

  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.layers.push(o);
    this.root.add(o);
    return o;
  }

  // ---------------- 武器系统界面 ----------------
  private buildWeaponUI(game: any, isRebuild = false) {
    const inv = weaponState.inv;
    const s = weaponState.stats;
    const W = 600, H = 340;

    if (!isRebuild) {
      const panel = this.add.graphics();
      panel.fillStyle(P.panel, 0.98);
      panel.fillRoundedRect(-W / 2, -H / 2, W, H, 8);
      panel.lineStyle(2, P.accent, 0.7);
      panel.strokeRoundedRect(-W / 2, -H / 2, W, H, 8);
      panel.fillStyle(P.accent, 0.9);
      panel.fillRoundedRect(-W / 2, -H / 2, W, 4, 2);
      this.root.add(panel);

      const title = pixelText(this, -W / 2 + 18, -H / 2 + 12, '杀戮拼装  /  武器与背包', 16, hex(P.accent));
      this.root.add(title);
      this.goldText = pixelText(this, W / 2 - 18, -H / 2 + 14, `◆${game.player?.gold ?? 0}`, 16, hex(P.gold)).setOrigin(1, 0);
      this.root.add(this.goldText);
    }

    // ---- 四部位装备栏（横排 2×2，左上区）----
    const slotW = 132, slotH = 54;
    const eqStartX = -W / 2 + 18, eqStartY = -H / 2 + 44;
    PART_SLOTS.forEach((slot, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = eqStartX + col * (slotW + 8), y = eqStartY + row * (slotH + 6);
      this.drawEquipSlot(slot, x, y, slotW, slotH, inv.equipped[slot]);
    });

    // ---- 面板属性 + 招式（右上区）----
    const statX = eqStartX + 2 * (slotW + 8) + 6;
    const statY = eqStartY;
    const wname = WEAPON_NAMES[weaponState.weaponType];
    const basic = getBasic(weaponState.weaponType);
    const heavy = getHeavy(weaponState.weaponType);
    const q = getQ(weaponState.weaponType);
    const e = getE(weaponState.weaponType);
    const statText = this.track(pixelText(this, statX, statY,
      `${wname} · 招式\n` +
      `普攻 ${basic.name} ×${basic.mult}\n` +
      `蓄力 ${heavy.name} ×${heavy.mult}\n` +
      `Q ${q.name} · ${q.desc}\n` +
      `E ${e.name} · ${e.desc}\n` +
      `──────────\n` +
      `生命+${s.bonusHealth} 攻击+${s.bonusAttack}\n` +
      `防御+${s.bonusDefensePercent}% 攻速+${s.bonusAttackSpeedPercent}%\n` +
      `吸血+${s.bonusLifestealPercent}% 炼金+${s.alchemyGoldPerKill}`,
      16, hex(P.textBody)
    ));
    statText.setLineSpacing(0);

    // ---- 部件包（20格，5列×4行，左下）----
    const bagLabelY = eqStartY + 2 * (slotH + 6) + 6;
    this.track(pixelText(this, -W / 2 + 18, bagLabelY, '部件包', 16, hex(P.textMuted)));
    this.drawPartBag(-W / 2 + 18, bagLabelY + 20, inv.parts);

    // ---- 宝石包（12格，4列×3行，中下）----
    const gemLabelX = -W / 2 + 18 + BAG_CELL * 5 + BAG_GAP * 4 + 16;
    this.track(pixelText(this, gemLabelX, bagLabelY, '宝石包', 16, hex(P.textMuted)));
    this.drawGemBag(gemLabelX, bagLabelY + 20, inv.gems);

    // ---- 详情 + 操作提示（右下）----
    const detailX = gemLabelX + BAG_CELL * 4 + BAG_GAP * 3 + 16;
    this.detailBox(detailX, bagLabelY, 250, 118);
    this.detailText = this.track(pixelText(this, detailX + 8, bagLabelY + 8, this.detailContent(), 16, hex(P.textBody)));
    this.detailText.setLineSpacing(3);

    const hint = this.track(pixelText(this, 0, H / 2 - 18,
      this.pick ? '已选中 · 点击目标部位/槽位放置，右键取消' : '点部件→点部位装备 · 点宝石→点槽位镶嵌 · 右键销毁 · ESC 关闭',
      16, hex(P.textDim)));
    hint.setOrigin(0.5);
    if (this.pick) hint.setTint(Phaser.Display.Color.HexStringToColor(hex(P.accent)).color);

    // 右键取消选中
    this.input.mouse?.disableContextMenu();
  }

  private drawEquipSlot(slot: PartSlot, x: number, y: number, w: number, h: number, part: PartInstance | null) {
    const selected = this.pick?.kind === 'equipped' && this.pick.slot === slot;
    const g = this.track(this.add.graphics());
    g.fillStyle(selected ? P.slotSelected : P.slotFilled, 1);
    g.fillRoundedRect(x, y, w, h, 5);
    g.lineStyle(selected ? 2 : 1, selected ? P.accent : P.border, 1);
    g.strokeRoundedRect(x, y, w, h, 5);

    if (!part) {
      this.track(pixelText(this, x + w / 2, y + h / 2, `${SLOT_NAMES[slot]} · 空`, 16, hex(P.textDim)).setOrigin(0.5));
      return;
    }

    const statName = ['生命', '攻击', '防御', '攻速'][slot];
    const statVal = slot === 2 || slot === 3 ? `${part.statValue}%` : `${part.statValue}`;
    const wname = WEAPON_NAMES[part.weapon];
    this.track(pixelText(this, x + 8, y + 4, `${SLOT_NAMES[slot]} · ${wname}`, 16, hex(P.text)));
    this.track(pixelText(this, x + 8, y + 28, `${statName} +${statVal}`, 16, hex(P.textMuted)));

    // 4 个宝石槽（右下角，避开文字）
    for (let i = 0; i < 4; i++) {
      const gx = x + w - 52 + i * 13, gy = y + h - 20;
      const unlocked = i < part.socketCount;
      const gem = part.gems[i];
      const sg = this.track(this.add.graphics());
      sg.fillStyle(gem != null ? GEM_COLORS[gem] : (unlocked ? P.slotFilled : P.slotEmpty), 1);
      sg.fillRoundedRect(gx, gy, 11, 11, 2);
      sg.lineStyle(1, unlocked ? P.borderLit : P.borderDim, 1);
      sg.strokeRoundedRect(gx, gy, 11, 11, 2);
      if (!unlocked) {
        const lock = this.track(this.add.graphics());
        lock.fillStyle(P.textDim, 1);
        lock.fillRect(gx + 3, gy + 2, 5, 1);
        lock.fillRect(gx + 3, gy + 3, 1, 3);
        lock.fillRect(gx + 7, gy + 3, 1, 3);
        lock.fillRect(gx + 2, gy + 6, 7, 5);
      }
      // 槽位点击区
      const zone = this.track(this.add.zone(gx + 5.5, gy + 5.5, 12, 12).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        this.onSocketClick(slot, i);
      });
    }

    // 装备部位点击区（点选卸下 / 作为目标）
    const zone = this.track(this.add.zone(x + 34, y + h - 10, 68, 18).setInteractive({ useHandCursor: true }));
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => { p.event.stopPropagation(); this.onEquipClick(slot); });
  }

  private drawPartBag(x: number, y: number, parts: (PartInstance | null)[]) {
    const cell = BAG_CELL, gap = BAG_GAP, cols = 5;
    parts.forEach((part, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const cx = x + col * (cell + gap), cy = y + row * (cell + gap);
      const selected = this.pick?.kind === 'partBag' && this.pick.index === i;
      const g = this.track(this.add.graphics());
      g.fillStyle(selected ? P.slotSelected : (part ? P.slotFilled : P.slotEmpty), 1);
      g.fillRoundedRect(cx, cy, cell, cell, 3);
      g.lineStyle(selected ? 2 : 1, selected ? P.accent : (part ? P.borderLit : P.borderDim), 1);
      g.strokeRoundedRect(cx, cy, cell, cell, 3);
      if (part) {
        const icon = this.track(this.add.image(cx + cell / 2, cy + 8, PART_TEX[part.weapon]).setScale(0.6));
        icon.setRotation(Math.PI / 4);
        this.track(pixelText(this, cx + cell / 2, cy + cell - 16, SLOT_NAMES[part.slot] + part.statValue, 16, hex(P.textBody)).setOrigin(0.5, 0));
      }
      const zone = this.track(this.add.zone(cx + cell / 2, cy + cell / 2, cell, cell).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown()) this.destroyPart(i);
        else this.pick = { kind: 'partBag', index: i };
        this.rebuildCurrent();
      });
    });
  }

  private drawGemBag(x: number, y: number, gems: (GemType | null)[]) {
    const cell = BAG_CELL, gap = BAG_GAP, cols = 4;
    gems.forEach((gem, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const cx = x + col * (cell + gap), cy = y + row * (cell + gap);
      const selected = this.pick?.kind === 'gemBag' && this.pick.index === i;
      const g = this.track(this.add.graphics());
      g.fillStyle(selected ? P.slotSelected : (gem != null ? P.slotFilled : P.slotEmpty), 1);
      g.fillRoundedRect(cx, cy, cell, cell, 3);
      g.lineStyle(selected ? 2 : 1, selected ? P.accent : (gem != null ? P.borderLit : P.borderDim), 1);
      g.strokeRoundedRect(cx, cy, cell, cell, 3);
      if (gem != null) {
        this.track(this.add.circle(cx + cell / 2, cy + cell / 2, 6, GEM_COLORS[gem]));
      }
      const zone = this.track(this.add.zone(cx + cell / 2, cy + cell / 2, cell, cell).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown()) this.destroyGem(i);
        else this.pick = { kind: 'gemBag', index: i };
        this.rebuildCurrent();
      });
    });
  }

  private detailBox(x: number, y: number, w: number, h: number) {
    const g = this.track(this.add.graphics());
    g.fillStyle(P.panelAlt, 1); g.fillRoundedRect(x, y, w, h, 5);
    g.lineStyle(1, P.border, 1); g.strokeRoundedRect(x, y, w, h, 5);
  }

  private detailContent(): string {
    if (!this.pick) return '点击物品查看详情\n\n部件装到对应部位\n宝石镶到解锁槽位';
    const inv = weaponState.inv;
    if (this.pick.kind === 'partBag') {
      const p = inv.parts[this.pick.index];
      if (!p) return '空格子';
      return `${SLOT_NAMES[p.slot]}部件 · ${WEAPON_NAMES[p.weapon]}\n` +
        `${['生命','攻击','防御','攻速'][p.slot]} +${p.statValue}${p.slot >= 2 ? '%' : ''}\n` +
        `宝石槽 ${p.socketCount}/4\n点击对应部位装备`;
    }
    if (this.pick.kind === 'gemBag') {
      const gem = inv.gems[this.pick.index];
      if (gem == null) return '空格子';
      return `${GEM_NAMES[gem]}\n${gem >= 6 ? '机制宝石' : '数值宝石'}\n点击装备槽位镶嵌`;
    }
    if (this.pick.kind === 'equipped') {
      const p = inv.equipped[this.pick.slot];
      return p ? `${SLOT_NAMES[p.slot]} · ${WEAPON_NAMES[p.weapon]}\n点击已装的部件可卸下` : '';
    }
    return '';
  }

  private onEquipClick(slot: PartSlot) {
    const inv = weaponState.inv;
    if (this.pick?.kind === 'partBag') {
      // 装上部件
      inv.equipPart(this.pick.index, slot);
      this.pick = null;
      weaponState.recalc();
      (this.scene.get('game') as any).player?.refreshStats();
    } else if (this.pick?.kind === 'gemBag') {
      // 点部位时若选中宝石，默认镶到第一个解锁空槽
      const part = inv.equipped[slot];
      const empty = part.gems.findIndex((g, i) => i < part.socketCount && g == null);
      if (empty >= 0) { inv.socketGem(this.pick.index, slot, empty); this.pick = null; weaponState.recalc(); }
    } else {
      // 未选中：选中该部位（查看 / 后续操作）
      this.pick = { kind: 'equipped', slot };
    }
    this.rebuildCurrent();
  }

  private onSocketClick(slot: PartSlot, socket: number) {
    const inv = weaponState.inv;
    if (this.pick?.kind === 'gemBag') {
      if (inv.socketGem(this.pick.index, slot, socket)) {
        this.pick = null;
        weaponState.recalc();
      }
    } else if (this.pick == null) {
      // 拆宝石
      inv.unsocketGem(slot, socket);
      weaponState.recalc();
    }
    this.rebuildCurrent();
  }

  private destroyPart(index: number) {
    weaponState.inv.destroyPart(index);
    this.pick = null;
    this.rebuildCurrent();
  }
  private destroyGem(index: number) {
    weaponState.inv.destroyGem(index);
    this.pick = null;
    this.rebuildCurrent();
  }

  /** 刷新当前界面（保留面板底） */
  private rebuildCurrent() {
    const game = this.scene.get('game') as any;
    this.rebuild(game);
  }

  // ---------------- 商店（保持轻量） ----------------
  private buildShop(game: any) {
    const W = 466, H = 268;
    const panel = this.add.graphics();
    panel.fillStyle(P.panel, 0.98); panel.fillRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.lineStyle(2, P.accent, 0.6); panel.strokeRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.fillStyle(P.accent, 0.9); panel.fillRoundedRect(-W / 2, -H / 2, W, 4, 2);
    this.root.add(panel);
    const title = pixelText(this, -W / 2 + 20, -H / 2 + 14, '商店  /  SHOP', 16, hex(P.accent));
    this.root.add(title);
    this.goldText = pixelText(this, W / 2 - 20, -H / 2 + 16, `◆${game.player?.gold ?? 0}`, 16, hex(P.gold)).setOrigin(1, 0);
    this.root.add(this.goldText);

    const goods = [
      { name: '生命药水', price: 6, color: '#e05252', effect: '恢复 8 点生命' },
      { name: '力量宝石', price: 12, color: '#ff8844', effect: '攻击宝石 ×1' },
      { name: '迅捷宝石', price: 15, color: hex(P.energy), effect: '攻速宝石 ×1' },
      { name: '部件箱', price: 10, color: hex(P.accent), effect: '随机部件 ×1' },
    ];
    goods.forEach((item, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = -190 + col * 205, y = -70 + row * 88;
      const g = this.add.graphics();
      g.fillStyle(P.panelAlt, 1); g.fillRoundedRect(x, y, 190, 74, 5);
      g.lineStyle(1, P.border, 1); g.strokeRoundedRect(x, y, 190, 74, 5);
      this.root.add(g);
      const dot = this.add.circle(x + 20, y + 24, 9, Phaser.Display.Color.HexStringToColor(item.color).color);
      this.root.add(dot);
      const name = pixelText(this, x + 38, y + 12, item.name, 16, hex(P.text));
      const effect = pixelText(this, x + 38, y + 32, item.effect, 16, hex(P.textDim));
      this.root.add([name, effect]);
      const price = pixelText(this, x + 178, y + 14, `◆${item.price}`, 16, hex(P.gold)).setOrigin(1, 0);
      this.root.add(price);
      const btn = this.add.graphics();
      btn.fillStyle(0x2a6a4a, 1); btn.fillRoundedRect(x + 118, y + 44, 64, 22, 4);
      this.root.add(btn);
      const buy = pixelText(this, x + 150, y + 55, '购买', 16, '#c8ffe0').setOrigin(0.5);
      this.root.add(buy);
      const zone = this.add.zone(x + 150, y + 55, 64, 22).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => {
        if ((game.player?.gold ?? 0) < item.price) { this.shopTip('金币不足'); return; }
        game.player.gold -= item.price;
        if (item.name === '生命药水') game.player.heal(8);
        else if (item.name === '力量宝石') weaponState.inv.addGem(G.Attack);
        else if (item.name === '迅捷宝石') weaponState.inv.addGem(G.AttackSpeed);
        else {
          const slot = PART_SLOTS[Math.floor(Math.random() * 4)];
          weaponState.inv.addPart({
            id: Date.now(), weapon: weaponState.weaponType, slot,
            statValue: 5, socketCount: 1, gems: [null, null, null, null], isInitial: false,
          });
        }
        weaponState.recalc();
        this.goldText?.setText(`◆ ${game.player.gold}`);
        this.shopTip('购买成功！');
      });
      this.root.add(zone);
    });
    const hint = pixelText(this, 0, H / 2 - 18, 'ESC / 点击空白处关闭', 16, hex(P.textDim)).setOrigin(0.5);
    this.root.add(hint);
  }

  private shopTip(msg: string) {
    const t = pixelText(this, 0, -H_SHOP / 2 + 42, msg, 16, hex(P.accent)).setOrigin(0.5).setDepth(100);
    this.root.add(t);
    this.time.delayedCall(1000, () => t.destroy());
  }

  private close() {
    // 刷新玩家属性（可能装备变化）
    (this.scene.get('game') as any).player?.refreshStats();
    this.scene.resume('game');
    this.scene.stop();
  }
}

const H_SHOP = 268;
const BAG_CELL = 30;
const BAG_GAP = 2;
const GEM_COLORS: Record<number, number> = {
  [G.Attack]: 0xff6b6b, [G.Defense]: 0x6b9fff, [G.Health]: 0x66dd88,
  [G.AttackSpeed]: 0x66ddff, [G.Lifesteal]: 0xff88cc, [G.Alchemy]: 0xffd54f,
  [G.Chaos]: 0xaa66ff, [G.Purity]: 0xf0f0ff,
};
const PART_TEX = ['sword', 'spear', 'axe'];
