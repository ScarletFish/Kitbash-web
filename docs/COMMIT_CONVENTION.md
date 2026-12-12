# 提交规范

## 格式

```
<type>: <中文标题>

[可选 body：补充说明、关联 issue、动机]
```

**type 取值**：

| type | 用途 |
|---|---|
| `feat` | 新功能 |
| `fix` | 修 bug |
| `refactor` | 重构（不改功能也不修 bug） |
| `perf` | 性能优化 |
| `style` | 样式/UI 调整（不影响逻辑） |
| `test` | 测试相关 |
| `docs` | 文档 |
| `chore` | 构建、依赖、版本号、杂项 |

标题 ≤ 50 字符，动词开头，不用句号。

## 什么时候 commit

一个 commit = 一个**原子性完成的工作单元**。

**该 commit 的时机**：
- 一个完整功能/重构/修复完成，测试全绿
- 写了/改了代码 + 配套测试 + 相关文档（如果需要）一起提交

**不该 commit 的时机**：
- 中间状态、测试还挂着
- 只改了一半还没跑通
- 同一件事拆成多次微调（文档 v1/v2/v3 这种）

**例外**：`chore` 类可以单独 commit（比如升级依赖、改配置）。

## 示例

```
feat: 商店购买走纯函数 purchase()，加背包满校验

refactor: 拆 CombatFx 和 HudView，GameScene 从 620 行降到 410 行

fix: 修复卖出部件后 UI 不刷新

test: 补 MoveKind 枚举完整性验证

docs: 新增架构文档 ARCHITECTURE.md

style: 金币显示统一格式为 ◆ gold
```
