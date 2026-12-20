// 成长数值曲线：关键帧采样器 + 随层数变化的曲线注册，纯 TypeScript 零引擎依赖
// 曲线数值来自 src/data/curves.json（调参文件），条目非法或缺失时整条回退到内置默认 CURVES
import curvesData from './data/curves.json';

export type Interp = 'linear' | 'smooth';

export interface CurvePoint {
  x: number;
  y: number;
}

export interface Curve {
  readonly points: readonly CurvePoint[];
  readonly interp: Interp;
}

export function sampleCurve(curve: Curve, layer: number): number {
  const pts = curve.points;
  if (pts.length === 0) return 0;
  if (pts.length === 1) return pts[0].y;
  if (layer <= pts[0].x) return pts[0].y;

  const last = pts[pts.length - 1];
  if (layer >= last.x) return last.y;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (layer >= a.x && layer <= b.x) {
      let t = b.x === a.x ? 0 : (layer - a.x) / (b.x - a.x);
      if (curve.interp === 'smooth') t = t * t * (3 - 2 * t);
      return a.y + (b.y - a.y) * t;
    }
  }
  return last.y;
}

// ---------- 内置默认（数据文件非法/缺失时的回退基线） ----------
export const CURVES = {
  techMax: {
    interp: 'linear',
    points: [{ x: 1, y: 20 }, { x: 2, y: 40 }, { x: 3, y: 60 }, { x: 100, y: 60 }],
  },
  dropTier: {
    interp: 'linear',
    points: [{ x: 1, y: 0 }, { x: 2, y: 1 }, { x: 3, y: 2 }, { x: 100, y: 2 }],
  },
  enemyCount: {
    interp: 'smooth',
    points: [{ x: 1, y: 7 }, { x: 10, y: 16 }, { x: 25, y: 30 }, { x: 50, y: 48 }, { x: 75, y: 62 }, { x: 100, y: 70 }],
  },
  partBase: {
    interp: 'linear',
    points: [{ x: 1, y: 5 }, { x: 100, y: 203 }],
  },
  enemyHp: {
    interp: 'smooth',
    points: [{ x: 1, y: 1 }, { x: 10, y: 3.5 }, { x: 25, y: 9 }, { x: 50, y: 22 }, { x: 75, y: 32 }, { x: 100, y: 42 }],
  },
  enemyDamage: {
    interp: 'smooth',
    points: [{ x: 1, y: 1 }, { x: 10, y: 1.6 }, { x: 25, y: 3 }, { x: 50, y: 6 }, { x: 75, y: 8.5 }, { x: 100, y: 10 }],
  },
  enemySpeed: {
    interp: 'smooth',
    points: [{ x: 1, y: 1 }, { x: 10, y: 1.06 }, { x: 25, y: 1.12 }, { x: 50, y: 1.2 }, { x: 75, y: 1.28 }, { x: 100, y: 1.35 }],
  },
} as const satisfies Record<string, Curve>;

export const CURVE_IDS = ['techMax', 'dropTier', 'enemyCount', 'partBase', 'enemyHp', 'enemyDamage', 'enemySpeed'] as const;
export type CurveId = (typeof CURVE_IDS)[number];

// ---------- 生效曲线注册表 ----------
// 数据文件在模块加载时经 parseCurveOverrides → applyCurveOverrides 生效；
// 运行时编辑器 / 测试可随时覆盖，resetCurveOverrides 回到「内置默认 + 数据文件」的加载态
type CurveRegistry = Record<CurveId, Curve>;

let active: CurveRegistry = { ...CURVES };
let fileOverrides: Partial<Record<CurveId, Curve>> = {};

export function getActiveCurves(): CurveRegistry {
  return { ...active };
}

export function applyCurveOverrides(overrides: Partial<Record<CurveId, Curve>>): void {
  for (const id of CURVE_IDS) {
    const curve = overrides[id];
    if (curve) active[id] = curve;
  }
}

export function resetCurveOverrides(): void {
  for (const id of CURVE_IDS) active[id] = CURVES[id];
  applyCurveOverrides(fileOverrides);
}

