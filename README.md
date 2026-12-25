# Small Browser

基于 Electron 的轻量多标签袖珍浏览器。窗口默认 393×600（手机比例），适合当个小工具常驻在桌面角落。

不追求替换系统浏览器，目标是把几个常看的内容站放在一个干净、不被广告弹窗打扰的小窗口里。(摸鱼专用)

## 功能

**多标签浏览**
点右上角 `+` 输入网址开新标签；双击已有标签可以改地址；标签上的 `×` 关闭。启动时不自动打开任何页面。标题过长时自动截断显示 `...`，悬停可看完整标题，不会挤占右侧按钮。

**刷新**
标签栏右侧有刷新按钮和硬刷新按钮（带闪电标记）。刷新走 `webview.reload()`，硬刷新走 `webview.reloadIgnoringCache()` 忽略缓存。没有标签页时两个按钮自动禁用。快捷键同样可用，且统一刷新当前标签，不会误重载整个窗口。

**自动更新**
Windows 安装版启动 3 秒后静默检查 GitHub Releases 上的新版本；发现新版本时询问是否下载，下载完成后提示立即重启安装（选择「稍后」则下次退出时自动安装）。可以在主页「新建标签页」下方或顶部齿轮按钮打开设置，点击「检查更新」手动检查；托盘右键菜单也保留该入口。

- 需要仓库公开发布 Release，客户端才能读取 `latest.yml`
- 只有 NSIS 安装版支持；便携版会提示去 Releases 手动下载
- 1.3.0 及更早版本没有内置更新器，需要手动安装一次 1.4.0 及以后版本

**链接守卫**
很多内容站点的链接带 `target="_blank"`，或者用 `window.open` 开新窗口。默认行为会跳到系统浏览器，把用户从这个小窗口里"踢出去"。`preload.js` 在页面脚本执行前注入，把这些跳转改成当前标签内导航：

- 移除所有 `a[target="_blank"]`（含 SPA 动态插入的，用 `MutationObserver` 兜住）
- 劫持 `window.open` 改为当前页导航
- 顺带处理 `form[target="_blank"]`
- 主进程侧还有一层 `new-window` 事件兜底

**历史记录**
`localStorage` 持久化，关掉应用再开还在。打开新建标签的弹窗时会自动展开历史列表：

- 输入时实时过滤，同时匹配网址和标题（中文标题也能搜）
- `↑` `↓` 在列表里移动并回填到输入框，`Enter` 直接选中
- 同一个网址重复访问只占一条，会被提到最前
- 上限 100 条，超出自动裁掉最旧的
- 可一键清空

**托盘常驻**
设置中可以选择关闭窗口时「直接退出」或「最小化到托盘」，默认直接退出。最小化后进程继续在后台运行，托盘图标单击或双击都能恢复窗口，右键菜单可以检查更新或退出。设置保存在应用的用户数据目录中。

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `Ctrl/Cmd + R` / `F5` | 刷新当前标签 |
| `Ctrl/Cmd + Shift + R` / `Ctrl + F5` | 硬刷新当前标签（忽略缓存） |
| `Ctrl/Cmd + W` | 关闭当前标签 |
| `↑` `↓` | 在历史列表里移动（仅在弹窗打开时） |
| `Enter` | 提交输入的网址；历史列表有高亮项时优先选中它 |
| `Esc` | 分层退出：先收历史面板，再按才关闭弹窗 |

## 开发

需要 Node 18+ 和 pnpm。

```bash
pnpm install
pnpm start
```

国内网络建议配镜像，否则 Electron 二进制可能下不动：

```bash
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
pnpm install --registry=https://registry.npmmirror.com
```

> 如果安装后 `node_modules/electron/dist/` 不存在、启动报 `Cannot read properties of undefined (reading 'whenReady')`，
> 说明 pnpm 跳过了 Electron 的 postinstall。确认 `package.json` 的 `pnpm.onlyBuiltDependencies`
> 里**同时**列了 `electron` 和 `electron-winstaller` —— 这个字段会覆盖 `pnpm-workspace.yaml` 里的同名配置。

没有任何构建步骤：源码就是最终产物，改完 `index.html` 直接重启即可生效。

## 打包

```bash
pnpm build            # Windows NSIS 安装包
pnpm build:portable   # Windows 单文件便携版
pnpm build:mac        # macOS DMG（未签名）
```

macOS 打包也可以走 GitHub Actions，推送到 `main` 或手动触发 `.github/workflows/build-dmg.yml`，产物在 Actions 的 artifact 里。

### 发布与自动更新

Windows 自动更新使用 `electron-updater` + GitHub Releases。发布步骤：

```bash
# 先把 package.json 的 version 改成要发布的版本，提交
git tag v1.4.1
git push origin v1.4.1
```

推送 `v*` tag 会触发 `.github/workflows/release.yml`：校验 tag 与 `package.json` 版本一致，先构建 NSIS 安装包，再用单次 GitHub CLI 命令创建 Release 并一并上传安装包、`.blockmap` 和 `latest.yml`，避免并发创建重复 Release。若同 tag 的 Release 已存在，则补齐并覆盖这些发布文件。手动触发该 workflow 只构建并上传 artifact，不发布。

