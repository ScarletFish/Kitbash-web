import Phaser from 'phaser';
import { CFG } from '../config';
import { gameState } from '../gameState';
import { hex } from '../palette';
import { pixelText } from '../textures';
import { weaponState } from '../weapon/state';
import { relicState } from '../relic/state';
import { relicDef } from '../relic/catalog';
import {
  BOARD_COLS, BOARD_ROWS, RELIC_SIZE_NAMES, RELIC_TAG_NAMES,
  type RelicId,
} from '../relic/types';
import { sameTagNeighborCount, cellsOf } from '../relic/board';
import { RelicBoardPanel, RelicDragController, TAG_COLORS } from '../ui/RelicBoardView';
import { PART_BAG_SIZE, GEM_BAG_SIZE, LOADOUT_COUNT } from '../weapon/inventoryModel';
import { calculateStats, currentWeaponType } from '../weapon/runtime';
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
  private tab: 'weapon' | 'relic' = 'weapon';
  private root!: Phaser.GameObjects.Container;
  private goldText?: Phaser.GameObjects.BitmapText;
  private pick: Pick = null;
  /** 遗物页签：拖拽控制器（场景级，UI 重建后通过 setPanel 热重接） */
  private relicController?: RelicDragController;
  private dragHint?: Phaser.GameObjects.BitmapText;
  private partPage = 0;
  private gemPage = 0;
  private editLoadout = 0;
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

  init(data: { mode?: 'inventory' | 'shop'; tab?: 'weapon' | 'relic' }) {
    this.unsubs.forEach(fn => fn());
    this.unsubs = [];
    this.mode = data?.mode ?? 'inventory';
    this.tab = data?.tab === 'relic' ? 'relic' : 'weapon';
    this.pick = null;
    this.partPage = 0;
    this.gemPage = 0;
    this.editLoadout = weaponState.inv.activeLoadout;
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
      if (this.relicController?.active()) { this.relicController.onOutsidePress(p); return; }
      if (p.rightButtonDown()) this.rightClick(() => {});
    });

    this.root = this.add.container(CFG.view.w / 2, CFG.view.h / 2);

    this.relicController = new RelicDragController(this, {
      getPlaced: () => relicState.placed,
      commit: (id, x, y, w, h, from) => {
        if (from === 'board') relicState.move(id, x, y, w, h);
        else relicState.place(id, x, y, w, h);
      },
      onDragOut: (id) => relicState.remove(id),
      onRelicClick: (id) => relicState.remove(id),
      onInvalidDrop: () => this.showFloatingTip('放不下 · 换一格或 R 换朝向', -INV_H / 2 + 34, hex(P.hp)),
      onStateChange: () => this.updateRelicHint(),
    });

    if (this.mode === 'inventory') this.buildWeaponUI();
    else this.buildShop();

    this.unsubs.push(gameState.subscribe(() => this.queueRefresh()));
    this.unsubs.push(weaponState.subscribe(() => this.queueRefresh()));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubs.forEach(fn => fn());
      this.unsubs = [];
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.relicController?.active()) { this.relicController.cancel(); return; }
      this.close();
    });
    this.input.keyboard?.on('keydown-B', () => this.close());
    this.input.keyboard?.on('keydown-I', () => this.close());
    this.input.keyboard?.on('keydown-R', () => {
      if (this.mode === 'inventory' && this.tab === 'relic') this.relicController?.rotate();
    });


    // 滚轮：遗物页签持有 1×2 时换朝向；指针落在部件区或宝石区时对该区翻页
    if (this.mode === 'inventory') {
      this.input.on('wheel', (pointer: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        if (this.scene.isPaused()) return;
        if (this.tab === 'relic') {
          if (dy !== 0) this.relicController?.rotate();
          return;
        }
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
    if (this.relicController?.active()) {
      this.relicController.cancel();
      return;
    }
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
    this.dragHint = undefined;
    if (this.mode === 'inventory') this.buildWeaponUI();
    else {
      this.relicController?.setPanel(null);
      this.buildShop();
    }
  }

  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.layers.push(o);
    this.root.add(o);
    return o;
  }

  private showTooltip(lines: string[], pointer: Phaser.Input.Pointer) {
    this.hideTooltip();
    const texts = lines.map((line, i) =>
      pixelText(this, 0, 0, line, 16, i === 0 ? hex(P.accent) : hex(P.textBody)));
    // 盒宽随最长一行自适应，避免长行出框
    const w = Math.max(140, ...texts.map(t => t.width)) + 16;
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
    texts.forEach((t, i) => {
      t.setPosition(x + 8, y + 7 + i * 18);
      items.push(t);
    });
    this.tooltip = this.add.container(0, 0, items).setDepth(1000);
  }

  private hideTooltip() {
    this.tooltip?.destroy();
    this.tooltip = undefined;
  }

  private partTooltip(part: PartInstance, equipped: boolean, takeBack = false): string[] {
    const gems = part.gems.filter(g => g != null).map(g => GEM_NAMES[g as GemType]).join('·');
    const lines = [
      `${SLOT_NAMES[part.slot]} · ${WEAPON_NAMES[part.weapon]}`,
      `${STAT_NAMES[part.slot]} +${part.statValue}${part.slot >= 2 ? '%' : ''}`,
      `宝石槽 ${part.socketCount}/4`,
      gems ? `镶嵌 ${gems}` : (equipped ? (takeBack ? '点击取回背包' : '点击部位换部件') : '点击部位装备'),
    ];
    if (!equipped) lines.push(`右键卖出  ◆${partSellValue(part)}`);
    return lines;
  }

  private gemTooltip(gem: GemType): string[] {
    return [GEM_NAMES[gem], gem >= 6 ? '机制宝石' : '数值宝石', GEM_EFFECTS[gem], `右键卖出  ◆${gemSellValue(gem)}`];
  }

  private buildWeaponUI() {
    const W = INV_W, H = INV_H;
    const panel = this.add.graphics();
    panel.fillStyle(P.panel, 0.98);
    panel.fillRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.lineStyle(2, P.accent, 0.7);
    panel.strokeRoundedRect(-W / 2, -H / 2, W, H, 8);
    panel.fillStyle(P.accent, 0.9);
    panel.fillRoundedRect(-W / 2, -H / 2, W, 4, 2);
    this.root.add(panel);

    this.drawModeTabs(-W / 2 + 16, -H / 2 + 9);
    this.goldText = pixelText(this, W / 2 - 16, -H / 2 + 14, `◆${gameState.gold}`, 16, hex(P.gold)).setOrigin(1, 0);
    this.root.add(this.goldText);

    if (this.tab === 'weapon') this.buildWeaponTab(W, H);
    else this.buildRelicTab(W, H);
  }

  /** 顶级页签：武器 / 遗物 */
  private drawModeTabs(x: number, y: number) {
    const tabW = 72, tabH = 20, gap = 6;
    const tabs = [
      { key: 'weapon', label: '武器' },
      { key: 'relic', label: '遗物' },
    ] as const;
    tabs.forEach((t, i) => {
      const tx = x + i * (tabW + gap);
      const active = this.tab === t.key;
      const g = this.track(this.add.graphics());
      g.fillStyle(active ? P.slotSelected : P.panelAlt, 1);
      g.fillRoundedRect(tx, y, tabW, tabH, 4);
      g.lineStyle(active ? 2 : 1, active ? P.accent : P.border, 1);
      g.strokeRoundedRect(tx, y, tabW, tabH, 4);
      this.track(pixelText(this, tx + tabW / 2, y + 3, t.label, 16, hex(active ? P.accent : P.textMuted)).setOrigin(0.5, 0));
      const zone = this.track(this.add.zone(tx + tabW / 2, y + tabH / 2, tabW, tabH).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        this.relicController?.abandon();
        this.tab = t.key;
        this.pick = null;
        this.queueRefresh();
      });
    });
  }

  private buildWeaponTab(W: number, H: number) {
    this.relicController?.setPanel(null);
    this.dragHint = undefined;
    const inv = weaponState.inv;
    const targetSet = inv.loadoutAt(this.editLoadout);
    const s = calculateStats(targetSet);
    this.drawLoadoutTabs(-W / 2 + 172, -H / 2 + 9);

    const leftX = -W / 2 + 16;
    const rightX = leftX + 262;
    const contentTop = CONTENT_TOP;

    this.track(pixelText(this, leftX, contentTop, `部件包 ${this.partPage + 1}/${PART_PAGES}`, 16, hex(P.textMuted)));
    this.drawPartBag(leftX, PART_GRID_Y, inv.parts);
    this.track(pixelText(this, leftX, GEM_LABEL_Y, `宝石包 ${this.gemPage + 1}/${GEM_PAGES}`, 16, hex(P.textMuted)));
    this.drawGemBag(leftX, GEM_GRID_Y, inv.gems);

    const editingActive = this.editLoadout === inv.activeLoadout;
    this.track(pixelText(this, rightX, contentTop, `套装${this.editLoadout === 0 ? 'A' : 'B'} · ${editingActive ? '生效中' : '待命'}`, 16, hex(P.textMuted)));
    this.drawWeaponPreview(rightX, contentTop + 20);
    this.drawStatsSidebar(rightX + 206, contentTop + 20, s, currentWeaponType(targetSet));

    const hint = this.track(pixelText(this, 0, H / 2 - 18,
      this.pick ? '已选中 · 点击目标部位/槽位放置，右键取消'
        : (editingActive
          ? '点部件→点部位装备 · 点宝石→点槽位镶嵌 · 右键卖出 · ESC 关闭'
          : '未生效套装 · 点部件取回背包 · 点宝石→点槽位镶嵌'),
      16, hex(P.textDim)));
    hint.setOrigin(0.5);
    if (this.pick) hint.setTint(Phaser.Display.Color.HexStringToColor(hex(P.accent)).color);
  }

  // ---------- 遗物页签 ----------

  private buildRelicTab(W: number, H: number) {
    const leftX = -W / 2 + 20;
    const boardTop = CONTENT_TOP + 22;
    const pairs = this.adjacencyPairs();
    this.track(pixelText(this, leftX, CONTENT_TOP,
      `遗物拼板 · 占用 ${relicState.usedCells}/${BOARD_COLS * BOARD_ROWS}`
      + (pairs > 0 ? ` · 邻接 ${pairs} 对` : ''),
      16, hex(pairs > 0 ? P.gold : P.textMuted)));

    const panel = new RelicBoardPanel(this, this.root, {
      x: leftX, y: boardTop, cell: 50, gap: 2,
      placed: relicState.placed,
      controller: this.relicController!,
      onRelicHover: (r, p) => this.showTooltip(this.relicTooltip(r.id, true), p),
      onRelicOut: () => this.hideTooltip(),
    });
    this.relicController!.setPanel(panel);

    const rightX = leftX + 230;
    this.track(pixelText(this, rightX, CONTENT_TOP, `待放置 ${relicState.stash.length}`, 16, hex(P.textMuted)));
    this.drawStashGrid(rightX, CONTENT_TOP + 20);

    this.dragHint = this.track(pixelText(this, 0, H / 2 - 18, '', 16, hex(P.textDim)).setOrigin(0.5));
    this.updateRelicHint();
  }

  /** 同 tag 邻接对数（每对互相计数一次，三角链计 2 对） */
  private adjacencyPairs(): number {
    const placed = relicState.placed;
    let n = 0;
    for (let i = 0; i < placed.length; i++) {
      if (sameTagNeighborCount(placed, i) > 0) n++;
    }
    return Math.floor(n / 2);
  }

  /** 待放置栏：迷你卡片网格（形状缩略 + 名称 + tag），整卡可拖拽 / 点选 */
  private drawStashGrid(x: number, y: number) {
    const cardW = 150, cardH = 40, gapX = 8, gapY = 3;
    const maxCards = 10;
    relicState.stash.slice(0, maxCards).forEach((id, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      this.drawStashCard(x + col * (cardW + gapX), y + row * (cardH + gapY), cardW, cardH, id);
    });
    if (relicState.stash.length > maxCards) {
      this.track(pixelText(this, x, y + Math.ceil(maxCards / 2) * (cardH + gapY) + 2,
        `…还有 ${relicState.stash.length - maxCards} 件，先放置几件`, 16, hex(P.textDim)));
    }
  }

  private drawStashCard(x: number, y: number, w: number, h: number, id: RelicId) {
    const d = relicDef(id);
    const orient = this.relicController!.orientFor(id);
    const mini = 9, miniGap = 1;
    const gridW = orient.w * (mini + miniGap) - miniGap;
    const gridH = orient.h * (mini + miniGap) - miniGap;
    const g = this.track(this.add.graphics());
    g.fillStyle(P.panelAlt, 0.9);
    g.fillRoundedRect(x, y, w, h, 4);
    g.lineStyle(1, P.border, 0.9);
    g.strokeRoundedRect(x, y, w, h, 4);
    g.fillStyle(TAG_COLORS[d.tag], 0.95);
    g.fillRect(x + w - 4, y + 4, 3, h - 8);
    for (const c of cellsOf({ x: 0, y: 0, ...orient })) {
      g.fillStyle(P.accent, 0.85);
      g.fillRoundedRect(
        x + 9 + c.x * (mini + miniGap),
        y + (h - gridH) / 2 + c.y * (mini + miniGap),
        mini, mini, 2,
      );
    }
    const textX = x + 9 + gridW + 9;
    this.track(pixelText(this, textX, y + 5, d.name, 16, hex(P.text)));
    this.track(pixelText(this, textX, y + 21, `${RELIC_SIZE_NAMES[d.size]} · ${RELIC_TAG_NAMES[d.tag]}`, 16, hex(P.textMuted)));

    const zone = this.track(this.add.zone(x + w / 2, y + h / 2, w, h).setInteractive({ useHandCursor: true }));
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      if (p.rightButtonDown()) { this.relicController!.cancel(); return; }
      this.relicController!.beginFromStash(id, p);
    });
    zone.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (!this.relicController!.active()) this.showTooltip(this.relicTooltip(id, false), p);
    });
    zone.on('pointerout', () => this.hideTooltip());
  }

  private relicTooltip(id: RelicId, placed: boolean): string[] {
    const d = relicDef(id);
    return [
      d.name,
      `${RELIC_SIZE_NAMES[d.size]} · ${RELIC_TAG_NAMES[d.tag]}`,
      d.effect,
      placed ? '按住拖动换位 · 单击取出' : '按住拖到拼板 · 单击跟随放置',
    ];
  }

  /** 底部提示随拖拽状态刷新 */
  private updateRelicHint() {
    if (!this.dragHint?.active) return;
    const holding = this.relicController?.active() ?? false;
    this.dragHint.setText(holding
      ? '松手落位 · R / 滚轮换朝向 · 右键取消 · 拖出拼板收进待放置栏'
      : '按住拖动落位或换位 · 点待放置卡跟随放置 · 拖出拼板收进待放置栏 · ESC 关闭');
    this.dragHint.setTint(Phaser.Display.Color.HexStringToColor(hex(holding ? P.accent : P.textDim)).color);
  }

  /** 套装页签：左侧小色条标记当前生效套装 */
  private drawLoadoutTabs(x: number, y: number) {
    const tabW = 72, tabH = 20, gap = 6;
    for (let i = 0; i < LOADOUT_COUNT; i++) {
      const tx = x + i * (tabW + gap);
      const editing = this.editLoadout === i;
      const active = weaponState.inv.activeLoadout === i;
      const g = this.track(this.add.graphics());
      g.fillStyle(editing ? P.slotSelected : P.panelAlt, 1);
      g.fillRoundedRect(tx, y, tabW, tabH, 4);
      g.lineStyle(editing ? 2 : 1, editing ? P.accent : P.border, 1);
      g.strokeRoundedRect(tx, y, tabW, tabH, 4);
      if (active) {
        g.fillStyle(P.accent, 1);
        g.fillRoundedRect(tx + 3, y + 3, 4, tabH - 6, 2);
      }
      this.track(pixelText(this, tx + 13, y + 3, `套装${i === 0 ? 'A' : 'B'}`, 16, hex(editing ? P.accent : P.textMuted)));
      const zone = this.track(this.add.zone(tx + tabW / 2, y + tabH / 2, tabW, tabH).setInteractive({ useHandCursor: true }));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        this.editLoadout = i;
        this.pick = null;
        this.queueRefresh();
      });
    }
  }

  private drawWeaponPreview(x: number, y: number) {
    const inv = weaponState.inv;
    const set = inv.loadoutAt(this.editLoadout);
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
      const part = set[slot];
      if (!part) return;
      const silhouette = this.track(this.add.image(x + 135, rowY(i) + rowH / 2, partTexKey(part.weapon, slot, 34)));
      silhouette.setTint(P.accent).setAlpha(0.28).setScale(1.45);
    });

    PART_SLOTS.forEach((slot, i) => {
      const ry = rowY(i);
      const part = set[slot];
      const target = isTarget(slot);
      const border = this.track(this.add.graphics());
      border.lineStyle(target ? 2 : 1, target ? P.accent : P.border, 1);
      border.strokeRoundedRect(x, ry, rowW, rowH, 4);

      this.track(pixelText(this, x + 6, ry + 6, SLOT_NAMES[slot], 16, hex(P.accent)));
      if (!part) {
        this.track(pixelText(this, x + 32, ry + 24, '空部位', 16, hex(P.textDim)));
        const emptyZone = this.track(this.add.zone(x + 98, ry + rowH / 2, 136, rowH).setInteractive({ useHandCursor: true }));
        emptyZone.on('pointerdown', (p: Phaser.Input.Pointer) => {
          p.event.stopPropagation();
          if (p.rightButtonDown()) this.rightClick(() => {});
          else this.onEquipClick(slot);
        });
        emptyZone.on('pointerover', (p: Phaser.Input.Pointer) =>
          this.showTooltip(['空部位', '从背包点部件后放到这里'], p));
        emptyZone.on('pointerout', () => this.hideTooltip());
        return;
      }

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
      zone.on('pointerover', (p: Phaser.Input.Pointer) =>
        this.showTooltip(this.partTooltip(part, true, this.editLoadout !== inv.activeLoadout), p));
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

  private drawStatsSidebar(x: number, y: number, s: WeaponStats, weaponType: number) {
    const w = 104, h = 246;
    const box = this.track(this.add.graphics());
    box.fillStyle(P.panelAlt, 1);
    box.fillRoundedRect(x, y, w, h, 5);
    box.lineStyle(1, P.border, 1);
    box.strokeRoundedRect(x, y, w, h, 5);

    this.track(pixelText(this, x + 7, y + 7, '属性', 16, hex(P.accent)));

    const editingActive = this.editLoadout === weaponState.inv.activeLoadout;
    const hpMax = CFG.player.hpMax + s.bonusHealth;
    const rows = [
      {
        label: '生命', value: `${hpMax}`, hot: s.bonusHealth > 0,
        tip: editingActive
          ? ['生命上限', `当前 ${gameState.hp}/${gameState.maxHp}`, `基础 ${CFG.player.hpMax}，加成 +${s.bonusHealth}`, '归零即死亡']
          : ['生命上限', `切换后 ${hpMax}`, `基础 ${CFG.player.hpMax}，加成 +${s.bonusHealth}`, '切换时血量压到新上限'],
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

    const basic = getBasic(weaponType);
    const heavy = getHeavy(weaponType);
    const q = getQ(weaponType);
    const e = getE(weaponType);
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
    const target = this.editLoadout;
    if (this.pick?.kind === 'partBag') {
      inv.equipPart(this.pick.index, slot, target);
      this.pick = null;
      weaponState.recalc();
    } else if (this.pick?.kind === 'gemBag') {
      const part = inv.loadoutAt(target)[slot];
      const empty = part ? part.gems.findIndex((g, i) => i < part.socketCount && g == null) : -1;
      if (empty >= 0) { inv.socketGem(this.pick.index, slot, empty, target); this.pick = null; weaponState.recalc(); }
    } else if (target !== inv.activeLoadout) {
      // 未生效套装：点击部位把部件取回背包
      if (inv.takeFromLoadout(target, slot)) weaponState.recalc();
    } else {
      this.pick = { kind: 'equipped', slot };
    }
    this.queueRefresh();
  }

  private onSocketClick(slot: PartSlot, socket: number) {
    const inv = weaponState.inv;
    const target = this.editLoadout;
    if (this.pick?.kind === 'gemBag') {
      if (inv.socketGem(this.pick.index, slot, socket, target)) {
        this.pick = null;
        weaponState.recalc();
      }
    } else if (this.pick == null || this.pick.kind === 'equipped') {
      this.pick = null;
      if (inv.unsocketGem(slot, socket, target)) {
        // 碎料回收：拆下宝石返还金币
        const refund = relicState.mods.gemUnsocketGold;
        if (refund > 0) {
          gameState.gold += refund;
          this.showFloatingTip(`拆下宝石  ◆+${refund}`, -INV_H / 2 + 34, hex(P.gold));
        }
        weaponState.recalc();
      }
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

    // 刷新按钮：价格随刷新次数递增，金匠遗物可下调
    const rfCost = refreshCost(this.refreshCount, relicState.mods.refreshCostDelta);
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
    this.relicController?.abandon();
    this.unsubs.forEach(fn => fn());
    this.unsubs = [];
    this.hideTooltip();
    this.floatingTip?.destroy();
    this.floatingTip = undefined;
    this.scene.resume('game');
    this.scene.stop();
  }
}
