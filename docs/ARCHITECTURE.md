# Recall Garden 技术架构

候选版使用 Electron 45.6.1、React 19.3.1、TypeScript strict 和 Vite。主进程使用包内 Node 24.23.0 的 `node:sqlite`，SQLite 为 3.54.1。应用由 Electron Packager 生成 Windows x64 独立目录，NSIS 3.13 生成安装程序。Vitest 与实际 Electron 窗口脚本覆盖业务及桌面回归。 [构建配置](../package.json) · [最终测试报告](FINAL_TEST_REPORT.md)

## 代码边界

| 位置 | 职责 |
| --- | --- |
| `src/main/index.ts` 和 `src/main/windows/` | 进程生命周期、单实例、两窗口协调、定位、拖动、缩放和穿透。 |
| `src/main/os/` | 托盘、快捷键、登录项和系统通知。 |
| `src/main/database.ts`、`src/main/{parcels,cards,library,backup}/` | SQLite 迁移、读写服务、档案统计和事务恢复。 |
| `src/main/scheduler.ts`、`src/main/day-night-engine.ts` | 到期调度和通知去重，独立的本地昼夜计算。 |
| `src/preload/index.ts`、`src/shared/ipc-contract.ts` | 窄桥接接口、事件和结构化返回值。 |
| `src/renderer/`、`src/shared/` | 小岛与独立 React 面板、像素素材、跨进程类型、时间与间隔纯函数。 |
| `scripts/`、`tests/` | 素材生成、生产构建、安装、单测及隔离场景。 |

## 双窗口与系统集成

透明小岛使用 Electron `setShape` 约束可见轮廓和点击区域。建筑热区、顶部导航和岛形由像素素材与共享坐标驱动。设置独立的小岛比例，按 Windows DIP 和工作区适配。功能面板为不透明无边框窗口。默认吸附，拖动标题后可独立定位，并保留独立尺寸。两套位置和尺寸写入本机配置。显示器变化后重新约束工作区，找不到已保存的面板显示器时使用主屏。

托盘隐藏后继续调度，显式退出释放窗口、快捷键和数据库。同一资料目录的第二次启动恢复已有小岛。系统通知使用 AppUserModelID。Windows 勿扰或权限可能影响通知显示，界面仍给出到期数。 [窗口形状决策](ADR-0001-WINDOW-SHAPE.md) · [桌面验证](FINAL_TEST_REPORT.md)

## SQLite 和复习一致性

唯一写入方为主进程。数据库位于 Electron 用户资料目录，启用外键和 WAL。业务 ID 使用 UUID，时间为 UTC epoch 毫秒。迁移在事务中推进，当前 `user_version` 为 3。

| 表或配置 | 用途 |
| --- | --- |
| `parcels` | 网页、规范化 URL、送达和阅读状态，以及通知轮次和软删除。 |
| `knowledge_cards` | 问答、摘录、备注、来源快照、标签、复习阶段、下次时间、轮次和软删除。 |
| `review_logs` | 问题快照、评分、间隔变化、下次日期。唯一约束是 `(cardId, cycleVersion)`。 |
| `garden_settings` | 单例可移植偏好。 |
| `schema_migrations` | 已应用版本和时间。 |
| `window-state.json` | 设备专属的窗口位置和尺寸模式，以及本机引导与外观状态。 |

草坪与池塘共享复习令牌。评分校验当前轮次、到期状态和令牌后，在同一事务更新卡片并写历史。任务鱼由到期队列派生。调度在启动、轮询、系统恢复和状态变更时补查，通知尝试按轮次去重。图书馆查询分页并复用同一数据库。 [快递](PARCELS.md) · [间隔算法](KNOWLEDGE.md) · [图书馆统计](LIBRARY.md)

## 本地昼夜、IPC 和备份

选定白天或夜晚时优先使用它。自动模式用本地 06:00–18:00，或基于用户指定的城市／经纬度，通过 SunCalc 计算日出日落。当前设备位置输入为手动。本地时间和主题变化不改动复习间隔。

窗口启用 `contextIsolation`、`sandbox`，关闭 `nodeIntegration`。主进程验证发送方、路由和参数，拦截远程导航及窗口。外链经验证后在系统浏览器打开。剪贴板由用户显式触发。隐藏时暂停场景动效，模块按需加载。

备份由主进程控制原生选择器。JSON 限制大小并校验版本、字段、关系和复习轮次。预览令牌关联已校验内容，确认后先保存替换前快照，再事务替换。备份包含可移植偏好，设备位置和窗口坐标留在本机。 [JSON 备份](BACKUP.md) · [性能基线](PERFORMANCE.md)
