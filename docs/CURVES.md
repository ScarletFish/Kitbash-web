# Kitbash-Web 成长曲线设计

> 最后更新：2026-12-20（100 层定稿曲线 + Boss 层小怪减量）

## 1. 系统定位

难度 / 成长数值全部走关键帧曲线：随层数（1~100，层号连续采样、两端夹取）取值，调曲线不改代码。100 层是设计终点，100 层之后所有曲线夹取到终点值。曲线本体是「关键帧点列 + 插值模式」，数据放在可编辑的 JSON 文件里，非法或缺失的条目回退到内置默认。

游戏难度逐层递进：清完一层敌人走传送门进下一层。敌人血量 / 伤害 / 速度以 `config.ts` 的静态值为第 1 层基准，再乘随层变化的倍率曲线；敌人数、掉落档位、商店词条基础值也各自走曲线。Boss 与小怪共用同一组倍率；Boss 层的普通小怪数量单独按 60% 生成，最后一只才是 Boss。

## 2. 曲线清单

| id | 编辑器显示名 | 含义 | 消费点 | 当前形状 |
|---|---|---|---|---|
| `techMax` | 技力上限 | 玩家技力上限 | `gameState`（玩家 `_maxEnergy`，经 `skills.ts` 再导出） | 线性 20/40/46/60（1/33/70/100 层） |
| `dropTier` | 掉落档位 | 掉落品质档位 | `catalog.ts`（`rollStatValue` 词条值档、`rollSocketCount` 槽数概率行） | 线性 0/1/1/2（1/9/40/100 层） |
| `enemyCount` | 每层敌人数 | 每层生成敌人数（Boss 层再乘 60%） | `enemyCountForWave` → `GameScene` | 平滑 7/16/30/48/62/70（1/10/25/50/75/100 层） |
| `partBase` | 部件基础词条 | 商店部件词条基础值 | `shop.ts`（`statBase`，叠加随机后成词条值） | 5 起，线性到 100 层 203 |
| `enemyHp` | 敌人血量倍率 | 敌人血量乘数 | `enemyStatsForLayer`（`Enemy` 构造时结算） | 平滑 1/3.5/9/22/32/42（1/10/25/50/75/100 层） |
| `enemyDamage` | 敌人伤害倍率 | 敌人伤害乘数 | `enemyStatsForLayer`（`Enemy` 构造时结算） | 平滑 1/1.6/3/6/8.5/10（1/10/25/50/75/100 层） |
| `enemySpeed` | 敌人速度倍率 | 敌人移动速度乘数 | `enemyStatsForLayer`（`Enemy.update` 用结算速度） | 平滑 1/1.06/1.12/1.2/1.28/1.35（1/10/25/50/75/100 层） |

采样规则：`sampleCurve` 在相邻关键帧间线性插值（`interp: 'smooth'` 时用 smoothstep 缓动），层号小于首帧或大于末帧时夹取到端点值。前四条整数曲线的 `xxxForLayer` 包装四舍五入；三条倍率曲线保留两位小数，`enemyStatsForLayer` 再把最终血量/伤害取整、速度保留两位小数。

### 设计目标与节奏

| 阶段 | 层数 | 体验目标 |
|---|---|---|
| 教学期 | 1~10 | 7→16 只，敌人脆、伤害低，熟悉招式与移动 |
| 成长期 | 11~40 | 敌人数与血量同步爬升，玩家凑套装、镶宝石 |
| 压力期 | 41~70 | 防御约在 45 层触顶 90%，伤害曲线开始真正生效，靠走位与清场效率 |
| 终局期 | 71~100 | 62→70 只 + 每 3 层 Boss；小怪稳定 3~4 下击杀，Boss 约 8400 血 |

关键对齐点：100 层玩家攻击约 208（部件基础值 203 + 基础 5），小怪血量 20×42=840，正好 4 下普通攻击；玩家最大生命约 223，Boss 单次伤害 90，防御触顶后实际扣 9，约 25 次击杀玩家。Boss 层小怪按 60% 生成，避免终局出现 69 小怪 + Boss 的拖沓波次。

## 3. 可编辑数据文件（调参指南）

数据文件：`src/data/curves.json`。schema：

```json
{
  "techMax": {
    "interp": "linear",
    "points": [{ "x": 1, "y": 20 }, { "x": 2, "y": 40 }]
  }
}
```

- `interp`：`'linear'`（线性）或 `'smooth'`（smoothstep 缓动，段首尾更平）
- `points`：关键帧数组，`x` 为层号（须严格递增），`y` 为取值；可为小数

校验与回退（照 `save.ts` 的 type-guard 模式，绝不抛异常）：

| 情况 | 行为 |
|---|---|
| 文件里没写的曲线 | 走内置默认（`curves.ts` 的 `CURVES`） |
| 未知 id（拼写错误） | 忽略该条目 |
| interp 非法 / points 空 / x 非有限数 / y 非有限数 / x 非严格递增 | 整条跳过，该曲线回退内置默认，DEV 控制台告警 `[curves] override skipped` |

调参方式：改文件保存 → vite dev 自动刷新页面 → 重进对局生效（构建版需重新 `npm run build`）。测试锚定的是「accessor 与生效曲线一致」，改数据不破坏测试。

