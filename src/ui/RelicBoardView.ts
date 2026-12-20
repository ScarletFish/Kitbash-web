// 4×3 遗物拼板面板 + 拖拽控制器：磁吸格位、三态落点预览、按住拖动 / 点选粘滞两种拿取方式。
// 拖拽过程零状态变更：place/remove/move 只在松手落子时由宿主提交，期间不触发 UI 全量重建。
// controller 挂在场景上，面板可随 UI 重建热替换（setPanel），幽灵跟随不中断。
import Phaser from 'phaser';
import { CFG } from '../config';
import { hex } from '../palette';
import { pixelText } from '../textures';
import {
  BOARD_COLS, BOARD_ROWS, RelicSize, RelicTag,
  type PlacedRelic, type RelicId,
} from '../relic/types';
import { canPlaceExcluding, cellsOf, sameTagNeighborCount } from '../relic/board';
import { relicDef } from '../relic/catalog';

const P = CFG.palette;

/** tag 色条颜色（语义色，不随主题变化），邻接玩法可视化 */
export const TAG_COLORS: Record<RelicTag, number> = {
  [RelicTag.Mix]: 0xaa66ff,
  [RelicTag.Gem]: 0x66dd88,
  [RelicTag.Guard]: 0x6b9fff,
  [RelicTag.Offense]: 0xff6b6b,
  [RelicTag.Fire]: 0xff9838,
  [RelicTag.Economy]: 0xffd54f,
  [RelicTag.Hub]: 0xf0f0ff,
  [RelicTag.Blood]: 0xe05252,
};

export type PreviewState = 'valid' | 'bonus' | 'invalid';

/** 磁吸落点预览：x/y 为左上格，state 决定三态着色 */
export interface RelicPreview {
  x: number;
  y: number;
  w: number;
  h: number;
  state: PreviewState;
}

// ---------- 面板 ----------

export interface RelicBoardPanelOpts {
  /** 板面左上角（parent 容器内坐标） */
  x: number;
  y: number;
  cell?: number;
  gap?: number;
  placed: readonly PlacedRelic[];
  controller: RelicDragController;
  /** 空闲时按下板面（Boss 奖励场景用于重新拿起手中遗物） */
  onBoardPress?: (pointer: Phaser.Input.Pointer) => void;
  /** 悬停已放置遗物（拖拽中自动抑制） */
  onRelicHover?: (relic: PlacedRelic, pointer: Phaser.Input.Pointer) => void;
  onRelicOut?: () => void;
}

export class RelicBoardPanel {
  readonly cell: number;
  readonly gap: number;
  readonly step: number;
  readonly width: number;
  readonly height: number;

  private boardG?: Phaser.GameObjects.Graphics;
  private boardZone?: Phaser.GameObjects.Zone;
  private relicLayer?: Phaser.GameObjects.Container;
  private previewG?: Phaser.GameObjects.Graphics;
  private relicVisuals = new Map<RelicId, Phaser.GameObjects.Container>();

  constructor(
    private scene: Phaser.Scene,
    private parent: Phaser.GameObjects.Container,
    private opts: RelicBoardPanelOpts,
  ) {
    this.cell = opts.cell ?? 44;
    this.gap = opts.gap ?? 2;
    this.step = this.cell + this.gap;
    this.width = BOARD_COLS * this.step - this.gap;
    this.height = BOARD_ROWS * this.step - this.gap;
    this.redraw();
  }