发布配置写在 `package.json` 的 `build.publish`（provider `github`，owner `TEPE2044`，repo `small-browser`，`releaseType: "release"`）。客户端更新检查直接读取 GitHub Release 的 `latest.yml`，因此仓库和 Release 需要是公开的；如果以后改成私有仓库，需要换成带认证的更新源。

### 体积

Electron 运行时是大头，应用代码本身可以忽略（几个源文件打成 asar 后只有几十 KB，`electron-updater` 及其依赖也只有几 MB）。裁剪前 `win-unpacked` 的构成：

| 组成 | 未压缩 |
| --- | --- |
| `electron.exe` | 190 MB |
| `locales/`（55 个语言包） | 42 MB |
| `LICENSES.chromium.html` | 11 MB |
| `icudtl.dat` | 10 MB |
| DLL（ANGLE / D3D / ffmpeg 等） | ~25 MB |
| **合计** | **273 MB** |

已做的唯一裁剪是 `build.electronLanguages: ["zh-CN", "en-US"]`，只保留中英文语言包（42 MB → 996 KB）：

| 产物 | 裁剪前 | 裁剪后 | 变化 |
| --- | --- | --- | --- |
| NSIS 安装包 | 77.2 MB | **70.1 MB** | −7.1 MB（−9.2%） |
| Portable 单文件 | 69.9 MB | **63.4 MB** | −6.4 MB（−9.2%） |

语言包省下的 42 MB 未压缩空间，在安装包里只抵掉 7 MB —— 因为 `.pak` 本身已经是紧凑的二进制资源，LZMA 二次压缩榨不出多少。

**再往下压的选项，以及为什么没做：**

- `compression: "maximum"` —— electron-builder 官方文档原话是"没有明显的体积差异，只会增加构建时间"，所以没启用
- 删 `LICENSES.chromium.html`（省 1 MB 左右）—— Chromium 的 BSD 许可要求随分发保留版权声明，留着
- 删 `d3dcompiler_47.dll` / `vk_swiftshader.dll` / `libGLESv2.dll`（能省十几 MB）—— 这些是渲染后端，删了在没独显或老显卡的机器上可能直接起不来
- 剩下的大头是 `electron.exe`（190 MB，Chromium 主体），除非自编译 Electron 或换运行时，否则动不了

**结论**：Electron 应用的下限大约就是 60~70 MB。想要个位数 MB 的包只能换成用系统 WebView 的方案（Tauri、Wails 之类），代价是外壳要重写，而且拿不到多 webview + 脚本注入的能力。

## 项目结构

```
main.js                          主进程：窗口创建、托盘、关闭确认、刷新快捷键、自动更新
host-preload.js                  主窗口预加载：把主进程拦截的刷新快捷键事件转给页面
preload.js                       注入每个页面的链接守卫
index.html                       全部界面与交互逻辑（内联样式和脚本）
icon.ico                         Windows 图标（含 16~256 多尺寸）
icon.png                         macOS 图标
tools/make_icon.py               图标生成脚本（需要 Pillow，改配色/形状后重跑）
.github/workflows/release.yml    Windows 打 tag 自动发布 + 生成自动更新文件
```

应用本体只有四个源文件，没有框架、没有打包器；运行时依赖只有 Electron 和 `electron-updater`。

## 设计说明

### 为什么用 preload 而不是 executeJavaScript

早期版本是在 webview 的 `did-finish-load` 事件里调 `executeJavaScript` 注入脚本。两个问题：

1. **时机太晚** —— 页面自己的脚本可能已经调过 `window.open` 了
2. **SPA 场景会漏** —— `did-finish-load` 在客户端路由跳转时不会重新触发，注入的守卫就失效了

preload 在页面任何脚本之前运行，且每个文档加载都执行，两个问题一起解决。

### 图标为什么要做两套

图标在系统托盘里是 16×16。第一版用"细线地球"（圆环 + 经线 + 赤道 + 纬线），在 32px 以上很好看，但缩到 16px 直接糊成一团灰点。

所以按尺寸分层出图：16/24px 用简化版（实心球 + 只挖赤道），32px 以上用完整版（多一条经线椭圆）。ICO 格式允许每个尺寸存不同的位图，正好用上。

生成脚本在 `tools/make_icon.py`，改配色或形状直接改它重跑即可（需要 Pillow）。

### 已知取舍

- 历史记录按 **URL** 去重，同一个网址不管标题怎么变都只占一条。想要"完整访问流水"的话需要改 `recordHistory`。
- `localStorage` 的键名还是 `sb.history`（项目改名前的旧名）。改名会导致已有历史丢失，所以没动。
- 窗口尺寸写死在 `main.js` 里，没有做成可配置项。
- 自动更新只覆盖 Windows NSIS 安装版：便携版 electron-updater 不支持，macOS DMG 未签名也没配置更新通道。

## 许可

MIT
