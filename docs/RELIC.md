# Kitbash-Web 遗物系统设计

> 最后更新：2026-12-17

## 1. 系统定位

遗物是装备之外的第三层构筑：一块 4×3 的拼板，玩家把有限格子里塞满行为型加成，补齐「拼装武器 → 击败 Boss → 拿遗物 → 变强 → 继续」的完整循环。

三层构筑的分工：

| 层 | 载体 | 提供什么 | 决策类型 |
|---|---|---|---|
| 武器 | 四部位 | 武器类型 + 招式 + 基础词条 | 换哪把武器、攒什么部位 |
| 宝石 | 部件插槽 | 数值成长 + 混沌/精纯机制 | 镶给哪个部位、混搭还是纯色 |
| 遗物 | 4×3 拼板 | 行为规则、经济与联动 | 大件还是小件、放哪一格 |

遗物承载规则改动，与宝石的数值成长形成两条互不抢戏的线。

## 2. 拼板规则

| 项 | 规则 |
|---|---|
| 板面 | 4 列 × 3 行，共 12 格，开局全开 |
| 尺寸 | 1×1（1 格）/ 1×2（2 格）/ 2×2（4 格） |
| 形状变体 | 1×2 有横、竖两种独立形状，放入时按选定变体占格 |
| 放置 | 拖拽：按住待放置遗物（幽灵跟随指针、磁吸最近格位）松手落位，或点选后点板落位；越界、重叠、空格不足时拒绝 |
| 换位 | 按住已放置遗物直接拖动，自身格子临时释放；拖出拼板收进待放置栏，快速单击取出 |
| 取出 | 拖出拼板 / 单击已放置遗物进入待放置栏，格子立即释放，可换位重放 |
| 落点提示 | 合法格青色高亮，同 tag 邻接（吃加成）金色边框，非法格红色；松手非法回弹原位 |
| 朝向 | 1×2 拖拽中按 R 或滚轮换横竖，且记住上次朝向；其余尺寸固定 |
| 相邻 | 正交相邻计为邻接，对角不计 |
| 联动 | 同 tag 相邻时双方数值效果 +50%，每件最多吃 1 个邻接；纯开关型规则不参与放大 |
| 格子耗尽 | Boss 奖励选中的遗物直接进待放置栏，之后在遗物页签拖拽换位腾出空间 |

尺寸承载的设计意图：

| 尺寸 | 定位 | 效果强度 |
|---|---|---|
| 1×1 | 通用小改，可叠多张 | 单条规则，弱 |
| 1×2 | 定向联动，指向某套招式或经济行为 | 中等，带条件 |
| 2×2 | 定义 build 的核心件 | 强，改变玩法 |

## 3. 获取

| 来源 | 频率 | 说明 |
|---|---|---|
| Boss 清场 | 每 3 层必出 | 三选一，选项按「1 大件 + 1 中件 + 1 小件」配比 |
| 商店 | 低频 | 每次刷新 5% 概率替换一格为遗物，每店最多 1 件 |
| 普通层 | — | 维持金币 / 部件 / 宝石三条掉落 |

商店价格按尺寸定价：

| 尺寸 | 价格 |
|---|---|
| 1×1 | 20 |
| 1×2 | 35 |
| 2×2 | 60 |

## 4. 遗物清单

首批 12 件，标 ★ 的 8 件进入首个实现批次。

| 名称 | 尺寸 | tag | 效果 |
|---|---|---|---|
| 满盘共振 ★ | 2×2 | 混搭 | 四部位类型全不同时，E 技力 −50% |
| 镶满 ★ | 2×2 | 宝石 | 某部位 4 个宝石槽全满时，该部位词条 ×2 |
| 圣所 | 2×2 | 守 | 金身期间反弹 30% 受到的伤害 |
| 连锁换装 ★ | 1×2 | 混搭 | 套装切换后 3 秒内攻速 +20% |
| 蓄势 ★ | 1×2 | 攻势 | 蓄力每满 0.5 秒，重击范围 +8% |
| 替身 ★ | 1×2 | 守 | 每层首次致命伤改为保留 1 血 |
| 裂痕延展 | 1×2 | 攻势 | 斧裂痕持续 +1 秒 |
| 碎料回收 ★ | 1×1 | 宝石 | 拆下宝石返还 2 金币 |
| 余烬 ★ | 1×1 | 火 | 击杀后原地留下 1 处火痕 |
| 金匠 | 1×1 | 经济 | 商店刷新费 −1，最低 1 金 |
| 格间联动 ★ | 1×1 | 枢纽 | 同 tag 邻接上限提到 3 个，每个 +25% |
| 血偿 | 1×1 | 血 | 吸血溢出转为护盾，上限 10 |