  /** 整板重绘（UI 重建时新建面板，一般无需手动调用） */
  redraw() {
    this.boardG?.destroy();
    this.boardZone?.destroy();
    this.relicLayer?.destroy();
    this.previewG?.destroy();
    this.relicVisuals.clear();

    const { x, y } = this.opts;

    const g = this.scene.add.graphics();
    g.lineStyle(1, P.border, 0.8);
    g.strokeRoundedRect(x - 4, y - 4, this.width + 8, this.height + 8, 5);
    for (let cy = 0; cy < BOARD_ROWS; cy++) {
      for (let cx = 0; cx < BOARD_COLS; cx++) {
        const px = x + cx * this.step;
        const py = y + cy * this.step;
        g.fillStyle(P.slotEmpty, 1);
        g.fillRoundedRect(px, py, this.cell, this.cell, 3);
        g.lineStyle(1, P.borderDim, 0.9);
        g.strokeRoundedRect(px, py, this.cell, this.cell, 3);
      }
    }
    this.boardG = g;
    this.parent.add(g);

    // 板面命中区：先加入，位于遗物命中区之下；持有中按下 = 落子/取消
    const zone = this.scene.add.zone(x + this.width / 2, y + this.height / 2, this.width, this.height)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      if (this.opts.controller.active()) this.opts.controller.onBoardPressed(p);
      else this.opts.onBoardPress?.(p);
    });
    this.boardZone = zone;
    this.parent.add(zone);

    this.relicLayer = this.scene.add.container(0, 0);
    for (const r of this.opts.placed) this.drawRelic(r);
    this.parent.add(this.relicLayer);

    // 预览层最上：非法落点要能盖在已占格上示警
    this.previewG = this.scene.add.graphics();
    this.parent.add(this.previewG);
  }

  private drawRelic(r: PlacedRelic) {
    const { x, y } = this.opts;
    const px = x + r.x * this.step;
    const py = y + r.y * this.step;
    const w = r.w * this.cell + (r.w - 1) * this.gap;
    const h = r.h * this.cell + (r.h - 1) * this.gap;
    const c = this.scene.add.container(0, 0);

    const g = this.scene.add.graphics();
    g.fillStyle(P.slotFilled, 0.98);
    g.fillRoundedRect(px, py, w, h, 3);
    g.lineStyle(2, P.borderLit, 1);
    g.strokeRoundedRect(px, py, w, h, 3);
    g.fillStyle(TAG_COLORS[relicDef(r.id).tag], 0.95);
    g.fillRect(px + 3, py + 6, 3, h - 12);
    g.fillStyle(P.accent, 0.55);
    g.fillRoundedRect(px + 9, py + 3, w - 12, 2, 1);
    c.add(g);

    const label = this.relicLabel(relicDef(r.id).name, w, h)
      .setPosition(px + w / 2, py + h / 2).setOrigin(0.5);
    c.add(label);

    const zone = this.scene.add.zone(px + w / 2, py + h / 2, w, h).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      if (this.opts.controller.active()) this.opts.controller.onRelicPressedWhileHolding(r, p);
      else this.opts.controller.beginFromBoard(r, p);
    });
    zone.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (!this.opts.controller.active()) this.opts.onRelicHover?.(r, p);
    });
    zone.on('pointerout', () => this.opts.onRelicOut?.());
    c.add(zone);

    this.relicVisuals.set(r.id, c);
    this.relicLayer!.add(c);
  }

  /** 遗物名排版：竖 footprint 单字竖排；横排超宽拆两行；仍放不下再等比压缩 */
  private relicLabel(name: string, w: number, h: number): Phaser.GameObjects.BitmapText {
    const pad = 12;
    if (h > w) return pixelText(this.scene, 0, 0, name.split('').join('\n'), 16, hex(P.text));
    const single = pixelText(this.scene, 0, 0, name, 16, hex(P.text));
    if (single.width <= w - pad) return single;
    single.destroy();
    const mid = Math.ceil(name.length / 2);
    const wrapped = pixelText(this.scene, 0, 0, `${name.slice(0, mid)}\n${name.slice(mid)}`, 16, hex(P.text));
    if (wrapped.width > w - pad || wrapped.height > h - 10) {
      wrapped.setScale(Math.min(1, (w - pad) / wrapped.width));
    }
    return wrapped;
  }

  /** 拖拽拿起时隐藏原块，松手/取消后恢复 */
  setLifted(id: RelicId | null) {
    for (const [rid, c] of this.relicVisuals) c.setVisible(rid !== id);
  }

  setPreview(p: RelicPreview | null) {
    this.previewG?.clear();
    if (!p || !this.previewG) return;
    const { x, y } = this.opts;
    const border = p.state === 'bonus' ? P.gold : p.state === 'invalid' ? P.hp : P.accent;
    for (const c of cellsOf(p)) {
      const px = x + c.x * this.step;
      const py = y + c.y * this.step;
      this.previewG.fillStyle(p.state === 'invalid' ? P.hp : P.slotSelected, p.state === 'invalid' ? 0.55 : 0.92);
      this.previewG.fillRoundedRect(px, py, this.cell, this.cell, 3);
      this.previewG.lineStyle(1, border, 1);
      this.previewG.strokeRoundedRect(px, py, this.cell, this.cell, 3);
    }
    const w = p.w * this.cell + (p.w - 1) * this.gap;
    const h = p.h * this.cell + (p.h - 1) * this.gap;
    this.previewG.lineStyle(2, border, 1);
    this.previewG.strokeRoundedRect(x + p.x * this.step, y + p.y * this.step, w, h, 4);
  }

  /** 指针（场景坐标）→ 板内坐标（相对板左上角） */
  pointerToBoard(px: number, py: number): { x: number; y: number } {
    const out = this.parent.getWorldTransformMatrix().applyInverse(px, py);
    return { x: out.x - this.opts.x, y: out.y - this.opts.y };
  }

  /** 板面左上角在场景坐标系中的位置 */
  sceneOrigin(): { x: number; y: number } {
    const out = new Phaser.Math.Vector2();
    this.parent.getWorldTransformMatrix().transformPoint(this.opts.x, this.opts.y, out);
    return { x: out.x, y: out.y };
  }

  /** 板内坐标是否落在板面附近（留半个格子的磁吸余量） */
  inBoard(lx: number, ly: number): boolean {
    const m = Math.round(this.cell * 0.6);
    return lx >= -m && ly >= -m && lx <= this.width + m && ly <= this.height + m;
  }

  /** 足迹中心对齐指针，取整磁吸到最近的合法左上格（越界钳制在板内） */
  snapTopLeft(lx: number, ly: number, w: number, h: number): { x: number; y: number } {
    const cx = lx - (w * this.step - this.gap) / 2;
    const cy = ly - (h * this.step - this.gap) / 2;
    return {
      x: Phaser.Math.Clamp(Math.round(cx / this.step), 0, BOARD_COLS - w),
      y: Phaser.Math.Clamp(Math.round(cy / this.step), 0, BOARD_ROWS - h),
    };
  }

  /** 指定足迹中心 / 外框的场景坐标（回弹目标与落子脉冲用） */
  cellCenterScene(cx: number, cy: number, w: number, h: number): { x: number; y: number } {
    const o = this.sceneOrigin();
    return {
      x: o.x + cx * this.step + (w * this.step - this.gap) / 2,
      y: o.y + cy * this.step + (h * this.step - this.gap) / 2,
    };
  }

  cellRectScene(cx: number, cy: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
    const o = this.sceneOrigin();
    return {
      x: o.x + cx * this.step,
      y: o.y + cy * this.step,
      w: w * this.cell + (w - 1) * this.gap,
      h: h * this.cell + (h - 1) * this.gap,
    };
  }
}

