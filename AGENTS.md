# AGENTS.md

Sha0huaZhang 的写作与发布习惯，改东西之前先读这份。

## README

- 中英文两份，互相链接：
  - `README.md`（英文）标题下写 `**English** · [简体中文](./README-zh.md)`
  - `README-zh.md`（中文）标题下写 `[English](./README.md) · **简体中文**`
- 中文那份是用户自己写的，**不要改写他的句子**；英文是它的逐句直译，尽量保留他的语气和用词：
  `GateKeeper` 的拼写、`Tap`/`Cask` 首字母大写、行尾两个空格换行、`——` 这种破折号。
- 英文里的链接文字每个单词首字母大写（Title Case），例如 `[Click Here To Go]`。
- `**…**` 加粗要成对，别留半个。
- 不要主动去写 README 的内容（会破坏用户的灵感），只有用户明确要求时才动。

## 截图（share/）

- 截图放 `share/shareN.png`，N 从 1 递增（`share1.png`、`share2.png`…），一律 PNG、2560×1512；
  原来是 TIFF 的先转成 PNG，GitHub 不会内嵌渲染 `.tif`。
- README 里**直接内嵌展示**（`![…]`），不要写成链接。
- 图片地址按语言分两套（用户明确要求）：
  - `README-zh.md`（面向大陆用户，`raw.githubusercontent.com` 不通）用 jsDelivr 绝对地址：
    `![示例图片1](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share1.png)`
  - `README.md`（面向国外用户）用相对路径：
    `![Example Image 1](./share/share1.png)`
- 每张图独占一段（图片之间空一行），否则会挤在同一行。

## 提交与推送

- 提交信息用英文祈使句，末尾带 trailer：

  ```
  Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>
  ```

- 网络会时好时坏，两个口子都备着：
  - 直连：`git -c http.proxy= push origin main` / `git pull --rebase origin main`
  - 代理：`git push-proxy origin main` / `git pull-proxy --rebase origin main`（走 `~/.gitconfig` 里的 `proxy = http://…`；
    这个代理经常连不上，直连不通时再试它，反之亦然）
- 推送前先拉一次（`--rebase`）——用户可能同时在 GitHub 网页上改文件；被拒了就 pull 完再推。

## 版本与发布

- 版本号三处保持一致：`package.json`、`package-lock.json`、`ios/project.yml` 的 `MARKETING_VERSION`。
- 推 tag `vX.Y.Z` 会触发 `.github/workflows/desktop.yml`：构建 macOS dmg、Windows nsis、Linux AppImage + deb，
  并创建标题为 `X.Y.Z (preview)` 的 Release，资产名固定 `Decsurf-<版本>.<ext>`
  （`build.artifactName = ${productName}-${version}.${ext}`）。
- iOS 的 ipa 不在 CI 里：本地跑 `Scripts/package-ipa.sh`，再把 `ipa/Decsurf-<版本>.ipa` 和同名 `.tipa` 传进 Release。
- Homebrew Cask 在独立仓库 `homebrew-decsurf`：升版本时改 `Casks/decsurf.rb` 的 `version` 与 `sha256`
  （sha256 用 `gh api repos/Sha0huaZhang/Decsurf/releases/tags/v<版本>` 里 dmg 的 `digest`）。

## 本机

- 网页调试：`npm run dev`（http://localhost:5199）。
- 桌面版：`npm run app:dist`，装到 `/Applications/Decsurf.app`。
- Electron 下载卡住时（本机连 GitHub 不稳），可以复用 `release/mac-arm64/Decsurf.app`，
  只重打 `app.asar`：`npx asar pack <staging> .../Contents/Resources/app.asar`，
  staging 里放 `dist/`、`electron/`、`package.json`、`node_modules/{leaflet,sql.js}`。