设计意图说明：

- 满盘共振与「混沌宝石」同向，把「四部位必须混搭」从奖励数值升级成省钱规则
- 镶满把宝石槽从数值容器变成构筑目标，与「槽位数量随层数提升」的曲线咬合
- 连锁换装奖励战斗内换装，与套装切换机制配合（见 [换装与套装设计](LOADOUT.md)），让四部位拼装成为对局内的持续行为
- 格间联动提供第二层装配决策：摆放顺序决定加成
- 余烬、血偿、圣所让每次战斗的输出来源产生分支

## 5. 效果结算

### 修正对象

拼板 + 现有武器面板统一收敛成一份运行期修正：

```ts
export interface RunModifiers {
  addAttack: number;
  mulAttack: number;              // 倍率，1 表示不变
  addHealth: number;
  addDefensePercent: number;
  addAttackSpeedPercent: number;
  addLifestealPercent: number;
  techCostMulQ: number;
  techCostMulE: number;
  cooldownMul: number;
  goldMul: number;
  refreshCostDelta: number;
  shieldCap: number;
  gemUnsocketGold: number;
  // 带数值的行为效果：只有走数值字段才能吃到同 tag 邻接加成
  swapAspdPercent: number;        // 连锁换装：切换后攻速
  swapAspdBuffMs: number;         // 连锁换装：持续时长
  chargeRangeStepPercent: number; // 蓄势：每 0.5 秒重击范围
  crackProlongMs: number;         // 裂痕延展
  sanctuaryReflectPercent: number;// 圣所：金身反弹
  rules: Set<RuleFlag>;
}

export enum RuleFlag {
  FullSetResonance = 'full_set',
  FullSocketDouble = 'full_socket',
  DeathSave = 'death_save',
  Ember = 'ember',
  LifestealToShield = 'leech_shield',
  AdjacencyHub = 'adjacency_hub',
}
```

### 结算顺序

```
calculateStats(equipped)        → 基础面板（四部位词条 + 宝石 + 混沌/精纯）
resolve(placedRelics)           → RunModifiers（含邻接加成）
applyModifiers(base, mods)      → 最终面板
```

`calculateStats` 保持现状，`applyModifiers` 独立成纯函数，规则开关只经由 `RunModifiers` 下发。

### 消费点

| 消费点 | 读取字段 | 所在位置 |
|---|---|---|
| 面板数值 | add* / mul* | `runtime.applyModifiers` |
| Q / E 技力消耗 | techCostMulQ / techCostMulE | `Player` 技能入口 |
| Q / E 冷却 | cooldownMul | `Player` 技能入口 |
| 击杀金币 | goldMul | `GameScene` 金币结算 |
| 商店刷新费 | refreshCostDelta | `shop.refreshCost` |
| 致命伤拦截 | rules.DeathSave | `GameScene` 受伤结算 |
| 火痕 | rules | `GameScene` 击杀回调 |
| 吸血转护盾 | shieldCap | `runtime.lifesteal` |

所有规则判断读取 `RuleFlag` 枚举，不在 Scene 内写字符串条件。

本轮已接入的消费点：面板数值、Q/E 技力消耗与冷却、连锁换装攻速、蓄势重击范围、替身致命伤拦截、血偿吸血转护盾、金匠刷新费、碎料回收拆宝石返金、满盘共振 E 消耗减半。`src/relic/effects.ts` 存放护盾吸收、吸血溢出、致命伤判定三个纯函数。

尚未接入（需要新的世界机制）：余烬火痕（持续伤害区域）、裂痕延展（现有裂痕只有瞬时特效，没有持续时间）、圣所反弹（受伤链路还没带攻击者引用）。

## 6. 代码落点

新增 `src/relic/`，纯 TypeScript 零引擎依赖：

| 文件 | 职责 | 对外导出 |
|---|---|---|
| `types.ts` | `RelicId`、`RelicTag`、`RuleFlag`、`RelicShape`、`PlacedRelic`、`RunModifiers` | 枚举与接口 |
| `catalog.ts` | 遗物定义表、尺寸/价格映射、`rollRelicChoices()` | 定义与抽取 |
| `board.ts` | 占格纯函数：`canPlace`、`place`、`remove`、`occupied`、`adjacentPairs` | 板材操作 |
| `resolve.ts` | `resolve(placed)` → `RunModifiers`、`applyModifiers(stats, mods)` | 修正结算 |
| `effects.ts` | 护盾吸收、吸血溢出、致命伤判定 | 战斗消费点纯函数 |
| `state.ts` | 状态单例：板材数据 + `subscribe()` + `place/remove` | `relicState` |

