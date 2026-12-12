# Kitbash-Web 架构文档

> 最后更新：2026-12-12（Phaser 架构对齐后）

## 1. 架构范式

**State Singleton + Service Pattern + 命令式渲染**（Phaser 游戏常用架构）。

### 分层模型

```
┌─────────────────────────────────────────────────────┐
│  Presentation (Phaser.Scene)                        │
│  GameScene · OverlayUI · MenuScene · PauseScene     │
├─────────────────────────────────────────────────────┤
│  UI Abstraction (Phaser.Graphics 封装)              │
│  fx/CombatFx · ui/HudView · weapon/weaponView       │
├─────────────────────────────────────────────────────┤
│  Service Layer（纯函数业务逻辑，零 Phaser 依赖）      │
│  weapon/runtime · weapon/shop · weapon/catalog       │
├─────────────────────────────────────────────────────┤
│  Model（状态单例 + 数据模型）                        │
│  gameState · weaponState (WeaponInventory) · config  │
├─────────────────────────────────────────────────────┤
│  Foundation                                         │
│  palette.ts · textures.ts · main.ts (入口)          │
└─────────────────────────────────────────────────────┘
```

### 四层职责

| 层 | 职责 | 依赖 |
|---|---|---|
| Model | 跨场景状态单例 + 订阅通知（`gameState` / `weaponState.subscribe()`） | 无 |
| Service | 纯函数业务规则（数值结算、交易、掉落生成） | 无 |
| UI Abstraction | Phaser.Graphics 渲染封装（CombatFx 特效、HudView HUD） | Phaser |
| Presentation | Scene 组装：组装实体、调 Service、订阅 Model | Phaser + 上层全部 |

## 2. 目录结构与职责

### `src/`（根 — 配置与入口）

| 文件 | 职责 | 对外导出 |
|---|---|---|
| `main.ts` | Phaser.Game 入口，组装场景列表 | — |
| `config.ts` | 所有数值常量集中管理 | `CFG`（含 `EnemyKind`, `MinionSpec`, `BossSpec` 类型） |
| `gameState.ts` | 跨场景玩家状态单例 | `gameState`（gold/hp/energy/layer/kills + subscribe） |
| `palette.ts` | 主题色板 | `ACTIVE_PALETTE` + 切换函数 |
| `textures.ts` | BitmapFont / Pixel 工具 | `pixelText()` + `buildTextures()` |

### `src/weapon/`（纯逻辑层 — 零 Phaser 依赖）

9 个文件，全部可独立单测。

| 文件 | 行数 | 职责 |
|---|---|---|
| `types.ts` | 72 | 所有枚举/接口定义（WeaponType, PartSlot, GemType, PartInstance, WeaponStats） |
| `catalog.ts` | — | 掉落生成：`rollPart()`, `rollGem()` |
| `runtime.ts` | 103 | 数值结算纯函数：`calculateStats()`, `damageTaken()`, `lifesteal()` + 混沌/精纯奖励 |
| `inventoryModel.ts` | 123 | 背包数据模型：装备栏 + 部件包 + 宝石包；所有增删方法自动触发 `onChange` |
| `state.ts` | ~65 | 跨场景武器状态单例：持有 `inventoryModel` 实例 + buff 时间戳 + `stats` 缓存 |
| `skills.ts` | ~85 | 招式定义 + 枚举（见 §3） |
| `shop.ts` | ~130 | 商店纯函数：估价 (`gemSellValue`, `partSellValue`)、抽卡 (`rollGoods`)、购买 (`purchase`) |
| `partTextures.ts` | — | 部位贴图 key 映射 |
| `weaponView.ts` | — | 手持武器的 Phaser.Sprite 封装（表现层） |

### `src/entities/`（Phaser 实体）

| 文件 | 行数 | 职责 |
|---|---|---|
| `Player.ts` | ~290 | 玩家：输入处理 + 物理移动 + 招式调度；对外暴露回调（`onAttack`, `onSkillQ`, `onSkillE`, `onDeath`） |
| `Enemy.ts` | ~210 | 敌人：三种小怪 + Boss 前摇/攻击/死亡；对外暴露回调（`onShoot`, `onBomb`, `onDeath`） |

两者都**不处理命中判定**——判定统一由 GameScene 执行。实体只负责状态和信号。

### `src/fx/`（表现 — 纯渲染，零业务逻辑）

| 文件 | 行数 | 职责 |
|---|---|---|
| `CombatFx.ts` | ~145 | 9 个特效渲染函数：`slashEffect`, `thrustEffect`, `spinEffect`, `beamEffect`, `crackEffect`, `fallEffect`, `ringEffect`, `burst`, `meleeArc` + `handPoint` 工具 |

所有函数签名：`(scene: Phaser.Scene, ...params) => void`。创建 Graphics → 设置 tween → 结束自动 destroy。无返回值，无状态。

### `src/ui/`（表现 — HUD 抽象）

| 文件 | 行数 | 职责 |
|---|---|---|
| `HudView.ts` | ~160 | HUD 生命周期接口：`create()` → 每帧 `draw()` → 事件 `showToast()` + 蓄力 `setCharge()` → `destroy()` |

对外通过 `createHudView()` 工厂函数创建实例。内部持有 `Phaser.GameObjects.Container` 和各种位图对象。GameScene 只负责传入 HUD 需要的数据（hp/gold/layer/enemies...）。

### `src/scenes/`（Phaser.Scene — 组装层）

