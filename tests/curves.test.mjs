import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sampleCurve, CURVES, techMaxForLayer, dropTierForLayer,
  enemyCountForLayer, partBaseForLayer, CURVE_IDS,
} from '../src/curves.ts';

const lerpLinear = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

test('sampleCurve：linear 在两点间线性插值', () => {
  const curve = { interp: 'linear', points: [{ x: 0, y: 0 }, { x: 10, y: 100 }] };
  assert.equal(sampleCurve(curve, 0), 0);
  assert.equal(sampleCurve(curve, 5), 50);
  assert.equal(sampleCurve(curve, 10), 100);
  assert.equal(sampleCurve(curve, 2.5), 25);
});

test('sampleCurve：smooth 用 smoothstep，中点仍为中点但两端更平缓', () => {
  const curve = { interp: 'smooth', points: [{ x: 0, y: 0 }, { x: 10, y: 100 }] };
  assert.equal(sampleCurve(curve, 5), 50);
  const at2 = sampleCurve(curve, 2);
  const linearAt2 = lerpLinear(0, 100, 0.2);
  assert.ok(at2 < linearAt2, `smoothstep 在 t=0.2 处应低于线性：${at2} < ${linearAt2}`);
  assert.ok(Math.abs(at2 - 100 * smooth(0.2)) < 1e-9);
});

test('sampleCurve：两端夹取到首末关键帧值', () => {
  const curve = { interp: 'linear', points: [{ x: 1, y: 20 }, { x: 3, y: 60 }] };
  assert.equal(sampleCurve(curve, -100), 20);
  assert.equal(sampleCurve(curve, 0), 20);
  assert.equal(sampleCurve(curve, 1), 20);
  assert.equal(sampleCurve(curve, 3), 60);
  assert.equal(sampleCurve(curve, 999), 60);
});

test('sampleCurve：空曲线返回 0，单点曲线返回该点值', () => {
  assert.equal(sampleCurve({ interp: 'linear', points: [] }, 5), 0);
  assert.equal(sampleCurve({ interp: 'linear', points: [{ x: 3, y: 42 }] }, 1), 42);
});

test('sampleCurve：多关键帧逐段插值', () => {
  const curve = {
    interp: 'linear',
    points: [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 30 }],
  };
  assert.equal(sampleCurve(curve, 5), 5);
  assert.equal(sampleCurve(curve, 15), 20);
  assert.equal(sampleCurve(curve, 10), 10);
});

test('四条曲线注册齐全，ID 与注册表一一对应', () => {
  assert.deepEqual([...CURVE_IDS].sort(), ['dropTier', 'enemyCount', 'partBase', 'techMax']);
  for (const id of CURVE_IDS) {
    assert.ok(CURVES[id] && Array.isArray(CURVES[id].points), `曲线 ${id} 已注册`);
  }
});

test('techMaxForLayer：全层与旧公式 20+(clamp(layer,1,3)-1)*20 一致', () => {
  const oldTech = layer => 20 + (Math.max(1, Math.min(3, layer)) - 1) * 20;
  for (let layer = 0; layer <= 999; layer++) {
    assert.equal(techMaxForLayer(layer), oldTech(layer), `第 ${layer} 层技力上限应一致`);
  }
});

test('dropTierForLayer：全层与旧公式 clamp(layer-1,0,2) 一致', () => {
  const oldTier = layer => Math.max(0, Math.min(2, layer - 1));
  for (let layer = 0; layer <= 999; layer++) {
    assert.equal(dropTierForLayer(layer), oldTier(layer), `第 ${layer} 层掉落档位应一致`);
  }
});

test('enemyCountForLayer：全层与旧公式 5+layer*2 一致', () => {
  for (let layer = 1; layer <= 999; layer++) {
    assert.equal(enemyCountForLayer(layer), 5 + layer * 2, `第 ${layer} 层敌人数应一致`);
  }
});

test('partBaseForLayer：全层与旧公式 3+layer*2 一致', () => {
  for (let layer = 1; layer <= 999; layer++) {
    assert.equal(partBaseForLayer(layer), 3 + layer * 2, `第 ${layer} 层部件基础值应一致`);
  }
});

test('技力上限不再受 60 封顶约束前，曲线端点仍可平滑外推（为后续调曲线留口）', () => {
  const extended = { interp: 'smooth', points: [{ x: 1, y: 20 }, { x: 3, y: 60 }, { x: 20, y: 400 }] };
  assert.ok(sampleCurve(extended, 10) > sampleCurve(extended, 5));
  assert.ok(sampleCurve(extended, 25) === 400);
});