// ---------- 拖拽控制器 ----------

export type RelicDragState = 'idle' | 'hold' | 'drag' | 'sticky';

export interface RelicDragHost {
  /** 当前板面数据（控制器自行排除手中遗物） */
  getPlaced: () => readonly PlacedRelic[];
  /** 松手落子：from='board' 为换位（宿主调 relicState.move），'stash' 为新放置 */
  commit: (id: RelicId, x: number, y: number, w: number, h: number, from: 'stash' | 'board') => void;
  /** 板面来源的遗物拖出板外松手：收进待放置栏 */
  onDragOut?: (id: RelicId) => void;
  /** 快速单击已放置遗物 / 粘滞中点击已放置遗物：取出到待放置栏腾格 */
  onRelicClick?: (id: RelicId) => void;
  /** 板内落点非法时的提示（不中断拖拽） */
  onInvalidDrop?: (id: RelicId) => void;
  /** 拖拽状态变化（宿主刷新提示文案） */
  onStateChange?: (state: RelicDragState) => void;
}

const CLICK_DIST = 6;
const CLICK_MS = 350;

export class RelicDragController {
  state: RelicDragState = 'idle';

  private panel: RelicBoardPanel | null = null;
  private id: RelicId | null = null;
  private from: 'stash' | 'board' = 'stash';
  private orient = { w: 1, h: 1 };
  /** 板面来源的原位（回弹目标格） */
  private origin: { x: number; y: number; w: number; h: number } | null = null;
  /** 抓取点场景坐标（待放置来源的回弹目标） */
  private originScene = { x: 0, y: 0 };
  private start = { x: 0, y: 0, t: 0 };
  private lastPointer = { x: 0, y: 0 };
  private lastSnap: { x: number; y: number } | null = null;
  private ghost: Phaser.GameObjects.Container | null = null;
  private ghostTween: Phaser.Tweens.Tween | null = null;
  private ghostW = 0;
  private ghostH = 0;
  /** 每件 1×2 遗物记住上次使用的朝向 */
  private lastOrient = new Map<RelicId, { w: number; h: number }>();
  private listening = false;