| 文件 | 行数 | 职责 |
|---|---|---|
| `GameScene.ts` | ~410 | 主战斗场景：房间生成、敌人生成、命中判定（shape × fx）、掉落磁吸、传送门；调用 CombatFx + HudView |
| `OverlayUI.ts` | ~590 | 背包/商店：两个模式通过 `init({ mode })` 切换；订阅 gameState + weaponState 自动重绘 |
| `MenuScene.ts` / `PauseScene.ts` / `HelpScene.ts` | — | 入口 / 暂停 / 帮助 |

## 3. 招式系统（skills.ts）

### MoveKind 枚举（逻辑判断用）

```ts
enum MoveKind {
  Slash = 'slash',          // 剑·普攻
  Thrust = 'thrust',        // 枪·普攻
  Spin = 'spin',            // 斧·普攻
  Beam = 'beam',            // 剑·剑气（蓄力）
  MultiThrust = 'multi_thrust', // 枪·连环突刺（蓄力）
  CrackGround = 'crack_ground', // 斧·裂地砸（蓄力）
  HolySword = 'holy_sword', // 剑·E 圣剑
  HolyStance = 'holy_stance', // 枪·E 金身
  Earthquake = 'earthquake', // 斧·E 三向地裂
}
```

### MoveDef 接口

```ts
interface MoveDef {
  kind: MoveKind;          // 枚举，用于逻辑分支
  name: string;            // 中文名，仅用于 UI 显示
  mult: number;            // 伤害倍率
  shape: 'sector' | 'line' | 'circle' | 'multi';  // 判定形状
  fx: 'slash' | 'thrust' | 'spin' | 'beam' | 'crack' | 'fall';  // 视觉模组
  range: number;           // 射程/半径
  // ... arc, width, segments, hits, techCost, cd, color
}
```

### shape × fx 矩阵

GameScene.executeMove() 按 shape 分支判定，命中后按 fx 调用 CombatFx 渲染：

| shape | fx | 武器 | 判定逻辑 | 渲染函数 |
|---|---|---|---|---|
| sector | slash | 剑普攻 | 扇形内距离+角度 | `slashEffect` |
| sector | thrust | 枪普攻 | 扇形内距离+角度 | `thrustEffect` |
| sector | spin | 斧普攻 | 扇形内距离 | `spinEffect` |
| line | beam | 剑气蓄力 | 线段距离+垂直偏移 | `beamEffect` |
| line | crack | 裂地砸 | 多段判定 | `crackEffect` |
| circle | fall | 圣剑 | 圆形半径 | `fallEffect` |
| multi | thrust | 连环突刺 | 多段沿方向散射 | `thrustEffect` × N |
| multi | crack | 三向地裂 | 多方向扇形 | `crackEffect` × N |

## 4. 核心数据流

### 状态订阅链路（Model 层通知 View 层）

```
inventoryModel.destroyPart()        ← OverlayUI 调 Model 方法
  → this.onChange?.()
    → weaponState.recalc()          ← Model 内部重算 stats
    → weaponState.emit()            ← Model 发通知
      → OverlayUI 订阅回调
        → queueRefresh()
          → rebuildCurrent()        ← View 重绘
```

所有背包操作（装备/镶嵌/拆卸/销毁/加）在 `inventoryModel.ts` 里触发 `onChange` → `weaponState.recalc()` 重算面板 → `weaponState.emit()` 通知所有订阅者。OverlayUI 订阅 `gameState` 和 `weaponState` 两个单例，状态变化自动重绘，调用方不需要手动刷新。

### 战斗数据流

```
Player 输入 (WASD/鼠标/Q/E/蓄力)
  → Player.update() 触发 onAttack/onSkillE 回调
    → GameScene.executeMove(move, x, y, angle, dmgMult)
      → Enemy.takeDamage() 或 Enemy.onDeath → onEnemyDeath → 掉落磁吸
      → weaponState.stats.bonusAttack 参与伤害计算（runtime.ts）
      → gameState.gold += (击杀/金币) 通过 alchemyGold() 倍率
```

### 商店购买数据流

```
OverlayUI 购买 handler
  → purchase({ item, gold, weaponType, layer, partBagFull, gemBagFull })
    → 返回 PurchaseResult { ok, reason?, goldDelta, artifact? }
  → gameState.gold += result.goldDelta
  → weaponState.inv.addGem/addPart 根据 result.artifact
  → weaponState.recalc()
  → 订阅链路自动刷新 UI
```

## 5. 命名约定

- 类型：`MinionSpec`, `MoveKind`, `PurchaseResult` — PascalCase 接口/枚举
- 函数：`calculateStats()`, `rollGoods()`, `purchase()` — camelCase 动词开头
- 常量：`PART_BAG_SIZE`, `GEM_EFFECTS` — UPPER_SNAKE
- 私有字段：`unsubs`, `refreshQueued` — camelCase

## 6. 已知限制

| # | 问题 | 影响 |
|---|---|---|
| 1 | 交易卖出在 OverlayUI 直接调 `inv.destroyPart` + `gameState.gold +=`，写入点未收口 | 分散 |
| 2 | 招式 shape × fx 判定在 GameScene `executeMove` 里（~100 行） | 加新形状需改 Scene |
| 3 | 金身 (HolyStance) 作为 MoveDef 走判定流程，但无伤害逻辑 | 浪费一次判定 |
| 4 | 无全局 EventBus，跨场景通信靠 subscribe 回调 | 规模扩大后可能不够 |