依赖方向：`types` ← `catalog` ← `board` ← `resolve` ← `state`；`effects` 仅依赖自身。

### 数据结构

```ts
export interface PlacedRelic {
  id: RelicId;
  x: number;      // 左上格列
  y: number;      // 左上格行
  w: number;      // 1 | 2
  h: number;      // 1 | 2
}
```

`x/w` 限定 0~3，`y/h` 限定 0~2，放置前校验边界与重叠。

### 数据流

```
Boss 清场
  → rollRelicChoices(layer, rng)              选出 1 大 + 1 中 + 1 小
    → 三选一覆盖层（暂停）
      → relicState.addToStash(id)             选卡直接收入待放置栏
        → I 面板遗物页签拖拽落位
          → relicState.place / move / remove
            → resolve(placed) → RunModifiers
              → relicState.emit()
                → weaponState.recalc() 合并最终面板
                → OverlayUI / HudView 重绘
```

### 存档

`SAVE_VERSION` 升到 3（v2 已被套装切换占用），顶层新增 `relics: PlacedRelic[]` 与 `relicStash: RelicId[]`。

- 写入：`captureSave()` 序列化板材与待放置栏
- 读取：`parseSave()` 校验 `RelicId` 范围、形状是否匹配尺寸、坐标是否在板内、遗物之间是否重叠；待放置栏校验未知 id、重复、与已放置遗物冲突；缺失字段按空处理
- 迁移：v1 存档先按套装规则迁移，再补空板材；v2 存档直接补空板材；其余字段照常恢复

## 7. 界面

| 界面 | 内容 |
|---|---|
| 遗物页签 | `I` 面板「遗物」页签，左边 4×3 拼板（已放置遗物带 tag 色条，标题显示占用格数与同 tag 邻接对数），右边待放置栏为迷你卡片网格（形状缩略 + 名称 + tag）。拖拽落位 / 换位 / 取出，落点三态着色 |
| 三选一覆盖层 | Boss 清场后弹出，卡片展示名称、尺寸、tag、效果与占用格数；点击直接收入待放置栏，不强制当场落位；也可「跳过」（ESC）放弃本次奖励 |
| HUD | 战斗 HUD 保持现状，占用格数（如 8/12）显示在遗物页签内 |

拖拽实现落点：

- `src/ui/RelicBoardView.ts`：`RelicBoardPanel`（板面渲染、tag 色条、三态落点预览、磁吸换算、命中区）+ `RelicDragController`（hold/drag/sticky 状态机、幽灵跟随、旋转、回弹补间、落子判定）
- `src/scenes/RelicRewardScene.ts`：Boss 奖励场景（`relicReward`），三选一 → 收入待放置栏 / 跳过
- `src/scenes/OverlayUI.ts`：武器/遗物页签切换，遗物页签接入拼板面板与待放置卡片网格

流畅性约定：拖拽过程零状态变更——place/remove/move 只在松手落子时提交 `relicState`（触发一次全 UI 重建），拖拽期间只动幽灵与预览层；拖拽控制器挂在场景上，面板随 UI 重建热替换（`setPanel`），幽灵跟随不中断。换位校验用 `board.canPlaceExcluding`（忽略自身旧占格），提交用 `relicState.move`（单次 emit）。
- `GameScene` 在 Boss 层清场时延迟 420ms 打开奖励场景；`openOverlay` / `openPause` 在奖励期间不再叠加

## 8. 验收

纯逻辑测试覆盖：

| 用例 | 期望 |
|---|---|
| 越界放置 | 拒绝 |
| 重叠放置 | 拒绝 |
| 取出后重放 | 成功，取出件进入待放置栏 |
| 同一遗物重复放置 | 拒绝 |
| 拖拽换位校验 | 忽略自身旧占格，他人占格 / 越界仍拒绝 |
| 状态换位 | 单次 emit，失败不改板面，不进待放置栏 |
| 相邻判定 | 正交计入，对角不计 |
| 同 tag 邻接加成 | 每件最多 1 次，格间联动提到 3 次 |
| 三选一配比 | 恰好 1 大 + 1 中 + 1 小，不重复 |
| 修正叠加 | 混沌奖励 + 满盘共振叠加后顺序稳定 |
| 存档迁移 | v1 / v2 档恢复为空板材，v3 档完整还原板材与待放置栏 |

界面验收：Boss 清场弹出三选一、选卡直接收入待放置栏、可跳过；遗物页签可拖拽落位 / 换位 / 拖出取出、1×2 拖拽中 R 换朝向、右键取消回弹；放置后面板数值即时刷新；重开游戏后板材与待放置栏完整恢复。
