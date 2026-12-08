# 手动发布 Recall Garden 到 GitHub

`Domuna/Recall-Garden` 目前为 **Private**，`v1.0.0-rc.1` 已发布为 **Pre-release**。许可证为 [MIT](../LICENSE)。前两节保留首次导入与预发布的操作说明，仓库可见性由所有者确认。 [已发布候选版](https://github.com/Domuna/Recall-Garden/releases/tag/v1.0.0-rc.1) · [发布验收清单](RELEASE_CHECKLIST.md)

## 1. 导入独立源码目录

发布输入为项目外的 `Recall-Garden-GitHub`。它只有审核后的源码、测试、文档及素材。原开发仓库的历史含早期提交身份，应保留在原项目和本地归档。首次导入前检查文件列表。

1. 在 GitHub 创建 `Domuna/Recall-Garden`，选择 **Private**。用空仓库导入，省略 GitHub 自动生成的 README、`.gitignore` 和许可证，因为源码已经包含它们。 [导入现有源码](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
2. 进入独立的 `Recall-Garden-GitHub` 目录并执行 `git init -b main`。从 GitHub 邮箱设置复制账号专用的 noreply 地址。下列 `git config --local` 只作用于新仓库。

   ```powershell
   git init -b main
   git config --local user.name Domuna
   git config --local user.email '<你的 GitHub noreply 地址>'
   git var GIT_AUTHOR_IDENT
   git var GIT_COMMITTER_IDENT
   git add .
   git diff --cached --stat
   git commit -m 'Prepare Recall Garden 1.0.0-rc.1'
   ```

3. 核对初始提交与独立源码目录一致，将它推送到空的私有仓库。仅推送这个新仓库的 `main`。

   ```powershell
   git remote add origin https://github.com/Domuna/Recall-Garden.git
   git remote -v
   git push -u origin main
   ```

公开快照不附带旧历史。跨版本性能对比脚本中的旧基线和历史原型继续从原开发仓库或本地归档读取。单元测试、开发启动与构建可在独立源码运行。

## 2. 预备 `v1.0.0-rc.1` Release

1. 在私有仓库进入 **Releases → Draft a new release**，创建标签 `v1.0.0-rc.1`，目标选审核后的源码提交，勾选 **This is a pre-release**。
2. 使用项目外 `Recall-Garden-Release/RELEASE_NOTES.md` 作说明。上传同目录的 `Recall-Garden-1.0.0-rc.1-win-x64-setup.exe`、`Recall-Garden-1.0.0-rc.1-win-x64-portable.zip` 和 `SHA256SUMS.txt`。可将 `RELEASE_NOTES.md` 同时作为附件。候选版附件内含 MIT 和第三方告知。避免混入同版本号的早期内部验收文件。 [候选版发布说明](RELEASE_NOTES_1.0.0-rc.1.md)
3. 保存草稿，复核初始提交、徽章、图片、附件名、SHA-256、未签名说明与已知限制。由用户决定何时发布预发布版。 [GitHub Release 与预发布](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

## 3. 从 Private 转为 Public

当前下载页已对拥有仓库访问权限的 GitHub 账号开放。所有者确认公开后，可在仓库设置的 **Danger Zone → Change repository visibility** 改成 **Public**，再用未登录窗口复查下载。正式 `1.0.0` 另行授权。 [候选版下载页](https://github.com/Domuna/Recall-Garden/releases/tag/v1.0.0-rc.1) [仓库可见性说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)

## 本地打包复验

Windows 分发构建使用 NSIS 3.13，将 `RECALL_GARDEN_MAKENSIS` 指向 `makensis.exe` 后执行 `npm run release:win`。隔离升级测试另用 `RECALL_GARDEN_BASELINE_PAYLOAD` 指向 0.5.0 解包目录。 [NSIS 官方分发与 SHA-256](https://sourceforge.net/projects/nsis/files/NSIS%203/3.13/nsis-3.13.zip/download)
