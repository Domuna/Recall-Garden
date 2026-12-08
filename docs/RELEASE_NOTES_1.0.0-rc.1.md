# Recall Garden 1.0.0-rc.1

Windows x64 候选版已于 2026 年 12 月 8 日发布为 GitHub Pre-release，Git 标签为 `v1.0.0-rc.1`。仓库当前为 Private，持有访问权限的账号可下载。Phase 00–06 核心功能人工验收通过。原候选安装版七项与隔离备份恢复八项均通过。77 项单元测试通过。 [测试报告](FINAL_TEST_REPORT.md)

- 离线像素知识岛提供明日快递、知识回旋镖、知识钓鱼池、图书馆和知识足迹。
- 独立面板支持自由拖动、宽高调整和重启恢复。托盘支持隐藏、恢复及退出。
- 设置提供 JSON 导出、恢复预览、取消与回滚。替换前创建备份。

安装版从开始菜单启动。便携版完整解压后双击 `Recall Garden.exe`。两者都包含所需运行时，升级沿用现有资料，卸载保留个人资料。Windows 安装程序及应用未签名，可能显示 SmartScreen 提示。 [下载和安装说明](../README.md)

Windows 10、全新 Windows 环境、双屏及动态分辨率、候选版真实系统 DPI、跨到期睡眠、通知横幅点击、实际重新登录自启动和更长期运行仍待复验。 [完整验收边界](RELEASE_CHECKLIST.md)

原创源码、文档及素材以 MIT 授权，版权为 © 2026 Domuna。第三方告知随程序保留，适用各组件自身许可。 [MIT 许可证](../LICENSE) · [第三方许可与素材范围](../ASSET_LICENSES.md)

## 本轮分发文件

分发文件从本地构建提交 `f5831bc` 重建。应用业务代码和像素素材沿用原人工验收版。包内新增项目许可证与 Vite 告知，另提供可直接打开的项目许可证。逐文件核对应用 ASAR 显示，原有内容只有许可元数据及两个 HTML 文件的换行差异。原包的人工验收与新分发包的隔离复验分别记录。 [复验结果](PUBLICATION_AUDIT.md)

| GitHub Release 附件 | SHA-256 |
| --- | --- |
| `Recall-Garden-1.0.0-rc.1-win-x64-setup.exe` | `47b06479c63b100442b48147418da323d7c4cd7267402a9d004dc8dc828c79f7` |
| `Recall-Garden-1.0.0-rc.1-win-x64-portable.zip` | `ab78159727542ad3efa215429d0609fa7dbd996e448e7384b955eee5bf331d4a` |

三个附件均已从已发布的 Pre-release 下载验证，SHA-256 与本地分发件一致。 [Release 下载页](https://github.com/Domuna/Recall-Garden/releases/tag/v1.0.0-rc.1) · [SHA256SUMS.txt](https://github.com/Domuna/Recall-Garden/releases/download/v1.0.0-rc.1/SHA256SUMS.txt)

## 分发追溯

- GitHub 标签 `v1.0.0-rc.1` 指向已发布的源码提交 `1910e098de6b8632d67f58274e680ceaf4e4fa98`。 [GitHub 源码提交](https://github.com/Domuna/Recall-Garden/commit/1910e098de6b8632d67f58274e680ceaf4e4fa98)
- 对应的本地源码快照为 `86870e360e64c362bad81a9d6ff7bd494ab120d8`，附件构建输入为 `f5831bc7b73b7ade6d68e90e9fd7acaec91fa055`。两个本地提交之间仅更新了文档。
- 标签对应的源码快照有 181 个文件。按相对路径排序的 UTF-8 TSV 清单记录每个文件的 SHA-256、字节数和斜杠分隔路径，清单 SHA-256 为 `30a3ad9de36b64df910e3c172d360c8b9395c18b8b8620e4cd9ba11b5cf0ab7e`。
