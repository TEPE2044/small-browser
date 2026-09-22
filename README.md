# Small Browser

基于 Electron 的轻量多标签浏览器。窗口默认 393×600（手机比例），适合当个小工具常驻在桌面角落。

不追求替换系统浏览器，目标是把几个常看的内容站放在一个干净、不被广告弹窗打扰的小窗口里。(摸鱼专用)

## 功能

**多标签浏览**
点右上角 `+` 输入网址开新标签；双击已有标签可以改地址；标签上的 `×` 关闭。启动时不自动打开任何页面。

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
点窗口关闭按钮时弹出三选一：最小化到托盘 / 直接退出 / 取消。选最小化后进程继续在后台跑，托盘图标单击或双击都能恢复窗口，右键菜单可以退出。

## 快捷键

| 按键 | 作用 |
| --- | --- |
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

## 项目结构

```
main.js             主进程：窗口创建、托盘、关闭确认
preload.js          注入每个页面的链接守卫
index.html          全部界面与交互逻辑（内联样式和脚本）
icon.ico            Windows 图标（含 16~256 多尺寸）
icon.png            macOS 图标
tools/make_icon.py  图标生成脚本（需要 Pillow，改配色/形状后重跑）
```

应用本体只有三个源文件，没有框架、没有打包器、没有运行时依赖（除 Electron 本身）。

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

## 许可

MIT
