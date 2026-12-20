// 曲线可视化编辑器：拖拽关键帧、实时采样预览，校验通过后写回 src/data/curves.json
// 校验与采样直接复用游戏 src/curves.ts（同一套真相）；写回接口 /__write_curves 仅 vite dev server 提供
import { CURVE_IDS, CURVES, sampleCurve, validateCurveOverrides } from '../src/curves';
import type { CurveId, Curve, Interp } from '../src/curves';

// ---------- 状态 ----------
interface EditPoint { x: number; y: number }
interface EditCurve { interp: Interp; points: EditPoint[] }

const CURVE_LABELS: Record<CurveId, string> = {
  techMax: '技力上限',
  dropTier: '掉落档位',
  enemyCount: '每层敌人数',
  partBase: '部件基础词条',
  enemyHp: '敌人血量倍率',
  enemyDamage: '敌人伤害倍率',
  enemySpeed: '敌人速度倍率',
};
const RAW_VALUE_CURVES = new Set<CurveId>(['enemyHp', 'enemyDamage', 'enemySpeed']);
const roundY = (id: CurveId, value: number) => RAW_VALUE_CURVES.has(id) ? Math.round(value * 100) / 100 : Math.round(value);

const state = {
  curves: {} as Partial<Record<CurveId, EditCurve>>,  // 仅含文件中出现的曲线
  present: {} as Record<CurveId, boolean>,            // 是否出现在数据文件里
  fileReasons: {} as Partial<Record<CurveId, string>>, // 文件中该曲线非法时的原因
  fileUnknownKeys: [] as string[],
  selected: 'techMax' as CurveId,
  dirty: false,
  viewMax: 100,
};

const editable = () => state.present[state.selected];
const editCurve = (): EditCurve => state.curves[state.selected] ?? defaultEditCurve(state.selected);

function defaultEditCurve(id: CurveId): EditCurve {
  const c: Curve = CURVES[id];
  return { interp: c.interp, points: c.points.map(p => ({ x: p.x, y: p.y })) };
}

// ---------- DOM 快捷 ----------
const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 760, H = 340;
const M = { l: 56, r: 18, t: 14, b: 30 };
const PLOT_COLORS = {
  curve: '#475569',
  grid: '#e2e8f0',
  tick: '#64748b',
  point: '#475569',
  pointStroke: '#ffffff',
  cross: '#334155',
};

