import Phaser from 'phaser';
import { CFG } from '../config';
import { gameState } from '../gameState';
import { hex } from '../palette';
import { pixelText } from '../textures';
import { weaponState } from '../weapon/state';
import { PART_BAG_SIZE, GEM_BAG_SIZE } from '../weapon/inventoryModel';
import {
  PART_SLOTS, SLOT_NAMES, WEAPON_NAMES, GEM_NAMES,
  type PartInstance, type GemType, type PartSlot, type WeaponStats, GemType as G,
} from '../weapon/types';
import { getBasic, getHeavy, getQ, getE } from '../weapon/skills';
import { partTexKey } from '../weapon/partTextures';
import { rollGoods, refreshCost, partSellValue, gemSellValue, purchase, type ShopItem, type PurchaseInput } from '../weapon/shop';

const P = CFG.palette;

type Pick =
  | { kind: 'partBag'; index: number }
  | { kind: 'gemBag'; index: number }
  | { kind: 'equipped'; slot: PartSlot }
  | { kind: 'socket'; slot: PartSlot; socket: number }
  | null;

const H_SHOP = 268;
const BAG_CELL = 32;
const BAG_GAP = 2;
const BAG_COLS = 7;
const INV_W = 600, INV_H = 340;           // 背包面板尺寸
const PART_ROWS = 3, GEM_ROWS = 3;        // 部件每页 3 行、宝石每页 3 行
const PART_PAGE = BAG_COLS * PART_ROWS;   // 21 格
const GEM_PAGE = BAG_COLS * GEM_ROWS;     // 21 格
const PART_PAGES = Math.ceil(PART_BAG_SIZE / PART_PAGE);
const GEM_PAGES = Math.ceil(GEM_BAG_SIZE / GEM_PAGE);
const CONTENT_TOP = -INV_H / 2 + 42;
const PART_GRID_Y = CONTENT_TOP + 20;
const GEM_LABEL_Y = PART_GRID_Y + PART_ROWS * (BAG_CELL + BAG_GAP) + 14;
const GEM_GRID_Y = GEM_LABEL_Y + 20;
const STAT_NAMES = ['生命', '攻击', '防御', '攻速'] as const;
const GEM_EFFECTS = ['攻击 +3', '防御 +10%', '生命 +10', '攻速 +15%', '吸血 +10%', '炼金 +5', '混搭加成', '纯色加成'] as const;
const GEM_COLORS: Record<number, number> = {
  [G.Attack]: 0xff6b6b, [G.Defense]: 0x6b9fff, [G.Health]: 0x66dd88,
  [G.AttackSpeed]: 0x66ddff, [G.Lifesteal]: 0xff88cc, [G.Alchemy]: 0xffd54f,
  [G.Chaos]: 0xaa66ff, [G.Purity]: 0xf0f0ff,
};
export class OverlayUI extends Phaser.Scene {
  private mode: 'inventory' | 'shop' = 'inventory';
  private root!: Phaser.GameObjects.Container;
  private goldText?: Phaser.GameObjects.BitmapText;
  private pick: Pick = null;
  private partPage = 0;
  private gemPage = 0;
  private shopGoods: ShopItem[] = [];
  private refreshCount = 0;
  private goodsLayer?: Phaser.GameObjects.Container;
  private layers: Phaser.GameObjects.GameObject[] = [];
  private tooltip?: Phaser.GameObjects.Container;
  private floatingTip?: Phaser.GameObjects.BitmapText;
  private unsubs: (() => void)[] = [];
  private refreshQueued = false;

  constructor() { super('overlay'); }

  preload() {
    if (!this.cache.bitmapFont.exists('vonwaon')) {
      this.load.bitmapFont('vonwaon', 'fonts/vonwaon.png', 'fonts/vonwaon.fnt');
    }
  }

  init(data: { mode?: 'inventory' | 'shop' }) {
    this.unsubs.forEach(fn => fn());
    this.unsubs = [];
    this.mode = data?.mode ?? 'inventory';
    this.pick = null;
    this.partPage = 0;
    this.gemPage = 0;
    this.layers = [];
    this.tooltip = undefined;
    this.floatingTip = undefined;
    this.goodsLayer = undefined;
    if (this.mode === 'shop') {
      this.shopGoods = rollGoods(4);
      this.refreshCount = 0;
    }
  }

