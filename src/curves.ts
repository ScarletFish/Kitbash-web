// 成长数值曲线：关键帧采样器 + 随层数变化的曲线注册，纯 TypeScript 零引擎依赖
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

export const CURVES = {
  techMax: {
    interp: 'linear',
    points: [{ x: 1, y: 20 }, { x: 2, y: 40 }, { x: 3, y: 60 }],
  },
  dropTier: {
    interp: 'linear',
    points: [{ x: 1, y: 0 }, { x: 2, y: 1 }, { x: 3, y: 2 }],
  },
  enemyCount: {
    interp: 'linear',
    points: [{ x: 1, y: 7 }, { x: 999, y: 2003 }],
  },
  partBase: {
    interp: 'linear',
    points: [{ x: 1, y: 5 }, { x: 999, y: 2001 }],
  },
} as const satisfies Record<string, Curve>;

export function techMaxForLayer(layer: number): number {
  return Math.round(sampleCurve(CURVES.techMax, layer));
}

export function dropTierForLayer(layer: number): number {
  return Math.round(sampleCurve(CURVES.dropTier, layer));
}

export function enemyCountForLayer(layer: number): number {
  return Math.round(sampleCurve(CURVES.enemyCount, layer));
}

export function partBaseForLayer(layer: number): number {
  return Math.round(sampleCurve(CURVES.partBase, layer));
}

export const CURVE_IDS = ['techMax', 'dropTier', 'enemyCount', 'partBase'] as const;
export type CurveId = (typeof CURVE_IDS)[number];
