# Recall Garden 素材来源与使用许可

Domuna 以 MIT 许可发布本项目原创源码、原创文档、原创像素素材和项目自身的界面截图。第三方依赖、运行时、构建工具和系统字体保留各自的版权和许可。 [项目 MIT 许可证](LICENSE)

| 素材 | 来源和用途 |
|---|---|
| 地形与池塘 | `src/renderer/assets/terrain/`。本项目自制双色板 PNG，由 `scripts/art/terrain.mjs`、`garden.mjs` 和本地像素绘制代码生成。随 Recall Garden 使用。 |
| 邮局和图书馆 | `src/renderer/assets/buildings/`。本项目自制双版本 PNG，屋顶、建筑饰面、门窗和包裹由 `scripts/art/buildings.mjs` 绘制。随 Recall Garden 使用。 |
| 待签收包裹 | `src/renderer/assets/props/parcels-*.png`。从本项目原有邮局像素素材拆分为日夜图层，随 Recall Garden 使用。 |
| 树木、草坪、鱼和动效 | `src/renderer/assets/props/`、`fish/`、`effects/`。本项目自制 PNG，使用确定性像素绘制及手选的日夜色板。随 Recall Garden 使用。 |
| 钓鱼池面板 | `src/renderer/assets/pond/`。本项目自制昼夜 PNG，共 12 张，由 `scripts/art/pond-panel.mjs` 绘制岸边水面、码头、水光、钓竿、钓线、浮标和水花，随 Recall Garden 使用。任务鱼复用上述本地 `fish/` 图层。 |
| 构图参考 | 早期 HTML 交互原型用于确认岛屿布局、场景位置和交互。原型及 Phase 00 的简化 SVG 可通过 Git 基线和本地归档查阅。 [原型位置](docs/EVIDENCE.md) |
| 应用与托盘图标 | `src/renderer/assets/brand/`。Codex 按原有像素风格为项目绘制，采用原创岛屿、砖红屋顶、草地及池塘。PNG 为透明背景，ICO 有 16 至 256 像素的 9 档图层，托盘 PNG 提供 16 和 32 像素。由 `scripts/art/brand.mjs` 生成，随 Recall Garden 使用。旧托盘图案保留在 Phase 00 基线。 |
| 界面字体 | 使用 Windows 已安装的 Microsoft YaHei UI 及系统后备字体。构建产物不分发字体文件。 |

绘图脚本由 Codex 辅助编写。日夜图层可用 `node scripts/art/generate.mjs` 重现，同时更新像素遮罩清单 `src/shared/island-art.json`。替换任一可交互图层时，从绘制源重生成遮罩。

SunCalc 2.1.4 为昼夜计算依赖，使用 BSD 2-Clause 许可。构建产物 `licenses/SunCalc.txt` 收录原始版权和许可证。 [SunCalc 许可证](https://github.com/mourner/suncalc/blob/master/LICENSE)

Electron 45.6.1 的运行时告知保留在 `LICENSE` 和 `LICENSES.chromium.html`。Node 24.23.0 和 SQLite 3.54.1 随 Electron 分发，SQLite 为公有领域。React、React DOM 19.3.1、Scheduler 和 Vite 生成的客户端辅助代码保留各自的上游许可证，随 `resources/app.asar` 内的 `licenses/` 分发。Windows 程序目录另带可直接打开的 `LICENSE.Recall-Garden.txt`。 [Electron 许可](https://github.com/electron/electron/blob/main/LICENSE) · [SQLite 版权说明](https://sqlite.org/copyright.html)

NSIS 3.13 的安装器组件沿用 NSIS 自身许可，编译工具不随便携包分发。开发依赖由锁文件标识，安装的依赖保留各自的许可声明。公开源码只包含依赖清单。 [NSIS 许可证](https://nsis.sourceforge.io/Docs/AppendixI.html)
