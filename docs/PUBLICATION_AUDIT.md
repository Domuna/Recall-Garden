# 公开发布核对

`Domuna/Recall-Garden` 的 `v1.0.0-rc.1` 已发布为 Pre-release，仓库保持 Private。原开发历史留在本地，GitHub 发布仓库从审核后的源码快照建立独立提交。 [已发布候选版](https://github.com/Domuna/Recall-Garden/releases/tag/v1.0.0-rc.1) · [发布指南](GITHUB_RELEASE.md)

## 隐私与内容

- 逐张复核 14 张作品集截图，内容为应用界面和合成样本。快递截图中的 `127.0.0.1` 来自快递冒烟测试启动的本机回环服务器。未见真实账号、私人文件列表、个人资料或本机用户目录。
- 原始 Git 历史中的提交元数据有两项需由所有者审阅。新目录从可发布文件导出，独立建立首个提交时使用所有者选定的发信身份。原始数据库、私人 JSON、缓存、日志、分发包和旧提交不属于公开源码快照。
- 项目识别名称采用用户公开的 `Domuna`。保留上游明确授权的版权声明。Release 下载页已对拥有该 Private 仓库访问权限的账号开放。
- 对快照执行了文件内容、数据格式、元数据与引用检查。最大的源文件是 110,366 字节的图书馆截图。对 53 张 PNG 的可携带文本及 EXIF 块检查未见命中。两处凭据形式的 `example.org` URL 是输入校验测试，`tray@2x.png` 是高清托盘资源名。

## 许可范围

MIT 适用于拥有授权的源码、文档、原创像素素材和项目界面图。历史交互原型、原始测试证据及系统字体文件不在发布快照中。开发依赖以 `package-lock.json` 表示。运行时保留 Electron、Chromium 等原有告知，应用另随原有的 React、React DOM、Scheduler、SunCalc 及新列明的 Vite 告知。NSIS 安装器组件采用其自身许可。 [项目 MIT 许可证](../LICENSE) · [素材与上游声明](../ASSET_LICENSES.md)

## 源码及二进制对应关系

对照原内部人工验收产物和本轮分发产物，两份 ASAR 分别为 67 和 69 个文件。新增 `licenses/Recall-Garden.txt` 和 `licenses/Vite.md`，`package.json` 增加 MIT 字段，两个 HTML 只有 CR／LF 换行差异。原有 Electron 与 Chromium 告知逐字节一致。新安装版和便携版另带根目录 MIT 声明。未改动原验收的两份二进制。

| 旧内部人工验收件 | 保留的 SHA-256 |
| --- | --- |
| Windows x64 安装程序 | `60e10c8437d31f02ceb469aac468c5f22c641cb08b17206afc78d9e5e864268d` |
| Windows x64 便携 ZIP | `b8977a65d04fe59e3b4f26ff326366ba07594d07605cf62e26272add734cd812` |

新分发件使用各自配套的 SHA-256。原内部人工验收覆盖旧包和相同业务功能，新分发包已核验包内告知、签名状态、隔离安装升级与卸载、包内 SQLite 和便携启动。 [GitHub 分发件校验值](RELEASE_NOTES_1.0.0-rc.1.md)

## 本轮验证结果

Windows x64 独立源码目录通过 `npm ci`、lint、typecheck、77 项单测和 `npm run build`。桌面、快递、知识、钓鱼、图书馆和 SQLite 的冒烟测试通过。Windows Release 构建和打包 SQLite 通过。隔离安装从 0.5.0 升级，确认已安装 MIT 声明与源码许可证一致，卸载后仍可读取测试 SQLite。重建便携版通过解压、告知检查和真实启动，应用和安装器均为 `NotSigned`。原有 Windows 实机未验条目保持记录。 [人工及系统验收](RELEASE_CHECKLIST.md)