**调参边界**：`dropTier` 是 `TIER_PROBS` / `SOCKET_PROBS`（均 3 行）的行索引，**只允许 0~2**，超出会越界；要放开档位需先扩表。`techMax` 超过 60 会突破现有技力 UI 与存档假设，放量时注意联动。三条敌人倍率曲线若放量过猛，可能出现高层一击秒玩家或敌人过肉，建议配合 `enemyCount` 一起调。

## 4. 可视化编辑器

`npm run dev` 或双击 `start.bat` 后打开 [http://localhost:5173/editors/curves.html](/editors/curves.html)（仅 dev server 提供，构建 / preview 无此页）。

| 操作 | 方式 |
|---|---|
| 选曲线 | 左侧列表显示中文名，英文 id 作副标题；文件里没有的曲线灰显，只读预览内置默认 |
| 图表标题 | 图面上方显示当前曲线的中文名与英文 id |
| 调关键帧 | 拖圆点改 x/y（x 吸附整数且夹在相邻帧之间，末帧拖出视图自动扩展；倍率曲线 y 保留两位小数） |
| 插入 | 双击图面，y 取该处采样值 |
| 删除 | 右键圆点或表格行「删除」 |
| 精确编辑 | 关键帧表格 x/y 数字输入框；插值 linear/smooth 单选；视图范围默认 100 层，可放大到 999 看夹取段 |
| 读数 | 层号滑杆 1~100 或悬停图面；整数曲线显示四舍五入值，倍率曲线显示两位小数 |
| 保存 | 校验（复用 `validateCurveOverrides`）通过后 POST 写回 `src/data/curves.json`，保持原文件排版；游戏页开着时 vite 自动刷新即刻生效 |
| 兜底 | 「复制 JSON」手动粘贴进文件；「重新加载」丢弃未保存更改重读文件 |

编辑器额外拦截两类会写出坏数据的操作：`dropTier` 关键帧取整后超出 `0~2`（概率表越界）时禁止保存；每条曲线至少保留一个关键帧。

写回接口是 `vite.config.ts` 里的 dev-only 中间件 `POST /__write_curves`（仅 JSON.parse 健全性检查，正式校验在编辑器端复用游戏同一套代码）。文件中已有非法条目时，编辑器载入内置默认供修复，保存即修复。

## 5. 代码落点

`src/curves.ts`（纯 TypeScript 零引擎依赖）：

| 导出 | 职责 |
|---|---|
| `sampleCurve(curve, layer)` | 关键帧采样器（夹取端点，空曲线返回 0） |
| `CURVES` / `CURVE_IDS` | 内置默认曲线（回退基线）与 id 列表 |
| `parseCurveOverrides(raw)` | 校验外部数据 → 合法条目拷贝收录，非法条目跳过 |
| `validateCurveOverrides(raw)` | 逐条校验并给出中文原因 + 未知键列表（编辑器展示用） |
| `applyCurveOverrides(overrides)` | 按 id 覆盖生效注册表（运行时编辑器 / 测试用接缝） |
| `resetCurveOverrides()` | 回到「内置默认 + 数据文件」的加载态 |
| `getActiveCurves()` | 读当前生效曲线（测试 / 展示用） |
| `techMaxForLayer` 等 7 个包装 | 全部消费点只走这些包装；前四个取整，后三个保留小数 |

`src/enemyStats.ts`（纯逻辑 Service，零 Phaser 依赖）：

| 导出 | 职责 |
|---|---|
| `enemyStatsForLayer(kind, layer)` | 读三条倍率曲线，把 `config.ts` 的基准属性结算为该层的 hp/damage/speed |
| `enemyCountForWave(layer)` | 读敌人数曲线，Boss 层按 60% 生成且至少留 1 只 |

数据流：模块加载时 `import curves.json` → `parseCurveOverrides` → `applyCurveOverrides`；此后消费点无感知，只调 `xxxForLayer`。`Enemy` 构造接收层号，调用 `enemyStatsForLayer` 得到本层属性；`GameScene` 负责传层号，并用 `enemyCountForWave` 决定本层生成数。

可视化编辑器落点：`editors/curves.html`（页面外壳）+ `editors/curves-editor.ts`（vanilla TS + SVG，无新依赖），不在构建输入里。

## 6. 验收

纯逻辑测试覆盖：

| 文件 | 用例 | 期望 |
|---|---|---|
| `tests/curves.test.mjs` | sampleCurve 数学 | linear 插值 / smoothstep / 两端夹取 / 空与单点曲线 / 多关键帧逐段 |
| 同上 | 数据文件加载 | 无未知 id；文件条目通过校验；accessor 全层采样自生效曲线 |
| 同上 | 覆盖机制 | apply 后 accessor 变化、其余曲线不受影响；reset 恢复加载态 |
| 同上 | 非法条目 | 坏 interp / 空 points / x 非递增 / NaN / Infinity / 类型错误逐条跳过，不抛异常 |
| 同上 | 校验原因 | validateCurveOverrides 对各非法情形给出中文 reason，未知 id 收进 unknownKeys |
| `tests/enemyStats.test.mjs` | 属性结算 | 第 1 层等于 config 基准；关键帧层按倍率结算；100 层封顶且之后夹取；随层单调递增；运行时覆盖生效且可 reset |
| 同上 | Boss 层规则 | 普通层不减量；Boss 层按 60% 生成且至少 1 只 |
