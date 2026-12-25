// host-preload.js —— 主窗口（index.html）的预加载脚本
// 仅暴露主窗口所需的刷新、设置和更新检查接口。
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('smallBrowser', {
  getSettings() {
    return ipcRenderer.invoke('settings:get')
  },
  setCloseBehavior(value) {
    return ipcRenderer.invoke('settings:set-close-behavior', value)
  },
  checkForUpdates() {
    ipcRenderer.send('updates:check')
  },
  onReloadActiveTab(callback) {
    if (typeof callback !== 'function') return
    ipcRenderer.on('browser:reload-tab', (_event, ignoreCache) => callback(Boolean(ignoreCache)))
  }
})
