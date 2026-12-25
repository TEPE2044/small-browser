// host-preload.js —— 主窗口（index.html）的预加载脚本
// 只向页面暴露「刷新当前标签」的事件订阅，供主进程拦截快捷键后回调。
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('smallBrowser', {
  onReloadActiveTab(callback) {
    if (typeof callback !== 'function') return
    ipcRenderer.on('browser:reload-tab', (_event, ignoreCache) => callback(Boolean(ignoreCache)))
  }
})
