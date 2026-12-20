import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sampleCurve, CURVES, techMaxForLayer, dropTierForLayer,
  enemyCountForLayer, partBaseForLayer, enemyHpForLayer, enemyDamageForLayer, enemySpeedForLayer, CURVE_IDS,
  parseCurveOverrides, applyCurveOverrides, resetCurveOverrides, getActiveCurves,
  validateCurveOverrides,
} from '../src/curves.ts';

const lerpLinear = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

const ACCESSORS = {
  techMax: techMaxForLayer,
  dropTier: dropTierForLayer,
  enemyCount: enemyCountForLayer,
  partBase: partBaseForLayer,
  enemyHp: enemyHpForLayer,
  enemyDamage: enemyDamageForLayer,
  enemySpeed: enemySpeedForLayer,
};
const RAW_ACCESSORS = new Set(['enemyHp', 'enemyDamage', 'enemySpeed']);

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

test('七条曲线注册齐全，ID 与注册表一一对应', () => {
  assert.deepEqual([...CURVE_IDS].sort(), [
    'dropTier', 'enemyCount', 'enemyDamage', 'enemyHp', 'enemySpeed', 'partBase', 'techMax',
  ]);
  for (const id of CURVE_IDS) {
    assert.ok(CURVES[id] && Array.isArray(CURVES[id].points), `曲线 ${id} 已注册`);
  }
});

test('数据文件加载生效：无未知 id，accessor 全层采样自生效曲线', () => {
  const json = JSON.parse(readFileSync(new URL('../src/data/curves.json', import.meta.url), 'utf8'));
  for (const key of Object.keys(json)) {
    assert.ok(CURVE_IDS.includes(key), `数据文件里的曲线 ${key} 必须是已知 id（防拼写错误）`);
  }
  const parsed = parseCurveOverrides(json);
  for (const id of CURVE_IDS) {
    if (json[id] !== undefined) {
      assert.ok(parsed[id], `文件曲线 ${id} 应通过校验`);
      assert.deepEqual(getActiveCurves()[id], parsed[id], `生效曲线 ${id} 应来自数据文件`);
    }
  }
  for (let layer = 1; layer <= 999; layer++) {
    for (const id of CURVE_IDS) {
      const src = json[id] !== undefined ? parsed[id] : CURVES[id]; // 文件没写的曲线回退内置默认
      const sampled = sampleCurve(src, layer);
      const expected = RAW_ACCESSORS.has(id) ? sampled : Math.round(sampled);
      assert.equal(ACCESSORS[id](layer), expected, `第 ${layer} 层 ${id} 应采样自生效曲线`);
    }
  }
});

test('applyCurveOverrides：覆盖生效、其余曲线不受影响、reset 恢复加载态', () => {
  const baseline = getActiveCurves().techMax;
  try {
    applyCurveOverrides({
      techMax: { interp: 'linear', points: [{ x: 1, y: 10 }, { x: 11, y: 110 }] },
    });
    assert.equal(techMaxForLayer(1), 10);
    assert.equal(techMaxForLayer(11), 110);
    assert.equal(techMaxForLayer(6), 60);
    for (const id of ['dropTier', 'enemyCount', 'partBase']) {
      assert.equal(ACCESSORS[id](3), Math.round(sampleCurve(getActiveCurves()[id], 3)), `未覆盖的 ${id} 不受影响`);
    }
  } finally {
    resetCurveOverrides();
  }
  assert.deepEqual(getActiveCurves().techMax, baseline, 'reset 后回到加载态');
  assert.equal(techMaxForLayer(1), Math.round(sampleCurve(baseline, 1)));
});

test('parseCurveOverrides：非法条目逐条跳过，不抛异常', () => {
  const bad = {
    foo: { interp: 'linear', points: [{ x: 1, y: 1 }] },                        // 未知 id：忽略
    techMax: { interp: 'cubic', points: [{ x: 1, y: 1 }] },                     // 坏 interp
    dropTier: { interp: 'linear', points: [] },                                 // 空 points
    enemyCount: { interp: 'linear', points: [{ x: 2, y: 5 }, { x: 2, y: 9 }] }, // x 相同
    partBase: { interp: 'linear', points: [{ x: 3, y: 5 }, { x: 1, y: 9 }] },   // x 倒退
  };
  assert.deepEqual(parseCurveOverrides(bad), {});
  assert.deepEqual(parseCurveOverrides({ techMax: { interp: 'linear', points: [{ x: 1, y: NaN }] } }), {});
  assert.deepEqual(parseCurveOverrides({ techMax: { interp: 'linear', points: [{ x: 1, y: Infinity }] } }), {});
  assert.deepEqual(parseCurveOverrides({ techMax: { interp: 'linear', points: [{ x: 1, y: '20' }] } }), {});
  assert.deepEqual(parseCurveOverrides({ techMax: { interp: 'linear', points: [null] } }), {});
  assert.deepEqual(parseCurveOverrides({ techMax: null }), {});
  assert.deepEqual(parseCurveOverrides(null), {});
  assert.deepEqual(parseCurveOverrides(42), {});
});