// ---------- 外部曲线数据校验（照 save.ts 的 type-guard 模式） ----------
// 带原因的逐条校验：编辑器直接展示 reason；parseCurveOverrides 按结果收录/跳过，绝不抛异常
export type CurveEntryResult = { ok: true; curve: Curve } | { ok: false; reason: string };

export interface CurveValidation {
  entries: Partial<Record<CurveId, CurveEntryResult>>;
  unknownKeys: string[];
}

export function validateCurveOverrides(raw: unknown): CurveValidation {
  const entries: Partial<Record<CurveId, CurveEntryResult>> = {};
  const empty: CurveValidation = { entries, unknownKeys: [] };
  if (raw == null || typeof raw !== 'object') return empty;
  const record = raw as Record<string, unknown>;
  const unknownKeys = Object.keys(record).filter(key => !(CURVE_IDS as readonly string[]).includes(key));
  for (const id of CURVE_IDS) {
    if (record[id] === undefined) continue; // 数据文件没写的曲线走内置默认
    entries[id] = validateCurveEntry(record[id]);
  }
  return { entries, unknownKeys };
}

function validateCurveEntry(raw: unknown): CurveEntryResult {
  if (raw == null || typeof raw !== 'object') return { ok: false, reason: '条目不是对象' };
  const entry = raw as Record<string, unknown>;
  if (entry.interp !== 'linear' && entry.interp !== 'smooth') {
    return { ok: false, reason: 'interp 必须是 linear 或 smooth' };
  }
  if (!Array.isArray(entry.points) || entry.points.length === 0) {
    return { ok: false, reason: 'points 必须是非空数组' };
  }
  const pts: CurvePoint[] = [];
  let prevX = -Infinity;
  for (const p of entry.points) {
    if (p == null || typeof p !== 'object') return { ok: false, reason: '关键帧必须形如 { x, y }' };
    const { x, y } = p as Record<string, unknown>;
    if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
      return { ok: false, reason: `关键帧 x/y 必须是有限数字（收到 x=${String(x)}, y=${String(y)}）` };
    }
    if (x <= prevX) return { ok: false, reason: `关键帧 x 必须严格递增（${x} 未大于上一帧 ${prevX}）` }; // 采样器按 x 严格递增逐段查找
    prevX = x;
    pts.push({ x, y });
  }
  return { ok: true, curve: { interp: entry.interp, points: pts } };
}

// 合法条目整条收录并拷贝、与原始数据解耦；非法条目整条跳过（该曲线回退默认）
export function parseCurveOverrides(raw: unknown): Partial<Record<CurveId, Curve>> {
  const out: Partial<Record<CurveId, Curve>> = {};
  const { entries } = validateCurveOverrides(raw);
  for (const id of CURVE_IDS) {
    const result = entries[id];
    if (!result) continue;
    if (result.ok) out[id] = result.curve;
    else curvesLog('override skipped:', id, `（${result.reason}，回退内置默认）`);
  }
  return out;
}

const CURVES_LOG = typeof import.meta.env !== 'undefined' && import.meta.env.DEV;
const curvesLog = (...args: unknown[]) => { if (CURVES_LOG) console.log('[curves]', ...args); };

// ---------- 随层数取值（全部消费点只走这些包装） ----------
export function techMaxForLayer(layer: number): number {
  return Math.round(sampleCurve(active.techMax, layer));
}

export function dropTierForLayer(layer: number): number {
  return Math.round(sampleCurve(active.dropTier, layer));
}

export function enemyCountForLayer(layer: number): number {
  return Math.round(sampleCurve(active.enemyCount, layer));
}

export function partBaseForLayer(layer: number): number {
  return Math.round(sampleCurve(active.partBase, layer));
}

export function enemyHpForLayer(layer: number): number {
  return sampleCurve(active.enemyHp, layer);
}

export function enemyDamageForLayer(layer: number): number {
  return sampleCurve(active.enemyDamage, layer);
}

export function enemySpeedForLayer(layer: number): number {
  return sampleCurve(active.enemySpeed, layer);
}

// ---------- 启动：应用数据文件覆盖 ----------
fileOverrides = parseCurveOverrides(curvesData);
applyCurveOverrides(fileOverrides);
if (CURVES_LOG) curvesLog('overrides applied:', Object.keys(fileOverrides).join(', ') || 'none');
