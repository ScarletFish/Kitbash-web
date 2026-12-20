# Kitbash-Web

Phaser 4 + TypeScript 的 2D 武器组装 Roguelike 浏览器小游戏。

## Workflow

| 场景 | 行为 |
|---|---|
| 功能需求 / 非平凡改动 | 先出方案（做什么、用户看到什么变化、关键抉择），用户过目同意后再实现 |
| 设计讨论 | 先讨论定稿再动手 |
| 明确的小 bug（已知位置 + 已知改法） | 直接修，修完报告 |
| 微调（文案/样式） | 直接执行，改完报告 |
| 改战斗逻辑 / 招式 / 数值 | 先读 docs/ARCHITECTURE.md 的 Service 层和招式系统，确认改哪一层 |
| 改 UI 渲染 | 先读 docs/ARCHITECTURE.md 的 UI Abstraction 层，确定改 CombatFx/HudView 还是 Scene |

**硬闸门：需求与方案需经用户过目确认后再进入实现。用户沉默、"随便"、"你决定"均视为等待方案输出。**

改完验证：改动范围跑对应测试文件；批次收尾或提交前跑全量 `npm test`。纯文档改动跑 `git diff --check`。逻辑与功能正确性用纯逻辑单测验证；截图（`npm run shot`）只用于检查布局，不用于验证逻辑。

## 项目原则

1. **只列正向**：文档只陈述「是什么、要什么」
2. **YAGNI**：等真实需求出现再写代码、留接口、写文档
3. **Service 层纯 TypeScript**：`src/weapon/` 所有文件仅依赖标准库
4. **注释策略**：见 docs/COMMENTS.md
5. **一个 commit = 一个完成的工作单元**：功能 + 测试 + 文档（如有）一起提交

## 技术栈

- Phaser 4 命令式渲染
- TypeScript（ES module，tsx 宽松模式跑测试）
- 无外部状态管理框架（State Singleton + subscribe 回调）

## Commands

| 跑什么 | 命令 |
|---|---|
| 全量测试 | `npm test` |
| 单个测试文件 | `npx tsx --test tests/<file>.test.mjs` |
| 开发服务器 | `npm run dev` |
| 构建 | `npm run build` |

## 架构文档

详见 docs/ARCHITECTURE.md。增行前先跟用户确认。

## Git 提交

格式见 docs/COMMIT_CONVENTION.md。

AI 在用户明确说"提交"时执行 commit。