test('parseCurveOverrides：合法条目整条收录，与原始数据解耦', () => {
  const raw = { techMax: { interp: 'smooth', points: [{ x: 0, y: 0 }, { x: 10, y: 100 }] } };
  const parsed = parseCurveOverrides(raw);
  assert.ok(parsed.techMax);
  raw.techMax.points[0].y = 5;
  assert.equal(parsed.techMax.points[0].y, 0, '已解析曲线不受原始对象后续修改影响');
  assert.equal(sampleCurve(parsed.techMax, 5), 50); // smooth 中点仍为中点
});

test('validateCurveOverrides：合法条目 ok 且返回拷贝曲线', () => {
  const raw = {
    techMax: { interp: 'smooth', points: [{ x: 1, y: 20 }, { x: 3, y: 60 }] },
    dropTier: { interp: 'linear', points: [{ x: 1, y: 0 }] },
  };
  const v = validateCurveOverrides(raw);
  assert.ok(v.entries.techMax.ok);
  assert.deepEqual(v.entries.techMax.curve, raw.techMax);
  assert.ok(v.entries.dropTier.ok);
  assert.equal(v.entries.enemyCount, undefined, '文件没写的曲线不产出条目');
  assert.deepEqual(v.unknownKeys, []);
});

test('validateCurveOverrides：非法条目给出中文 reason', () => {
  const cases = [
    [{ techMax: 42 }, '条目不是对象'],
    [{ techMax: null }, '条目不是对象'],
    [{ techMax: { interp: 'cubic', points: [{ x: 1, y: 1 }] } }, 'interp 必须是 linear 或 smooth'],
    [{ techMax: { interp: 'linear', points: [] } }, 'points 必须是非空数组'],
    [{ techMax: { interp: 'linear', points: [{ x: 1, y: NaN }] } }, '关键帧 x/y 必须是有限数字'],
    [{ techMax: { interp: 'linear', points: [{ x: 1, y: Infinity }] } }, '关键帧 x/y 必须是有限数字'],
    [{ techMax: { interp: 'linear', points: [{ x: 1, y: '20' }] } }, '关键帧 x/y 必须是有限数字'],
    [{ techMax: { interp: 'linear', points: [null] } }, '关键帧必须形如 { x, y }'],
    [{ techMax: { interp: 'linear', points: [{ x: 2, y: 1 }, { x: 2, y: 2 }] } }, '关键帧 x 必须严格递增'],
    [{ techMax: { interp: 'linear', points: [{ x: 3, y: 1 }, { x: 1, y: 2 }] } }, '关键帧 x 必须严格递增'],
  ];
  for (const [raw, expected] of cases) {
    const v = validateCurveOverrides(raw);
    assert.ok(v.entries.techMax && !v.entries.techMax.ok, `${JSON.stringify(raw)} 应校验失败`);
    assert.ok(v.entries.techMax.reason.includes(expected), `reason 应包含「${expected}」，实际「${v.entries.techMax.reason}」`);
  }
});

test('validateCurveOverrides：未知 id 收进 unknownKeys，文件缺失条目不产出', () => {
  const raw = {
    techMx: { interp: 'linear', points: [{ x: 1, y: 1 }] }, // 拼写错误
    partBase: { interp: 'linear', points: [{ x: 1, y: 5 }, { x: 9, y: 21 }] },
  };
  const v = validateCurveOverrides(raw);
  assert.deepEqual(v.unknownKeys, ['techMx']);
  assert.ok(v.entries.partBase.ok);
  assert.equal(v.entries.techMax, undefined);
  assert.deepEqual(validateCurveOverrides(null), { entries: {}, unknownKeys: [] });
  assert.deepEqual(validateCurveOverrides('nope'), { entries: {}, unknownKeys: [] });
});

test('技力上限曲线端点仍可平滑外推（为后续调曲线留口）', () => {
  const extended = { interp: 'smooth', points: [{ x: 1, y: 20 }, { x: 3, y: 60 }, { x: 20, y: 400 }] };
  assert.ok(sampleCurve(extended, 10) > sampleCurve(extended, 5));
  assert.ok(sampleCurve(extended, 25) === 400);
});