  constructor(
    private scene: Phaser.Scene,
    private host: RelicDragHost,
  ) {
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  active(): boolean { return this.state !== 'idle'; }
  holdingId(): RelicId | null { return this.active() ? this.id : null; }

  rotatable(): boolean {
    return this.active() && this.id != null && relicDef(this.id).size === RelicSize.Medium;
  }

  /** 默认朝向：1×2 默认横放，并记住上次手动选择的朝向（供待放置卡片缩略图复用） */
  orientFor(id: RelicId): { w: number; h: number } {
    const memo = this.lastOrient.get(id);
    if (memo) return { ...memo };
    const size = relicDef(id).size;
    if (size === RelicSize.Medium) return { w: 2, h: 1 };
    if (size === RelicSize.Large) return { w: 2, h: 2 };
    return { w: 1, h: 1 };
  }

  /** UI 重建后热重接面板；持有中则恢复拿起态并重新磁吸 */
  setPanel(panel: RelicBoardPanel | null) {
    this.panel = panel;
    if (this.active() && panel) {
      if (this.from === 'board') panel.setLifted(this.id);
      this.updateSnap();
    }
  }

  /** 从待放置栏拿起（按住拖动或点选皆走这里）；已持有则切换手中遗物。
   *  sticky=true 时直接进入粘滞跟随（指针未按下时的重新拿起）。 */
  beginFromStash(id: RelicId, pointer: Phaser.Input.Pointer, sticky = false) {
    this.abandon();
    this.id = id;
    this.from = 'stash';
    this.origin = null;
    this.orient = this.orientFor(id);
    this.originScene = { x: pointer.x, y: pointer.y };
    this.state = sticky ? 'sticky' : 'hold';
    this.beginHold(pointer);
    this.host.onStateChange?.(this.state);
  }

  /** 按住板上的已放置遗物：拿起换位，自身格子临时释放 */
  beginFromBoard(relic: PlacedRelic, pointer: Phaser.Input.Pointer) {
    this.abandon();
    this.id = relic.id;
    this.from = 'board';
    this.origin = { x: relic.x, y: relic.y, w: relic.w, h: relic.h };
    this.orient = { w: relic.w, h: relic.h };
    this.originScene = this.panel
      ? this.panel.cellCenterScene(relic.x, relic.y, relic.w, relic.h)
      : { x: pointer.x, y: pointer.y };
    this.state = 'hold';
    this.panel?.setLifted(relic.id);
    this.beginHold(pointer);
    this.host.onStateChange?.(this.state);
  }

  /** 1×2 遗物换朝向（R / 滚轮）；成功返回 true */
  rotate(): boolean {
    if (!this.rotatable() || this.id == null) return false;
    this.orient = { w: this.orient.h, h: this.orient.w };
    this.lastOrient.set(this.id, { ...this.orient });
    this.buildGhost();
    this.updateSnap();
    return true;
  }

  /** 取消：回弹原位（板来源回原格，待放置来源回抓取点） */
  cancel() {
    if (!this.active()) return;
    const wasBoard = this.from === 'board' && this.origin != null && this.panel != null;
    const to = { ...this.originScene };
    const gw = this.ghostW;
    const gh = this.ghostH;
    this.teardownListeners();
    this.state = 'idle';
    this.id = null;
    this.panel?.setPreview(null);
    this.host.onStateChange?.('idle');
    if (!this.ghost) { this.panel?.setLifted(null); return; }
    const ghost = this.ghost;
    const restoreLift = () => {
      ghost.destroy();
      if (this.ghost === ghost) this.ghost = null;
      this.panel?.setLifted(null);
    };
    // 飞回抓取点/原格，到位后销毁幽灵；板来源要等幽灵落地才恢复原块显示
    this.ghostTween = this.scene.tweens.add({
      targets: ghost,
      x: to.x - gw / 2,
      y: to.y - gh / 2,
      duration: 130,
      ease: 'Sine.easeOut',
      onComplete: restoreLift,
    });
    if (!wasBoard) this.panel?.setLifted(null);
  }

  /** 静默收场：销毁幽灵与监听，不回弹（落子 / 取出 / 切换上下文时用） */
  abandon() {
    this.teardownListeners();
    this.ghostTween?.stop();
    this.ghostTween = null;
    this.ghost?.destroy();
    this.ghost = null;
    this.panel?.setPreview(null);
    this.panel?.setLifted(null);
    if (this.state !== 'idle') {
      this.state = 'idle';
      this.id = null;
      this.host.onStateChange?.('idle');
    } else {
      this.id = null;
    }
  }

  destroy() {
    this.abandon();
    this.panel = null;
    this.lastOrient.clear();
  }

  /** 板面被按下（面板命中区转发）：粘滞落子 / 拖拽中右键取消 */
  onBoardPressed(pointer: Phaser.Input.Pointer) {
    if (!this.active() || !this.panel) return;
    if (pointer.rightButtonDown()) { this.cancel(); return; }
    if (this.state !== 'sticky') return;
    this.lastPointer = { x: pointer.x, y: pointer.y };
    this.updateSnap();
    const snap = this.lastSnap;
    if (snap && this.canPlaceAt(snap.x, snap.y)) {
      this.commitAt(snap.x, snap.y);
      return;
    }
    if (snap) this.host.onInvalidDrop?.(this.id!);
  }

  /** 持有中按下另一件已放置遗物：右键取消，粘滞左键 = 取出腾格 */
  onRelicPressedWhileHolding(relic: PlacedRelic, pointer: Phaser.Input.Pointer) {
    if (!this.active()) return;
    if (pointer.rightButtonDown()) { this.cancel(); return; }
    if (this.state === 'sticky') this.host.onRelicClick?.(relic.id);
  }

  /** 点在板外（遮罩转发）：右键取消，粘滞左键取消，拖拽中忽略 */
  onOutsidePress(pointer: Phaser.Input.Pointer) {
    if (!this.active()) return;
    if (pointer.rightButtonDown() || this.state === 'sticky') this.cancel();
  }

  // ---------- 内部 ----------

  private beginHold(pointer: Phaser.Input.Pointer) {
    this.start = { x: pointer.x, y: pointer.y, t: this.scene.time.now };
    this.lastPointer = { x: pointer.x, y: pointer.y };
    this.buildGhost();
    if (!this.listening) {
      this.scene.input.on('pointermove', this.onPointerMove, this);
      this.scene.input.on('pointerup', this.onPointerUp, this);
      this.listening = true;
    }
    this.updateSnap();
  }

  private onPointerMove(pointer: Phaser.Input.Pointer) {
    if (!this.active() || !this.ghost) return;
    this.lastPointer = { x: pointer.x, y: pointer.y };
    if (this.state === 'hold'
      && Phaser.Math.Distance.Between(this.start.x, this.start.y, pointer.x, pointer.y) > CLICK_DIST) {
      this.state = 'drag';
      this.host.onStateChange?.(this.state);
    }
    this.moveGhost(pointer.x, pointer.y);
    this.updateSnap();
  }

  private onPointerUp(pointer: Phaser.Input.Pointer) {
    if (!this.active()) return;
    if (this.state === 'hold') {
      const quick = this.scene.time.now - this.start.t <= CLICK_MS;
      if (this.from === 'board') {
        if (quick && this.host.onRelicClick) {
          const id = this.id!;
          this.abandon();
          this.host.onRelicClick(id);
        } else {
          this.cancel();
        }
        return;
      }
      // 待放置来源：点选进入粘滞跟随
      this.state = 'sticky';
      this.host.onStateChange?.(this.state);
      this.updateSnap();
      return;
    }
    if (this.state === 'drag') this.resolveDrop(pointer);
  }

  private resolveDrop(_pointer: Phaser.Input.Pointer) {
    if (!this.panel) { this.abandon(); return; }
    const id = this.id!;
    const snap = this.lastSnap;
    if (snap && this.canPlaceAt(snap.x, snap.y)) {
      this.commitAt(snap.x, snap.y);
      return;
    }
    if (snap) {
      this.host.onInvalidDrop?.(id);
      this.cancel();
      return;
    }
    if (this.from === 'board' && this.host.onDragOut) {
      this.abandon();
      this.host.onDragOut(id);
      return;
    }
    this.cancel();
  }

  private commitAt(x: number, y: number) {
    const id = this.id!;
    const { w, h } = this.orient;
    const from = this.from;
    this.dropPulse(x, y, w, h);
    this.abandon();
    this.host.commit(id, x, y, w, h, from);
  }

  private dropPulse(x: number, y: number, w: number, h: number) {
    if (!this.panel) return;
    const r = this.panel.cellRectScene(x, y, w, h);
    const g = this.scene.add.graphics().setDepth(4000);
    g.lineStyle(2, P.accent, 1);
    g.strokeRoundedRect(r.x, r.y, r.w, r.h, 4);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 240, onComplete: () => g.destroy() });
  }

  private canPlaceAt(x: number, y: number): boolean {
    if (this.id == null || !this.panel) return false;
    return canPlaceExcluding(this.host.getPlaced(), this.id, x, y, this.orient.w, this.orient.h);
  }

  private previewState(x: number, y: number): PreviewState {
    if (!this.canPlaceAt(x, y)) return 'invalid';
    const id = this.id!;
    const hyp = [...this.host.getPlaced().filter(r => r.id !== id), { id, x, y, w: this.orient.w, h: this.orient.h }];
    return sameTagNeighborCount(hyp, hyp.length - 1) > 0 ? 'bonus' : 'valid';
  }

  private updateSnap() {
    if (!this.active() || !this.panel || this.id == null) return;
    const local = this.panel.pointerToBoard(this.lastPointer.x, this.lastPointer.y);
    const snap = this.panel.inBoard(local.x, local.y)
      ? this.panel.snapTopLeft(local.x, local.y, this.orient.w, this.orient.h)
      : null;
    this.lastSnap = snap;
    if (!snap) {
      this.panel.setPreview(null);
      return;
    }
    this.panel.setPreview({
      x: snap.x, y: snap.y, w: this.orient.w, h: this.orient.h, state: this.previewState(snap.x, snap.y),
    });
  }

  private buildGhost() {
    this.ghostTween?.stop();
    this.ghostTween = null;
    this.ghost?.destroy();
    this.ghost = null;
    if (this.id == null) return;
    const cell = this.panel?.cell ?? 44;
    const gap = this.panel?.gap ?? 2;
    const gw = this.orient.w * cell + (this.orient.w - 1) * gap;
    const gh = this.orient.h * cell + (this.orient.h - 1) * gap;
    this.ghostW = gw;
    this.ghostH = gh;

    const g = this.scene.add.graphics();
    g.fillStyle(P.slotSelected, 0.72);
    g.fillRoundedRect(0, 0, gw, gh, 4);
    g.lineStyle(2, P.accent, 1);
    g.strokeRoundedRect(0, 0, gw, gh, 4);
    this.ghost = this.scene.add.container(this.lastPointer.x - gw / 2, this.lastPointer.y - gh / 2, g).setDepth(3000);

    const label = pixelText(this.scene, gw / 2, -6, relicDef(this.id).name, 16, hex(P.text)).setOrigin(0.5, 1);
    this.ghost.add(label);
    this.moveGhost(this.lastPointer.x, this.lastPointer.y);
  }

  private moveGhost(px: number, py: number) {
    this.ghost?.setPosition(px - this.ghostW / 2, py - this.ghostH / 2);
  }

  private teardownListeners() {
    if (!this.listening) return;
    this.scene.input.off('pointermove', this.onPointerMove, this);
    this.scene.input.off('pointerup', this.onPointerUp, this);
    this.listening = false;
  }
}
