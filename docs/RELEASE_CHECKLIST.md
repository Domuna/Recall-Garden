# Recall Garden 1.0.0-rc.1 验收清单

Windows x64 候选版已在 Private 仓库 `Domuna/Recall-Garden` 发布，标签为 `v1.0.0-rc.1`，类型为 Pre-release。安装程序和程序文件未签名，Windows SmartScreen 可能显示提示。项目自有内容采用 MIT。 [发布流程](GITHUB_RELEASE.md) · [许可](../ASSET_LICENSES.md)

## 用户验收已通过

- 正式 Windows 安装程序已成功执行。安装版七项通过，包括开始菜单启动、候选版本显示、旧快递和卡片保留、面板独立移动、宽高调整、重启恢复和托盘隐藏／恢复／退出。
- 隔离资料的备份恢复八项通过，包括 JSON 导出、目标初始为空、预览数量、取消保护、快递恢复、卡片及记录恢复、知识足迹及小岛同步、替换前备份。Phase 00–06 核心功能已由用户确认通过。 [逐项结果](IMPLEMENTATION_STATUS.md)

## 启动和核对产物

- 安装版使用 `Recall-Garden-1.0.0-rc.1-win-x64-setup.exe`。安装后从开始菜单或桌面打开 Recall Garden。升级前在托盘选择退出，卸载从 Windows「已安装的应用」执行。
- 便携版完整解压 `Recall-Garden-1.0.0-rc.1-win-x64-portable.zip`，运行 `Recall Garden.exe`。默认使用 Windows 用户的 Recall Garden 资料。安装文件和数据库彼此独立，卸载保留个人资料。
- 在候选版本目录用 `Get-FileHash .\*-setup.exe, .\*-portable.zip -Algorithm SHA256`，与 `SHA256SUMS.txt` 核对。「设置 → 关于」显示 `1.0.0-rc.1`。 [运行与构建](../README.md)

## 参考复验流程

1. 首次打开测试资料可以跳过引导，通过托盘或「设置 → 关于」再次打开。点各建筑及顶部导航、按 Tab 和 Enter／Space 操作，按 Esc 关面板。在透明区域点击下方窗口，测试置顶、隐藏、恢复和托盘退出。
2. 拖动面板标题，分别调整宽高。移动小岛、切换模块及小岛尺寸，自由位置保持。重启核对两项偏好，前往「设置 → 桌面」重新吸附及恢复默认尺寸。分别测试工作区边缘、Windows DPI、分辨率变化，有设备时增加第二块屏幕并拔下副屏。
3. 创建一份即将到期的快递和知识卡片，请 Windows 睡眠至到期后唤醒。核对两种角标及复习队列。验证通知横幅点击后跳转，继续签收、归档和评分。
4. 在安装版中启用开机启动，退出并重新登录确认小岛按设定出现或仅在托盘运行。取消开机启动，复验状态及再次登录。在便携版与安装版间切换前从托盘退出已运行实例。
5. 用两个不同的隔离资料目录验证 JSON。源目录创建测试快递、知识卡片并评分，导出到独立位置。目标目录选择备份，核对预览数量，先取消一次。再选择并确认，找到结果提示中的 `recovery/before-restore-*.json`。检查三类档案、跨模块角标、统计和可移植设置。用无效 JSON 验证现有内容不变。

备份验收建议从项目根目录分别用 `qa-export`、`qa-restore` 启动。以下命令示例使用 `qa-export`，测试资料被放到 `out` 中。

```powershell
$profile = Join-Path (Get-Location) 'out\qa-export'
$exe = '.\out\1.0.0-rc.1\Recall Garden-win32-x64\Recall Garden.exe'
Start-Process $exe -ArgumentList ('"--user-data-dir=' + $profile + '"')
```

## 尚未验证或待确认

- 候选版在 Windows 真实设定 100%／125%／150% DPI 的逐档验证、实时改分辨率、双屏与拔副屏、干净 Windows 和 Windows 10 环境。保留早期人工 DPI 结果及候选版的 Electron 注入测试。
- 真实系统睡眠跨过知识或快递到期时间、实际通知横幅点击跳转、注销并重新登录后的自启动。保留历史人工和注入测试结果。 [实际完成的测试](FINAL_TEST_REPORT.md)
- 用户在私有仓库中检查初始提交、Release 附件与签名状态，再决定转为公开。正式 `1.0.0` 另行授权。 [发布操作说明](GITHUB_RELEASE.md)

## 交付检查

- 对照当前版本和 0.5.0 基线查阅 [性能报告](PERFORMANCE.md)，以私有内存为主解读内存数据。
- 查看 [截图与演示](../portfolio/README.md)、[依赖和素材许可](../ASSET_LICENSES.md)、[版本变更](../CHANGELOG.md)。不在分发包中放测试资料、开发密钥、应用日志或个人学习记录。
- 最终验收完成后由用户决定是否发布公开仓库及正式构建 `1.0.0`。