function svgEl(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

// ---------- 数据文件读取 ----------
async function loadFile(): Promise<void> {
  const res = await fetch('/src/data/curves.json?raw', { cache: 'no-store' });
  if (!res.ok) throw new Error(`读取 curves.json 失败：HTTP ${res.status}`);
  const raw: unknown = JSON.parse(await res.text());
  state.fileUnknownKeys = validateCurveOverrides(raw).unknownKeys;
  state.present = {} as Record<CurveId, boolean>;
  state.curves = {};
  state.fileReasons = {};
  for (const id of CURVE_IDS) {
    const entry = (raw as Record<string, unknown> | null)?.[id];
    if (entry === undefined) { state.present[id] = false; continue; }
    const r = validateCurveOverrides({ [id]: entry }).entries[id];
    if (r && r.ok) {
      state.curves[id] = { interp: r.curve.interp, points: r.curve.points.map(p => ({ x: p.x, y: p.y })) };
    } else {
      // 文件里该曲线非法：载入内置默认供编辑修复，保存时会把默认值写回文件
      state.curves[id] = defaultEditCurve(id);
      if (r) state.fileReasons[id] = r.reason;
    }
    state.present[id] = true;
  }
  state.dirty = false;
  state.viewMax = 100;
  state.selected = (CURVE_IDS as readonly CurveId[]).find(id => state.present[id]) ?? 'techMax';
}

// ---------- 保存序列化：保持现有文件排版（2 空格缩进、points 单行） ----------
function buildPayload(): Record<string, { interp: Interp; points: EditPoint[] }> {
  const payload: Record<string, { interp: Interp; points: EditPoint[] }> = {};
  for (const id of CURVE_IDS) {
    if (!state.present[id]) continue;
    const c = state.curves[id]!;
    payload[id] = { interp: c.interp, points: c.points.map(p => ({ x: p.x, y: p.y })) };
  }
  return payload;
}

function formatCurvesJson(payload: Record<string, { interp: Interp; points: EditPoint[] }>): string {
  const ids = Object.keys(payload) as CurveId[];
  const lines: string[] = ['{'];
  ids.forEach((id, i) => {
    const c = payload[id];
    lines.push(`  "${id}": {`);
    lines.push(`    "interp": "${c.interp}",`);
    lines.push(`    "points": [${c.points.map(p => `{ "x": ${p.x}, "y": ${p.y} }`).join(', ')}]`);
    lines.push(i < ids.length - 1 ? '  },' : '  }');
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}

function currentErrors(): { id: CurveId; reason: string }[] {
  const { entries } = validateCurveOverrides(buildPayload());
  const errors: { id: CurveId; reason: string }[] = [];
  for (const id of CURVE_IDS) {
    const r = entries[id];
    if (r && !r.ok) errors.push({ id, reason: r.reason });
  }
  const dropTier = state.curves.dropTier;
  if (dropTier?.points.some(p => Math.round(p.y) < 0 || Math.round(p.y) > 2)) {
    errors.push({ id: 'dropTier', reason: '取整后必须在 0~2（概率表只有三行）' });
  }
  return errors;
}

// ---------- 绘图 ----------
interface PlotCtx {
  svg: SVGSVGElement;
  gGrid: SVGGElement;
  path: SVGPathElement;
  gPoints: SVGGElement;
  gCross: SVGGElement;
  crossLine: SVGLineElement;
  crossDot: SVGCircleElement;
  circles: SVGCircleElement[];
  domain: { xmin: number; xmax: number; ymin: number; ymax: number };
}

let plot: PlotCtx | null = null;
let dragging = -1;

function plotDomain(curve: Curve): PlotCtx['domain'] {
  const xs = curve.points.map(p => p.x);
  const ys = curve.points.map(p => p.y);
  const xmin = Math.min(1, ...xs);
  let xmax = Math.max(state.viewMax, ...xs);
  if (xmax - xmin < 1) xmax = xmin + 1;
  const ymin = Math.min(...ys), ymax = Math.max(...ys);
  const ypad = Math.max((ymax - ymin) * 0.12, 1);
  return { xmin, xmax, ymin: ymin - ypad, ymax: ymax + ypad };
}

const sx = (v: number, d: PlotCtx['domain']) => M.l + (v - d.xmin) / (d.xmax - d.xmin) * (W - M.l - M.r);
const sy = (v: number, d: PlotCtx['domain']) => H - M.b - (v - d.ymin) / (d.ymax - d.ymin) * (H - M.t - M.b);

function niceTicks(min: number, max: number, count: number): number[] {
  const rawStep = (max - min) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= rawStep) ?? mag * 10;
  const ticks: number[] = [];
  for (let i = Math.ceil(min / step); i <= Math.floor(max / step); i++) ticks.push(i * step);
  return ticks;
}

function toData(p: { x: number; y: number }): { x: number; y: number } {
  if (!plot) return { x: 0, y: 0 };
  const rect = plot.svg.getBoundingClientRect();
  const px = (p.x - rect.left) / rect.width * W;
  const py = (p.y - rect.top) / rect.height * H;
  const d = plot.domain;
  return {
    x: d.xmin + (px - M.l) / (W - M.l - M.r) * (d.xmax - d.xmin),
    y: d.ymin + (H - M.b - py) / (H - M.t - M.b) * (d.ymax - d.ymin),
  };
}

function rebuildPlot(): void {
  const wrap = $('plot-wrap');
  wrap.textContent = '';
  dragging = -1;

  const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` }) as unknown as SVGSVGElement;
  const gGrid = svgEl('g') as unknown as SVGGElement;
  const path = svgEl('path', { fill: 'none', stroke: PLOT_COLORS.curve, 'stroke-width': 2 }) as unknown as SVGPathElement;
  const gPoints = svgEl('g') as unknown as SVGGElement;
  const gCross = svgEl('g', { visibility: 'hidden' }) as unknown as SVGGElement;
  const crossLine = svgEl('line', { stroke: PLOT_COLORS.cross, 'stroke-dasharray': '3 3' }) as unknown as SVGLineElement;
  const crossDot = svgEl('circle', { r: 4, fill: 'none', stroke: PLOT_COLORS.cross }) as unknown as SVGCircleElement;
  gCross.append(crossLine, crossDot);
  svg.append(gGrid, path, gCross, gPoints);
  wrap.appendChild(svg);

  plot = { svg, gGrid, path, gPoints, gCross, crossLine, crossDot, circles: [], domain: plotDomain(editCurve()) };

  svg.addEventListener('dblclick', e => { if (editable()) addPointAt(toData({ x: e.clientX, y: e.clientY })); });
  svg.addEventListener('pointermove', () => { if (dragging < 0 && editable()) hoverReadout(); });
  svg.addEventListener('pointerleave', () => { hideCross(); updateReadout(); });
  updatePlot();
}

function updatePlot(): void {
  if (!plot) return;
  const curve = editCurve();
  const d = plotDomain(curve);
  plot.domain = d;

  // 网格与坐标（无指针交互，直接重建）
  plot.gGrid.textContent = '';
  for (const t of niceTicks(d.xmin, d.xmax, 8)) {
    const x = sx(t, d);
    plot.gGrid.append(svgEl('line', { x1: x, y1: M.t, x2: x, y2: H - M.b, stroke: PLOT_COLORS.grid }));
    const label = svgEl('text', { x, y: H - M.b + 14, 'text-anchor': 'middle', fill: PLOT_COLORS.tick, 'font-size': 10 });
    label.textContent = String(t);
    plot.gGrid.append(label);
  }
  for (const t of niceTicks(d.ymin, d.ymax, 5)) {
    const y = sy(t, d);
    plot.gGrid.append(svgEl('line', { x1: M.l, y1: y, x2: W - M.r, y2: y, stroke: PLOT_COLORS.grid }));
    const label = svgEl('text', { x: M.l - 6, y: y + 3, 'text-anchor': 'end', fill: PLOT_COLORS.tick, 'font-size': 10 });
    label.textContent = String(t);
    plot.gGrid.append(label);
  }

  // 采样折线（两端夹取段自然画平）
  const steps = 480;
  let pathD = '';
  for (let i = 0; i <= steps; i++) {
    const x = d.xmin + (d.xmax - d.xmin) * i / steps;
    pathD += `${i === 0 ? 'M' : 'L'}${sx(x, d).toFixed(2)} ${sy(sampleCurve(curve, x), d).toFixed(2)} `;
  }
  plot.path.setAttribute('d', pathD);

  // 关键帧圆点：数量不变时原地更新（拖拽期间保持 pointer capture），数量变化才整体重建。
  // 处理器按点对象身份定位索引，排序换位后依然正确
  const pts = curve.points;
  if (plot.circles.length !== pts.length) {
    plot.gPoints.textContent = '';
    plot.circles = [];
    pts.forEach(pt => {
      const c = svgEl('circle', { r: 6, class: 'pt', fill: PLOT_COLORS.point, stroke: PLOT_COLORS.pointStroke, 'stroke-width': 2 }) as unknown as SVGCircleElement;
      const idx = () => pts.indexOf(pt);
      c.addEventListener('pointerdown', e => { if (!editable()) return; dragging = idx(); c.setPointerCapture(e.pointerId); e.preventDefault(); });
      c.addEventListener('pointermove', () => { if (dragging === idx()) dragPoint(idx()); });
      c.addEventListener('pointerup', () => { if (dragging === idx()) { dragging = -1; renderAfterEdit(); } });
      c.addEventListener('pointercancel', () => { dragging = -1; });
      c.addEventListener('contextmenu', e => { if (!editable()) return; e.preventDefault(); deletePoint(idx()); });
      plot!.gPoints.appendChild(c);
      plot!.circles.push(c);
    });
  }
  pts.forEach((p, i) => {
    const c = plot!.circles[i];
    c.setAttribute('cx', String(sx(p.x, d)));
    c.setAttribute('cy', String(sy(p.y, d)));
    c.querySelector('title')?.remove();
    const title = svgEl('title', {});
    title.textContent = `x=${p.x}，y=${p.y}（右键删除）`;
    c.appendChild(title);
  });
  hideCross();
}

// 拖拽：x 吸附整数且夹在相邻关键帧之间，y 吸附整数；只原地更新图元，不重建 svg
function dragPoint(i: number): void {
  if (!plot || i < 0) return;
  const pts = editCurve().points;
  const data = toData(lastPointer);
  const prevX = i > 0 ? pts[i - 1].x : null;
  const nextX = i < pts.length - 1 ? pts[i + 1].x : null;
  const minX = prevX === null ? 1 : prevX + 1;
  const maxX = nextX === null ? 999 : nextX - 1;
  if (minX > maxX) return;
  const nx = Math.min(maxX, Math.max(minX, Math.round(data.x)));
  pts[i].x = nx;
  pts[i].y = roundY(state.selected, data.y);
  if (nextX === null && nx > state.viewMax) state.viewMax = nx; // 末帧拖出视图自动扩展
  updatePlot();
  markDirty();
}

const lastPointer = { x: 0, y: 0 };
document.addEventListener('pointermove', e => { lastPointer.x = e.clientX; lastPointer.y = e.clientY; });

function hoverReadout(): void {
  if (!plot) return;
  const d = plot.domain;
  const layer = Math.round(Math.min(d.xmax, Math.max(d.xmin, toData(lastPointer).x)));
  setCross(layer);
  $('readout').textContent = readoutText(layer);
}

function setCross(layer: number): void {
  if (!plot) return;
  const d = plot.domain;
  const curve = editCurve();
  const value = sampleCurve(curve, layer);
  plot.gCross.setAttribute('visibility', 'visible');
  plot.crossLine.setAttribute('x1', String(sx(layer, d)));
  plot.crossLine.setAttribute('x2', String(sx(layer, d)));
  plot.crossLine.setAttribute('y1', String(M.t));
  plot.crossLine.setAttribute('y2', String(H - M.b));
  plot.crossDot.setAttribute('cx', String(sx(layer, d)));
  plot.crossDot.setAttribute('cy', String(sy(value, d)));
}

function hideCross(): void { plot?.gCross.setAttribute('visibility', 'hidden'); }

// ---------- 关键帧编辑 ----------
function addPointAt(data: { x: number; y: number }): void {
  const pts = editCurve().points;
  const prevX = pts.length ? Math.max(...pts.filter(p => p.x <= data.x).map(p => p.x), -Infinity) : null;
  const nextX = pts.length ? Math.min(...pts.filter(p => p.x > data.x).map(p => p.x), Infinity) : null;
  const minX = prevX === null || prevX === -Infinity ? 1 : Math.round(prevX) + 1;
  const maxX = nextX === null || nextX === Infinity ? 999 : Math.round(nextX) - 1;
  if (minX > maxX) { toast('该处插不进关键帧（相邻关键帧太近）'); return; }
  const nx = Math.min(maxX, Math.max(minX, Math.round(data.x)));
  pts.push({ x: nx, y: roundY(state.selected, sampleCurve(editCurve(), nx)) });
  pts.sort((a, b) => a.x - b.x);
  renderAfterEdit();
}

function deletePoint(i: number): void {
  const pts = editCurve().points;
  if (pts.length <= 1) { toast('至少保留一个关键帧'); return; }
  pts.splice(i, 1);
  renderAfterEdit();
}

function renderAfterEdit(): void {
  state.dirty = true;
  renderList();
  renderControls();
  renderTable();
  renderValidation();
  renderStatus();
  updatePlot();
  updateReadout();
}

function markDirty(): void {
  state.dirty = true;
  renderStatus();
}

// ---------- 侧栏 / 控件 / 表格 / 校验 ----------
function renderList(): void {
  const nav = $('curve-list');
  nav.textContent = '';
  $('curve-title').textContent = `${CURVE_LABELS[state.selected]} · ${state.selected}`;
  for (const id of CURVE_IDS) {
    const item = document.createElement('div');
    item.className = 'curve-item' + (id === state.selected ? ' active' : '') + (state.present[id] ? '' : ' missing');
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = CURVE_LABELS[id];
    const sub = document.createElement('div');
    sub.className = 'sub';
    const detail = state.present[id]
      ? `${state.curves[id]!.points.length} 关键帧 · ${state.curves[id]!.interp === 'linear' ? '线性' : '平滑'}`
      : '未在文件中（内置默认）';
    sub.textContent = `${id} · ${detail}`;
    item.append(name, sub);
    item.addEventListener('click', () => { state.selected = id; renderAll(); });
    nav.appendChild(item);
  }
}

function renderControls(): void {
  const box = $('interp-radios');
  box.textContent = '';
  const curve = editCurve();
  for (const value of ['linear', 'smooth'] as Interp[]) {
    const label = document.createElement('label');
    label.style.marginRight = '10px';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'interp';
    radio.value = value;
    radio.checked = curve.interp === value;
    radio.disabled = !editable();
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      editCurve().interp = value;
      renderAfterEdit();
      renderList();
    });
    label.append(radio, document.createTextNode(value === 'linear' ? '线性' : '平滑'));
    box.appendChild(label);
  }
  const viewInput = $<HTMLInputElement>('view-max');
  viewInput.value = String(state.viewMax);
  viewInput.min = String(Math.max(1, ...editCurve().points.map(p => p.x)));
  viewInput.disabled = !editable();
  viewInput.onchange = () => {
    const v = Math.round(Number(viewInput.value));
    const minX = Math.max(1, ...editCurve().points.map(p => p.x));
    if (!Number.isFinite(v) || v < minX || v > 999) { toast(`视图范围需在 ${minX}~999`); viewInput.value = String(state.viewMax); return; }
    state.viewMax = v;
    updatePlot();
  };
}

function renderTable(): void {
  const table = $('points-table');
  table.textContent = '';
  if (!editable()) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td>（未在文件中定义，只读预览内置默认）</td>';
    table.appendChild(tr);
    return;
  }
  const pts = editCurve().points;
  const head = document.createElement('tr');
  head.innerHTML = '<th>#</th><th>x（层）</th><th>y（值）</th><th>操作</th>';
  table.appendChild(head);
  pts.forEach((p, i) => {
    const tr = document.createElement('tr');
    const tdIdx = document.createElement('td');
    tdIdx.textContent = String(i + 1);
    const tdX = document.createElement('td');
    const tdY = document.createElement('td');
    const tdOp = document.createElement('td');
    const inputX = document.createElement('input');
    const inputY = document.createElement('input');
    inputX.type = 'number'; inputX.step = '1'; inputX.value = String(p.x);
    inputY.type = 'number'; inputY.step = RAW_VALUE_CURVES.has(state.selected) ? '0.01' : '1'; inputY.value = String(p.y);
    inputX.addEventListener('change', () => {
      const raw = inputX.value.trim();
      const v = raw === '' ? NaN : Math.round(Number(raw));
      if (!Number.isFinite(v)) { toast('x 需是整数'); inputX.value = String(p.x); return; }
      pts[i].x = v;
      pts.sort((a, b) => a.x - b.x);
      renderAfterEdit();
      renderControls();
    });
    inputY.addEventListener('change', () => {
      const raw = inputY.value.trim();
      const v = raw === '' ? NaN : Number(raw);
      if (!Number.isFinite(v)) { toast('y 需是数字'); inputY.value = String(p.y); return; }
      pts[i].y = v;
      renderAfterEdit();
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = '删除';
    del.addEventListener('click', () => deletePoint(i));
    tdX.appendChild(inputX);
    tdY.appendChild(inputY);
    tdOp.appendChild(del);
    tr.append(tdIdx, tdX, tdY, tdOp);
    table.appendChild(tr);
  });
}

function renderValidation(): void {
  const panel = $('validation-panel');
  panel.textContent = '';
  panel.classList.remove('hidden');
  const errors = currentErrors();
  if (state.fileUnknownKeys.length) {
    const warn = document.createElement('div');
    warn.className = 'warn';
    warn.textContent = `文件里存在未知键：${state.fileUnknownKeys.join('、')}（保存时将被忽略）`;
    panel.appendChild(warn);
  }
  for (const id of Object.keys(state.fileReasons) as CurveId[]) {
    const warn = document.createElement('div');
    warn.className = 'warn';
    warn.textContent = `文件中「${CURVE_LABELS[id]}」非法：${state.fileReasons[id]}（编辑器已载入内置默认，保存即修复）`;
    panel.appendChild(warn);
  }
  if (errors.length) {
    for (const e of errors) {
      const div = document.createElement('div');
      div.className = 'err';
      div.textContent = `${CURVE_LABELS[e.id]}：${e.reason}`;
      panel.appendChild(div);
    }
  } else if (!panel.childNodes.length) {
    panel.appendChild(Object.assign(document.createElement('div'), { className: 'ok-msg', textContent: '校验通过 ✓' }));
  }
  $<HTMLButtonElement>('btn-save').disabled = errors.length > 0 || !Object.keys(buildPayload()).length;
}

function renderStatus(): void {
  const el = $('status');
  el.textContent = state.dirty ? '● 有未保存更改' : '已保存';
  el.className = 'status ' + (state.dirty ? 'dirty' : 'ok');
}

function updateReadout(): void {
  const slider = $<HTMLInputElement>('layer-slider');
  const layer = Math.round(Number(slider.value));
  $('readout').textContent = readoutText(layer);
  setCross(layer);
}

function readoutText(layer: number): string {
  const sampled = sampleCurve(editCurve(), layer);
  const raw = RAW_VALUE_CURVES.has(state.selected);
  const value = raw ? roundY(state.selected, sampled) : Math.round(sampled);
  return `第 ${layer} 层 → ${raw ? String(value) : value}`;
}

// ---------- 顶栏动作 ----------
async function save(): Promise<void> {
  const errors = currentErrors();
  if (errors.length) { toast('校验未通过，已阻止保存'); return; }
  const text = formatCurvesJson(buildPayload());
  try {
    const res = await fetch('/__write_curves', { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.dirty = false;
    state.fileReasons = {};
    state.fileUnknownKeys = [];
    renderValidation();
    renderStatus();
    toast('已保存 ✓ 游戏页会自动刷新生效');
  } catch (err) {
    toast(`保存失败（写回接口仅 npm run dev 提供）：${String(err)}`);
  }
}

async function copyJson(): Promise<void> {
  const text = formatCurvesJson(buildPayload());
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制 JSON 到剪贴板');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('已复制 JSON（降级方式）');
  }
}

async function reload(): Promise<void> {
  if (state.dirty && !window.confirm('有未保存更改，放弃并重新加载？')) return;
  try {
    await loadFile();
    renderAll();
    toast('已重新加载数据文件');
  } catch (err) {
    toast(`重新加载失败：${String(err)}`);
  }
}

let toastTimer = 0;
function toast(msg: string): void {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add('hidden'), 2600);
}

// ---------- 装配 ----------
function renderAll(): void {
  renderList();
  renderControls();
  rebuildPlot();
  renderTable();
  renderValidation();
  renderStatus();
  updateReadout();
}

async function main(): Promise<void> {
  $<HTMLButtonElement>('btn-save').addEventListener('click', () => void save());
  $<HTMLButtonElement>('btn-copy').addEventListener('click', () => void copyJson());
  $<HTMLButtonElement>('btn-reload').addEventListener('click', () => void reload());
  $<HTMLInputElement>('layer-slider').addEventListener('input', updateReadout);
  try {
    await loadFile();
    renderAll();
  } catch (err) {
    $('status').textContent = `加载失败：${String(err)}`;
    $('status').className = 'status dirty';
  }
}

void main();
