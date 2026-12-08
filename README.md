# Recall Garden

<img src="src/renderer/assets/brand/application.png" width="96" alt="Recall Garden 像素岛标志">

[![MIT License](https://img.shields.io/badge/license-MIT-597154)](LICENSE)
[![1.0.0-rc.1](https://img.shields.io/badge/version-1.0.0--rc.1-9a5f49)](https://github.com/Domuna/Recall-Garden/releases/tag/v1.0.0-rc.1)
![Windows x64](https://img.shields.io/badge/Windows-x64-437074)
![Electron 45.6.1](https://img.shields.io/badge/Electron-45.6.1-405740)

Recall Garden 是 Windows x64 桌面上的离线像素知识岛。把网页寄给稍后的自己，从读过的内容摘录卡片，再在池塘主动回忆。当前候选版为 `1.0.0-rc.1`，Phase 00–06 核心功能已通过人工验收。

Recall Garden is an offline Windows desktop widget for scheduled reading, spaced repetition, and active recall. An interactive pixel-art island connects the reading queue, knowledge cards, and review history in one local workspace.

Windows x64 候选版 `1.0.0-rc.1` 已发布为 **Pre-release**。仓库为 Private 时，获授权的 GitHub 账号可访问下载页。 [下载 Windows x64 候选版](https://github.com/Domuna/Recall-Garden/releases/tag/v1.0.0-rc.1)

| 白天小岛 | 夜晚小岛 |
| --- | --- |
| ![Recall Garden 白天桌面小岛](portfolio/screenshots/01-island-day.png) | ![Recall Garden 夜晚桌面小岛](portfolio/screenshots/02-island-night.png) |

## 在小岛上学习

| 场景 | 用法 |
| --- | --- |
| 明日快递 | 把 HTTP/HTTPS 网页寄到指定时间。签收后由默认浏览器打开，读完可手动归档。 |
| 知识回旋镖 | 手动建卡或由已读快递带入来源，按 1、3、7、14、30、60 天的间隔复习。 |
| 知识钓鱼池 | 抛竿抽取待复习知识，先回想、再翻答案和评分。支持普通复习和减少动效。 |
| 图书馆与知识足迹 | 搜索阅读、卡片与复习记录，查看最近七天的复习次数和自评统计。 |

点击建筑或顶部导航打开面板。面板默认吸附在小岛旁，拖动标题可以独立摆放，拖动边缘可以缩放。位置与尺寸会跨重启保存。桌面小岛的透明区域支持鼠标穿透，托盘支持隐藏、恢复和退出。 [作品集、实际界面与使用演示](portfolio/README.md)

| 知识钓鱼池 | 知识足迹 |
| --- | --- |
| ![像素钓鱼池](portfolio/screenshots/09-pond-day.png) | ![复习统计与七日趋势](portfolio/screenshots/13-footprints.png) |

## Windows 用户安装

- 运行安装程序后从 Windows 开始菜单启动。使用便携版时，先完整解压再双击 `Recall Garden.exe`。 [安装程序](https://github.com/Domuna/Recall-Garden/releases/download/v1.0.0-rc.1/Recall-Garden-1.0.0-rc.1-win-x64-setup.exe) · [便携 ZIP](https://github.com/Domuna/Recall-Garden/releases/download/v1.0.0-rc.1/Recall-Garden-1.0.0-rc.1-win-x64-portable.zip) · [SHA256SUMS.txt](https://github.com/Domuna/Recall-Garden/releases/download/v1.0.0-rc.1/SHA256SUMS.txt)
- 安装版和便携版自带运行时。切换版本前从托盘退出已有实例。升级沿用 Windows 用户的资料目录，卸载保留个人资料。候选包未签名，Windows 可能显示 SmartScreen 提示。 [产物校验与验收清单](docs/RELEASE_CHECKLIST.md)

## 开发者构建

在 Windows x64 PowerShell 中使用 Node.js 24.16.0 和 npm 11.13.0，Electron 版本由锁文件固定为 45.6.1。

```powershell
npm ci --registry=https://registry.npmjs.org
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npm run smoke:desktop
npm run smoke:parcels
npm run smoke:knowledge
npm run smoke:pond
npm run smoke:library
npm run smoke:sqlite
npm run make
npm run smoke:sqlite -- packaged
```

Windows 分发构建需要 NSIS 3.13。将 `RECALL_GARDEN_MAKENSIS` 指向已验证的 `makensis.exe`，再执行 `npm run release:win`。该命令生成当前版本独立目录、安装程序、便携 ZIP 和 `SHA256SUMS.txt`。 [发布准备与 GitHub 操作流程](docs/GITHUB_RELEASE.md)

## 技术架构

```mermaid
flowchart LR
  A[透明小岛窗口] --> P[受限 Preload 和 IPC]
  B[独立功能面板] --> P
  P --> M[Electron 主进程]
  M --> Q[阅读与复习服务]
  M --> S[调度、托盘和 Windows 通知]
  M --> R[备份预览与恢复]
  Q --> D[(本地 SQLite)]
  S --> D
  R --> D
```

React 与 TypeScript 渲染两套窗口。等距像素素材生成小岛的原生窗口形状和建筑热区，依据 Windows 工作区与 DPI 调整。知识回旋镖和钓鱼池共用复习算法、令牌与日志。评分和备份恢复用 SQLite 事务保存，恢复前先创建替换前备份。 [架构](docs/ARCHITECTURE.md) · [复习规则](docs/KNOWLEDGE.md) · [备份格式与恢复](docs/BACKUP.md)

## 验证、性能与隐私

- 77 项单测及 Windows 业务回归覆盖桌面交互、到期流程、备份回滚和打包 SQLite。用户在正式安装版实测通过启动、旧资料保留、自由面板和托盘，并完成八项隔离备份恢复验收。 [完整测试报告](docs/FINAL_TEST_REPORT.md)
- 同一台 Windows 11 机器短样本中，首次打开面板前的私有内存由 **221.5 MiB** 变为 **194.2 MiB**。打开关闭各模块 50 次后，候选版为 **275.1 MiB**，基线为 **268.2 MiB**。长周期内存仍需验证。 [性能报告](docs/PERFORMANCE.md)
- 学习数据保存在本地。应用只在用户触发操作时读取剪贴板。位置可选，当前使用本地时钟或手动位置。JSON 备份由用户主动保存。候选版双屏、Windows 10 和部分 Windows 系统场景仍待实机验证。 [实机边界](docs/RELEASE_CHECKLIST.md)

用户负责产品取舍、视觉反馈和真实操作验收。Codex 辅助实现源代码、制作像素素材，以及构建、测试和整理证据。原创源码、文档及原创素材采用 MIT，第三方内容沿用各自的许可。 [MIT 许可证](LICENSE) · [素材与第三方许可](ASSET_LICENSES.md) · [版本变更](CHANGELOG.md) · [项目证据索引](docs/EVIDENCE.md)
