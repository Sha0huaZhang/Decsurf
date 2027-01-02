<div align="center">
    <img src="https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/images/Decsurf-icon-1024.png" alt="Logo" width="256" />
    <h1>Decsurf</h1>
</div>

# Decsurf

[English](./README.md) · **简体中文**

## 安装 Decsurf
### 1.通用 

从本仓库的 Release[点击此处前往](https://github.com/Sha0huaZhang/Decsurf/releases/latest) 下载适合你的系统的安装包即可 

### 2.macOS 

也可以用 Homebrew Cask 安装：  

```bash
brew tap sha0huazhang/decsurf
brew trust sha0huazhang/decsurf
brew install --cask decsurf
```

上面的命令会添加Tap、信任Tap、安装Cask。粘贴到终端执行即可。 

**macOS 第一次安装可能会被GateKeeper拦住，执行下列命令：**

```bash
xattr -dr com.apple.quarantine "/Applications/Decsurf.app"
```

也可以右键选择「仍要打开」（旧版本的macOS）或在「设置 —— 隐私与安全」滑到底部选择「仍要打开」（较新的macOS）

### 支持的操作系统

| 系统 | 版本 | 芯片 / 架构 | 安装包 |
| --- | --- | --- | --- |
| macOS | 13 Ventura 及以上 | Apple Silicon（arm64）/ Intel（amd64） | `Decsurf-<版本>-arm64.dmg`、`Decsurf-<版本>-amd64.dmg`、Homebrew Cask |
| Windows | 10 及以上 | x64 | `Decsurf-<版本>.exe`（NSIS 安装包） |
| Linux | 仍在维护的发行版（Ubuntu 22.04+、Debian 12+、Fedora 等） | x64 | `Decsurf-<版本>.AppImage`、`Decsurf-<版本>.deb` |
| iOS / iPadOS | 15.0 及以上 | arm64 | `Decsurf-<版本>.ipa` / `.tipa`（TrollStore 或开发者证书） |

- 系统版本下限由 Electron 45 决定（macOS 13、Windows 10）。
- 只打了上表这些架构：Windows on ARM、Linux arm64、Android 目前都没有包。
- Linux 的 AppImage 需要 FUSE 2（`sudo apt install libfuse2`），或者加 `--appimage-extract-and-run` 直接跑。
- 底图瓦片来自第三方在线服务：看过的瓦片会自动缓存，也能在「离线地图」里按档次下载到本机；断网时已缓存的部分照常显示，没缓存到的区域会空白。

## 简介

⚠️下列演示图片**均为虚构**，请注意甄别⚠️ 

**极高的还原度** 

![还原度对照](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share9.png)

![示例图片1](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share1.png)

![示例图片2](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share2.png)

**数据随心更改，怎么画，你来定**

![示例图片3](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share3.png)


**编辑预览双模式，改完即看**  

(原谅我暂时没拍这张图)  

**自动保存，绝不让每一个记录丢失**  

(原谅我暂时没拍这张图)  

**亲手参与路径图绘制，体验当气象预报员的乐趣**

![示例图片4](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share4.png)

**强度不合心意？你来决定**

![示例图片5](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share5.png)

**某个台风让你遗憾？我们改写历史！**  

(原谅我暂时没拍这张图)  

**官方只有西北太平洋？我们带来全球海域！**  

![示例图片6](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share6.png)

**进口台风路径被截断？我们来补全！**  

(原谅我暂时没拍这张图)  

**多个机构结果不一致？我们来对比**

![示例图片7](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share7.png)

![示例图片8](https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/share/share8.png)

**想要的路径已被别人编辑好？导入文件，一键预览！**  

**其他功能，尽在探索！**  

## 快捷键

| 操作 | macOS | Windows / Linux | 触屏（iPhone / iPad） |
| --- | --- | --- | --- |
| 撤销 | `⌘Z` | `Ctrl+Z` | — |
| 重做 | `⇧⌘Z` | `Ctrl+Shift+Z` | — |
| 给选中的轨迹点添加登陆点 | `⌥F` | `Alt+F` | 长按这个点后点「添加登陆点」 |
| 删除选中的轨迹点 | `Delete` / `⌫` | `Delete` / `Backspace` | 长按这个点后点「删除该点」 |
| 打开轨迹点菜单 | 在点上右键 | 在点上右键 | 长按这个点 |
| 添加轨迹点 | 双击地图空白处 | 双击地图空白处 | 连点两下地图空白处，或长按空白处 → 在此添加轨迹点 |
| 在地图中心添加轨迹点 | `⌥A` | `Alt+A` | — |
| 关闭菜单 | `Esc` | `Esc` | 点别处 |
| 调整地图 / 编辑区比例 | 拖分隔条，双击还原 | 拖分隔条，双击还原 | 上下拖分隔条 |

登陆点不必压在轨迹点上：右键（触屏长按）地图空白处 →「在此添加登陆点」；没选中轨迹点时按 `⌥F` 则落在屏幕中心。对同一个点再按一次 `⌥F`，会把刚加的那个登陆点撤掉。

## 开发者
### 技术栈
使用 **SQL** 管理数据、**TypeScript** 和 **Electron** 渲染图形界面。

## 注意事项

1.由此模拟器生成的内容仅供娱乐，切勿用于资料、证据等，切勿声明或假称其为官方发布。  
2.转发、发帖或做视频时，请务必标注「模拟」「虚构」等措辞，不要让人误以为是真实台风过程。  
3.本工具与福建省海洋预报台及任何气象机构都无关，页面仅为样式参考；编号与名称沿用习惯，不是官方发布，也不是真实台风。  
4.数据只存在你自己的设备里（应用数据目录中的 SQLite），不会上传；换设备或重装前请先用「导出 JSON」备份。  
5.历史个例取自 JMA best track、NOAA IBTrACS 等公开资料，换算成北京时后仍可能有出入，仅供参考。  
6.底图瓦片来自第三方在线服务，已缓存（看过或下载过）的瓦片断网也能看，没缓存到的区域断网时会空白，属正常现象。

## 许可证

本软件使用 **Apache-2.0** 许可证，[点击阅读](./LICENSE)。

## Free

**Free Software** 指的是自由而不是免费 —— 不过我们既自由又免费！  

本软件是自由软件，你有**修改、分发**等权利。  

本软件**完全免费**。