  create() {
    const shade = this.add.rectangle(0, 0, CFG.view.w, CFG.view.h, 0x000000, 0.75).setOrigin(0).setInteractive();
    shade.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.rightButtonDown()) this.rightClick(() => {});
    });

    this.root = this.add.container(CFG.view.w / 2, CFG.view.h / 2);

    if (this.mode === 'inventory') this.buildWeaponUI();
    else this.buildShop();

    this.unsubs.push(gameState.subscribe(() => this.queueRefresh()));
    this.unsubs.push(weaponState.subscribe(() => this.queueRefresh()));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubs.forEach(fn => fn());
      this.unsubs = [];
    });

    this.input.keyboard?.on('keydown-ESC', () => this.close());
    this.input.keyboard?.on('keydown-B', () => this.close());
    this.input.keyboard?.on('keydown-I', () => this.close());


    // 滚轮翻页：指针落在部件区或宝石区时，对该区翻页
    if (this.mode === 'inventory') {
      this.input.on('wheel', (pointer: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        if (this.scene.isPaused()) return;
        const lx = pointer.x - CFG.view.w / 2;
        const ly = pointer.y - CFG.view.h / 2;
        const dir = dy > 0 ? 1 : -1;
        const leftX = -INV_W / 2 + 16;
        const partTop = PART_GRID_Y;
        const gemTop = GEM_GRID_Y;
        const inCols = lx >= leftX && lx < leftX + BAG_COLS * (BAG_CELL + BAG_GAP);
        const changed = (page: number, pages: number) => Phaser.Math.Clamp(page + dir, 0, pages - 1);
        if (inCols && ly >= partTop && ly < partTop + PART_ROWS * (BAG_CELL + BAG_GAP)) {
          const next = changed(this.partPage, PART_PAGES);
          if (next !== this.partPage) { this.partPage = next; this.queueRefresh(); }
        } else if (inCols && ly >= gemTop && ly < gemTop + GEM_ROWS * (BAG_CELL + BAG_GAP)) {
          const next = changed(this.gemPage, GEM_PAGES);
          if (next !== this.gemPage) { this.gemPage = next; this.queueRefresh(); }
        }
      });
    }
  }

  private rightClick(action: () => void) {
    if (this.pick) {
      this.pick = null;
      this.queueRefresh();
      return;
    }
    action();
  }

  private queueRefresh() {
    if (this.refreshQueued) return;
    this.refreshQueued = true;
    this.time.delayedCall(0, () => {
      this.refreshQueued = false;
      this.rebuildCurrent();
    });
  }

  private rebuildCurrent() {
    this.hideTooltip();
    this.root.removeAll(true);
    this.layers = [];
    this.goodsLayer = undefined;
    this.goldText = undefined;
    if (this.mode === 'inventory') this.buildWeaponUI();
    else this.buildShop();
  }

  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.layers.push(o);
    this.root.add(o);
    return o;
  }

  private showTooltip(lines: string[], pointer: Phaser.Input.Pointer) {
    this.hideTooltip();
    const w = 196;
    const h = 14 + lines.length * 18;
    const x = Phaser.Math.Clamp(pointer.x + 14, 6, CFG.view.w - w - 6);
    const y = Phaser.Math.Clamp(pointer.y + 14, 6, CFG.view.h - h - 6);
    const items: Phaser.GameObjects.GameObject[] = [];
    const g = this.add.graphics();
    g.fillStyle(P.panelAlt, 0.98);
    g.fillRoundedRect(x, y, w, h, 4);
    g.lineStyle(1, P.accent, 0.85);
    g.strokeRoundedRect(x, y, w, h, 4);
    items.push(g);
    lines.forEach((line, i) => {
      items.push(pixelText(this, x + 8, y + 7 + i * 18, line, 16, i === 0 ? hex(P.accent) : hex(P.textBody)));
    });
    this.tooltip = this.add.container(0, 0, items).setDepth(1000);
  }

  private hideTooltip() {
    this.tooltip?.destroy();
    this.tooltip = undefined;
  }

  private partTooltip(part: PartInstance, equipped: boolean): string[] {
    const gems = part.gems.filter(g => g != null).map(g => GEM_NAMES[g as GemType]).join('·');
    const lines = [
      `${SLOT_NAMES[part.slot]} · ${WEAPON_NAMES[part.weapon]}`,
      `${STAT_NAMES[part.slot]} +${part.statValue}${part.slot >= 2 ? '%' : ''}`,
      `宝石槽 ${part.socketCount}/4`,
      gems ? `镶嵌 ${gems}` : (equipped ? '点击部位换部件' : '点击部位装备'),
    ];
    if (!equipped) lines.push(`右键卖出  ◆${partSellValue(part)}`);
    return lines;
  }

  private gemTooltip(gem: GemType): string[] {
    return [GEM_NAMES[gem], gem >= 6 ? '机制宝石' : '数值宝石', GEM_EFFECTS[gem], `右键卖出  ◆${gemSellValue(gem)}`];
  }

  private buildWeaponUI() {
    const inv = weaponState.inv;
    const s = weaponState.stats;
    const W = 600, H = 340;

    const panel = this.add.graphics();
    panel.fillStyle(P.panel, 0.98);
    panel.fillRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.lineStyle(2, P.accent, 0.7);
    panel.strokeRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.fillStyle(P.accent, 0.9);
    panel.fillRoundedRect(-W / 2, -H / 2, W, 4, 2);
    this.root.add(panel);

    this.root.add(pixelText(this, -W / 2 + 16, -H / 2 + 12, '杀戮拼装  /  武器与背包', 16, hex(P.accent)));
    this.goldText = pixelText(this, W / 2 - 16, -H / 2 + 14, `◆${gameState.gold}`, 16, hex(P.gold)).setOrigin(1, 0);
    this.root.add(this.goldText);

    const leftX = -W / 2 + 16;
    const rightX = leftX + 262;
    const contentTop = CONTENT_TOP;

    this.track(pixelText(this, leftX, contentTop, `部件包 ${this.partPage + 1}/${PART_PAGES}`, 16, hex(P.textMuted)));
    this.drawPartBag(leftX, PART_GRID_Y, inv.parts);
    this.track(pixelText(this, leftX, GEM_LABEL_Y, `宝石包 ${this.gemPage + 1}/${GEM_PAGES}`, 16, hex(P.textMuted)));
    this.drawGemBag(leftX, GEM_GRID_Y, inv.gems);

    this.track(pixelText(this, rightX, contentTop, '武器预览', 16, hex(P.textMuted)));
    this.drawWeaponPreview(rightX, contentTop + 20);
    this.drawStatsSidebar(rightX + 206, contentTop + 20, s);

    const hint = this.track(pixelText(this, 0, H / 2 - 18,
      this.pick ? '已选中 · 点击目标部位/槽位放置，右键取消' : '点部件→点部位装备 · 点宝石→点槽位镶嵌 · 右键卖出 · ESC 关闭',
      16, hex(P.textDim)));
    hint.setOrigin(0.5);
    if (this.pick) hint.setTint(Phaser.Display.Color.HexStringToColor(hex(P.accent)).color);
  }

  private drawWeaponPreview(x: number, y: number) {
    const inv = weaponState.inv;
    const rowH = 60, gap = 2, rowW = 194;
    const rowY = (i: number) => y + i * (rowH + gap);
    const isTarget = (slot: PartSlot) =>
      this.pick?.kind === 'partBag' && inv.parts[this.pick.index]?.slot === slot;

    PART_SLOTS.forEach((slot, i) => {
      const g = this.track(this.add.graphics());
      const active = (this.pick?.kind === 'equipped' && this.pick.slot === slot) || isTarget(slot);
      g.fillStyle(active ? P.slotSelected : P.slotFilled, active ? 0.92 : 0.86);
      g.fillRoundedRect(x, rowY(i), rowW, rowH, 4);
    });

    // 每个格子以剪影风显示该部位真实的部件贴图（可混搭不同武器类型）
    PART_SLOTS.forEach((slot, i) => {
      const part = inv.equipped[slot];
      const silhouette = this.track(this.add.image(x + 135, rowY(i) + rowH / 2, partTexKey(part.weapon, slot, 34)));
      silhouette.setTint(P.accent).setAlpha(0.28).setScale(1.45);
    });

    PART_SLOTS.forEach((slot, i) => {
      const ry = rowY(i);
      const part = inv.equipped[slot];
      const target = isTarget(slot);
      const border = this.track(this.add.graphics());
      border.lineStyle(target ? 2 : 1, target ? P.accent : P.border, 1);
      border.strokeRoundedRect(x, ry, rowW, rowH, 4);

      this.track(pixelText(this, x + 6, ry + 6, SLOT_NAMES[slot], 16, hex(P.accent)));
      this.track(pixelText(this, x + 32, ry + 6, WEAPON_NAMES[part.weapon], 16, hex(P.text)));
      this.track(pixelText(this, x + 32, ry + 28, `${STAT_NAMES[slot]}+${part.statValue}${slot >= 2 ? '%' : ''}`, 16, hex(P.textMuted)));

      for (let k = 0; k < 4; k++) {
        const gx = x + rowW - 25, gy = ry + 3 + k * 14;
        const unlocked = k < part.socketCount;
        const gem = part.gems[k];
        const gemTarget = this.pick?.kind === 'gemBag' && unlocked && gem == null;
        const sg = this.track(this.add.graphics());
        sg.fillStyle(gemTarget ? P.slotSelected : (gem != null ? GEM_COLORS[gem] : P.slotEmpty), 1);
        sg.fillRoundedRect(gx, gy, 14, 14, 2);
        sg.lineStyle(gemTarget ? 2 : 1, gemTarget ? P.accent : (unlocked ? P.borderLit : P.borderDim), 1);
        sg.strokeRoundedRect(gx, gy, 14, 14, 2);
        if (!unlocked) this.drawLock(gx, gy);
        const zone = this.track(this.add.zone(gx + 7, gy + 7, 15, 15).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown()) this.rightClick(() => {});
        else this.onSocketClick(slot, k);
      });
        zone.on('pointerover', (p: Phaser.Input.Pointer) => {
          this.showTooltip(gem != null ? this.gemTooltip(gem) : [unlocked ? '空宝石槽' : '未解锁槽位', '宝石槽位', `点击${gem != null ? '拆下宝石' : '镶嵌宝石'}`], p);
        });
        zone.on('pointerout', () => this.hideTooltip());
      }

      const zone = this.track(this.add.zone(x + 98, ry + rowH / 2, 136, rowH).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown()) this.rightClick(() => {});
        else this.onEquipClick(slot);
      });
      zone.on('pointerover', (p: Phaser.Input.Pointer) => this.showTooltip(this.partTooltip(part, true), p));
      zone.on('pointerout', () => this.hideTooltip());
    });
  }

  private drawLock(gx: number, gy: number) {
    const lock = this.track(this.add.graphics());
    lock.fillStyle(P.textDim, 1);
    lock.fillRect(gx + 3, gy + 2, 8, 1);
    lock.fillRect(gx + 3, gy + 3, 1, 4);
    lock.fillRect(gx + 10, gy + 3, 1, 4);
    lock.fillRect(gx + 2, gy + 7, 10, 6);
  }

  private drawStatsSidebar(x: number, y: number, s: WeaponStats) {
    const w = 104, h = 246;
    const box = this.track(this.add.graphics());
    box.fillStyle(P.panelAlt, 1);
    box.fillRoundedRect(x, y, w, h, 5);
    box.lineStyle(1, P.border, 1);
    box.strokeRoundedRect(x, y, w, h, 5);

    this.track(pixelText(this, x + 7, y + 7, '属性', 16, hex(P.accent)));

    const rows = [
      {
        label: '生命', value: `${gameState.maxHp}`, hot: s.bonusHealth > 0,
        tip: ['生命上限', `当前 ${gameState.hp}/${gameState.maxHp}`, `基础 20，加成 +${s.bonusHealth}`, '归零即死亡'],
      },
      {
        label: '技力', value: `${gameState.maxEnergy}`, hot: false,
        tip: ['技力上限', `当前 ${Math.floor(gameState.energy)}/${gameState.maxEnergy}`, '技能消耗，随层数提升'],
      },
      {
        label: '攻击', value: `${5 + s.bonusAttack}`, hot: s.bonusAttack > 0,
        tip: ['攻击', `基础 5，加成 +${s.bonusAttack}`, '来自中部件或攻击宝石', '混搭纯色也加成'],
      },
      {
        label: '防御', value: `${s.bonusDefensePercent}%`, hot: s.bonusDefensePercent > 0,
        tip: ['防御', `受伤减免 ${s.bonusDefensePercent}%`, '来自后部件或防御宝石', '按比例减免'],
      },
      {
        label: '攻速', value: `${100 + s.bonusAttackSpeedPercent}%`, hot: s.bonusAttackSpeedPercent > 0,
        tip: ['攻速', `加成 +${s.bonusAttackSpeedPercent}%`, '来自末部件或攻速宝石', '越高攻击间隔越短'],
      },
      {
        label: '吸血', value: `${s.bonusLifestealPercent}%`, hot: s.bonusLifestealPercent > 0,
        tip: ['吸血', `伤害 ${s.bonusLifestealPercent}% 回血`, '来自吸血宝石', '多目标命中均可回'],
      },
      {
        label: '炼金', value: `×${1 + s.alchemyGoldPerKill}`, hot: s.alchemyGoldPerKill > 0,
        tip: ['炼金', `击杀金币 ×${1 + s.alchemyGoldPerKill}`, '来自炼金宝石', '金币掉落倍率'],
      },
    ];

    rows.forEach((row, i) => {
      const ly = y + 24 + i * 18;
      this.track(pixelText(this, x + 7, ly, row.label, 16, hex(P.textMuted)));
      this.track(pixelText(this, x + w - 7, ly, row.value, 16, hex(row.hot ? P.gold : P.textBody)).setOrigin(1, 0));
      const zone = this.track(this.add.zone(x + w / 2, ly + 8, w - 4, 18).setInteractive({ useHandCursor: true }));
      zone.on('pointerover', (p: Phaser.Input.Pointer) => this.showTooltip(row.tip, p));
      zone.on('pointerout', () => this.hideTooltip());
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());
    });

    const dividerY = y + 150;
    box.lineStyle(1, P.accent, 0.32);
    box.lineBetween(x + 7, dividerY, x + w - 7, dividerY);

    const basic = getBasic(weaponState.weaponType);
    const heavy = getHeavy(weaponState.weaponType);
    const q = getQ(weaponState.weaponType);
    const e = getE(weaponState.weaponType);
    this.track(pixelText(this, x + 7, dividerY + 4, '招式', 16, hex(P.accent)));
    [basic.name, heavy.name, q.name, e.name].forEach((name, i) => {
      this.track(pixelText(this, x + 7, dividerY + 20 + i * 18, name, 16, hex(P.textMuted)));
    });
  }

  private drawPartBag(x: number, y: number, parts: (PartInstance | null)[]) {
    const base = this.partPage * PART_PAGE;
    for (let i = 0; i < PART_PAGE; i++) {
      const global = base + i;
      const part = parts[global];
      const col = i % BAG_COLS, row = Math.floor(i / BAG_COLS);
      const cx = x + col * (BAG_CELL + BAG_GAP), cy = y + row * (BAG_CELL + BAG_GAP);
      const selected = this.pick?.kind === 'partBag' && this.pick.index === global;
      const g = this.track(this.add.graphics());
      g.fillStyle(selected ? P.slotSelected : (part ? P.slotFilled : P.slotEmpty), 1);
      g.fillRoundedRect(cx, cy, BAG_CELL, BAG_CELL, 3);
      g.lineStyle(selected ? 2 : 1, selected ? P.accent : (part ? P.borderLit : P.borderDim), 1);
      g.strokeRoundedRect(cx, cy, BAG_CELL, BAG_CELL, 3);
      if (part) {
        const key = partTexKey(part.weapon, part.slot, 34);
        const icon = this.track(this.add.image(cx + BAG_CELL / 2, cy + BAG_CELL / 2, key));
        const scale = (BAG_CELL - 6) / Math.max(icon.width, icon.height);
        icon.setScale(scale);
      }
      const zone = this.track(this.add.zone(cx + BAG_CELL / 2, cy + BAG_CELL / 2, BAG_CELL, BAG_CELL).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown()) this.rightClick(() => this.sellPart(global));
        else { this.pick = { kind: 'partBag', index: global }; this.queueRefresh(); }
      });
      zone.on('pointerover', (p: Phaser.Input.Pointer) => {
        if (part) this.showTooltip(this.partTooltip(part, false), p);
      });
      zone.on('pointerout', () => this.hideTooltip());
    }
  }

  private drawGemBag(x: number, y: number, gems: (GemType | null)[]) {
    const base = this.gemPage * GEM_PAGE;
    for (let i = 0; i < GEM_PAGE; i++) {
      const global = base + i;
      const gem = gems[global];
      const col = i % BAG_COLS, row = Math.floor(i / BAG_COLS);
      const cx = x + col * (BAG_CELL + BAG_GAP), cy = y + row * (BAG_CELL + BAG_GAP);
      const selected = this.pick?.kind === 'gemBag' && this.pick.index === global;
      const g = this.track(this.add.graphics());
      g.fillStyle(selected ? P.slotSelected : (gem != null ? P.slotFilled : P.slotEmpty), 1);
      g.fillRoundedRect(cx, cy, BAG_CELL, BAG_CELL, 3);
      g.lineStyle(selected ? 2 : 1, selected ? P.accent : (gem != null ? P.borderLit : P.borderDim), 1);
      g.strokeRoundedRect(cx, cy, BAG_CELL, BAG_CELL, 3);
      if (gem != null) {
        const dot = this.track(this.add.circle(cx + BAG_CELL / 2, cy + BAG_CELL / 2, 7, GEM_COLORS[gem]));
        dot.setStrokeStyle(1, P.borderLit, 1);
      }
      const zone = this.track(this.add.zone(cx + BAG_CELL / 2, cy + BAG_CELL / 2, BAG_CELL, BAG_CELL).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown()) this.rightClick(() => this.sellGem(global));
        else { this.pick = { kind: 'gemBag', index: global }; this.queueRefresh(); }
      });
      zone.on('pointerover', (p: Phaser.Input.Pointer) => {
        if (gem != null) this.showTooltip(this.gemTooltip(gem), p);
      });
      zone.on('pointerout', () => this.hideTooltip());
    }
  }

  private onEquipClick(slot: PartSlot) {
    const inv = weaponState.inv;
    if (this.pick?.kind === 'partBag') {
      inv.equipPart(this.pick.index, slot);
      this.pick = null;
      weaponState.recalc();
    } else if (this.pick?.kind === 'gemBag') {
      const part = inv.equipped[slot];
      const empty = part.gems.findIndex((g, i) => i < part.socketCount && g == null);
      if (empty >= 0) { inv.socketGem(this.pick.index, slot, empty); this.pick = null; weaponState.recalc(); }
    } else {
      this.pick = { kind: 'equipped', slot };
    }
    this.queueRefresh();
  }

  private onSocketClick(slot: PartSlot, socket: number) {
    const inv = weaponState.inv;
    if (this.pick?.kind === 'gemBag') {
      if (inv.socketGem(this.pick.index, slot, socket)) {
        this.pick = null;
        weaponState.recalc();
      }
    } else if (this.pick == null) {
      inv.unsocketGem(slot, socket);
      weaponState.recalc();
    }
    this.queueRefresh();
  }

  private sellPart(index: number) {
    const part = weaponState.inv.parts[index];
    if (!part) return;
    const price = partSellValue(part);
    weaponState.inv.destroyPart(index);
    gameState.gold += price;
    this.pick = null;
    this.showFloatingTip(`卖出部件  ◆+${price}`, -INV_H / 2 + 34, hex(P.gold));
  }

  private sellGem(index: number) {
    const gem = weaponState.inv.gems[index];
    if (gem == null) return;
    const price = gemSellValue(gem);
    weaponState.inv.destroyGem(index);
    gameState.gold += price;
    this.pick = null;
    this.showFloatingTip(`卖出宝石  ◆+${price}`, -INV_H / 2 + 34, hex(P.gold));
  }

  private showFloatingTip(msg: string, y: number, color: string) {
    this.floatingTip?.destroy();
    const t = pixelText(this, CFG.view.w / 2, CFG.view.h / 2 + y, msg, 16, color)
      .setOrigin(0.5).setDepth(2000);
    this.floatingTip = t;
    this.time.delayedCall(900, () => {
      t.destroy();
      if (this.floatingTip === t) this.floatingTip = undefined;
    });
  }

  private buildShop() {
    const W = 466, H = 268;
    const panel = this.add.graphics();
    panel.fillStyle(P.panel, 0.98); panel.fillRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.lineStyle(2, P.accent, 0.6); panel.strokeRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.fillStyle(P.accent, 0.9); panel.fillRoundedRect(-W / 2, -H / 2, W, 4, 2);
    this.root.add(panel);
    this.root.add(pixelText(this, -W / 2 + 20, -H / 2 + 14, '商店  /  SHOP', 16, hex(P.accent)));
    this.goldText = pixelText(this, W / 2 - 128, -H / 2 + 19, `◆${gameState.gold}`, 16, hex(P.gold)).setOrigin(1, 0.5);
    this.root.add(this.goldText);

    // 刷新按钮：价格随刷新次数递增
    const rfCost = refreshCost(this.refreshCount);
    const rfBtn = this.add.graphics();
    rfBtn.fillStyle(0x6a4a2a, 1); rfBtn.fillRoundedRect(W / 2 - 116, -H / 2 + 8, 100, 22, 4);
    this.root.add(rfBtn);
    this.root.add(pixelText(this, W / 2 - 66, -H / 2 + 19, `刷新 ◆${rfCost}`, 16, '#ffe0a0').setOrigin(0.5));
    const rfZone = this.add.zone(W / 2 - 66, -H / 2 + 19, 100, 22).setInteractive({ useHandCursor: true });
    rfZone.on('pointerdown', () => {
      if (gameState.gold < rfCost) { this.shopTip('金币不足'); return; }
      gameState.gold -= rfCost;
      this.refreshCount += 1;
      this.shopGoods = rollGoods(4);
      this.queueRefresh();
      this.shopTip('已刷新商品');
    });
    this.root.add(rfZone);

    this.drawGoods();
    this.root.add(pixelText(this, 0, H / 2 - 18, 'ESC / B / I 关闭', 16, hex(P.textDim)).setOrigin(0.5));
  }

  private drawGoods() {
    this.goodsLayer?.destroy();
    this.goodsLayer = this.add.container(0, 0);
    this.root.add(this.goodsLayer);

    this.shopGoods.forEach((item, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = -190 + col * 205, y = -72 + row * 92;
      const g = this.add.graphics();
      g.fillStyle(P.panelAlt, 1); g.fillRoundedRect(x, y, 190, 84, 5);
      g.lineStyle(1, P.border, 1); g.strokeRoundedRect(x, y, 190, 84, 5);
      this.goodsLayer!.add(g);
      const dot = this.add.circle(x + 20, y + 20, 9, Phaser.Display.Color.HexStringToColor(item.color).color);
      this.goodsLayer!.add(dot);
      this.goodsLayer!.add(pixelText(this, x + 38, y + 8, item.name, 16, hex(P.text)));
      this.goodsLayer!.add(pixelText(this, x + 38, y + 28, item.effect, 16, hex(P.textDim)));
      this.goodsLayer!.add(pixelText(this, x + 178, y + 8, `◆${item.price}`, 16, hex(P.gold)).setOrigin(1, 0));
      const btn = this.add.graphics();
      btn.fillStyle(0x2a6a4a, 1); btn.fillRoundedRect(x + 104, y + 52, 72, 24, 4);
      this.goodsLayer!.add(btn);
      this.goodsLayer!.add(pixelText(this, x + 140, y + 64, '购买', 16, '#c8ffe0').setOrigin(0.5));
      const zone = this.add.zone(x + 140, y + 64, 72, 24).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => {
        const inv = weaponState.inv;
        const input: PurchaseInput = {
          item,
          gold: gameState.gold,
          weaponType: weaponState.weaponType,
          layer: gameState.layer,
          partBagFull: !inv.parts.includes(null),
          gemBagFull: !inv.gems.includes(null),
        };
        const result = purchase(input);
        if (!result.ok) {
          this.shopTip(result.reason === 'insufficient_gold' ? '金币不足' : '背包已满');
          return;
        }
        gameState.gold += result.goldDelta;
        const a = result.artifact!;
        if (a.kind === 'potion' && a.potionHeal) gameState.heal(a.potionHeal);
        if (a.kind === 'gem' && a.gem != null) inv.addGem(a.gem);
        if (a.kind === 'part' && a.part != null) inv.addPart(a.part);
        weaponState.recalc();
        this.queueRefresh();
        this.shopTip('购买成功！');
      });
      this.goodsLayer!.add(zone);
    });
  }

  private shopTip(msg: string) {
    this.showFloatingTip(msg, -H_SHOP / 2 + 42, hex(P.accent));
  }

  private close() {
    this.unsubs.forEach(fn => fn());
    this.unsubs = [];
    this.hideTooltip();
    this.floatingTip?.destroy();
    this.floatingTip = undefined;
    this.scene.resume('game');
    this.scene.stop();
  }
}
