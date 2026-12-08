# 开发证据索引

作品集内的截图由实际 Windows 应用窗口捕获，业务内容使用隔离测试样本。适合随源码保留的 14 张截图已收录。 [截图、架构和录制脚本](../portfolio/README.md)

| 本地归档位置 | 内容 |
| --- | --- |
| `historical-builds/` | Phase 00 的解包 Windows 目录及 `0.1.0` 至 `0.5.0` 六个历史目录。 |
| `design/`、`pre-cleanup-docs.zip` | 原始 HTML 交互原型、Phase 00 首轮指令、清理前的完整阶段文档。 |
| `evidence/phase01-evidence/` 至 `evidence/phase05-evidence/` | 历史尺寸、主题、快递、草坪、池塘与性能证据。 |
| `evidence/*-smoke/` | 桌面 DPI、邮局、草坪、池塘、图书馆及备份界面的补充截图。 |
| `evidence/performance/` | 0.5.0 基线、候选版比较与持续采样原始 JSON。 |
| `evidence/release/` | 选定的原始候选版回归、打包 SQLite、依赖审计与性能日志。 |
| `candidate/` | 用户验收过的 Windows 安装程序、便携 ZIP 和 SHA-256 本地副本。 |
| `archive-manifest.json` 与 `recall-garden-4f923b0.bundle` | 原路径、归档路径、逐文件 SHA-256 与可恢复的清理前本地 Git 基线。 |
| `reports/`、`source-snapshot/` | 完整的跟踪文件树、前后大小、归档与删除清单、隔离复验记录，以及待用户审核的纯源码快照。 |

本地清理报告记录归档根目录。用户资料、私人备份及独立验收资料目录留在原位置。技术日志和含本地路径的备份界面截图保留为本地证据，公开页使用上面的作品集截图。 [范围与发布风险](PROJECT_CLEANUP.md)

Git 历史仍可查阅基线 `4f923b0` 的旧文档和原型，示例如下。

```powershell
git show 4f923b0:docs/IMPLEMENTATION_STATUS.md
git show d41fa63:reference/Recall_Garden_Desktop_Prototype.html
```

公开源码若采用独立快照，完整旧历史继续由本地归档和 Git 工作区保管。 [快照方案](GITHUB_RELEASE.md)
