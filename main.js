const { app, BrowserWindow, shell, Tray, Menu, dialog, nativeImage, ipcMain } = require('electron')
const { autoUpdater } = require('electron-updater')
const fs = require('fs')
const path = require('path')

let win = null
let tray = null
// 标记「真的要退出」，区别于点窗口关闭按钮（那个只是最小化到托盘）
let isQuitting = false

const APP_TITLE = 'Small Browser'
const RELEASES_URL = 'https://github.com/TEPE2044/small-browser/releases/latest'
const SETTINGS_FILE = 'settings.json'
const CLOSE_BEHAVIORS = ['quit', 'minimize-to-tray']

let closeBehavior = 'quit'
let manualUpdateCheck = false
let notifyUpdateError = false
let updateCheckInProgress = false
let updateDownloadInProgress = false
let downloadedUpdate = null

function loadSettings() {
  const settingsPath = path.join(app.getPath('userData'), SETTINGS_FILE)

  try {
    const savedSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'))
    if (!savedSettings || !CLOSE_BEHAVIORS.includes(savedSettings.closeBehavior)) {
      throw new Error('Invalid closeBehavior in settings file')
    }
    closeBehavior = savedSettings.closeBehavior
  } catch (error) {
    if (error.code === 'ENOENT') return

    console.error('Unable to load settings:', error)
    dialog.showErrorBox(
      APP_TITLE,
      `无法读取设置文件，将使用默认的直接退出行为。\n\n${error.message}`
    )
  }
}

function saveCloseBehavior(value) {
  if (!CLOSE_BEHAVIORS.includes(value)) {
    throw new Error('Invalid close behavior')
  }

  const settingsPath = path.join(app.getPath('userData'), SETTINGS_FILE)
  fs.writeFileSync(settingsPath, JSON.stringify({ closeBehavior: value }, null, 2), 'utf8')
  closeBehavior = value
}

function isMainWindowSender(event) {
  return Boolean(
    win &&
    !win.isDestroyed() &&
    event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame
  )
}

ipcMain.handle('settings:get', (event) => {
  if (!isMainWindowSender(event)) throw new Error('Settings are only available to the main window')
  return { closeBehavior }
})

ipcMain.handle('settings:set-close-behavior', (event, value) => {
  if (!isMainWindowSender(event)) throw new Error('Settings are only available to the main window')
  saveCloseBehavior(value)
  return { closeBehavior }
})

ipcMain.on('updates:check', (event) => {
  if (!isMainWindowSender(event)) return
  checkForUpdates(true)
})

function createWindow() {
  win = new BrowserWindow({
    width: 393,
    height: 600,
    autoHideMenuBar: true,
    title: APP_TITLE,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      sandbox: false,
      webviewTag: true,
      preload: path.join(__dirname, 'host-preload.js')
    }
  })

  // 新窗口/弹窗由系统浏览器处理
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // 关闭行为由设置控制，默认直接退出。
  win.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()

    if (closeBehavior === 'minimize-to-tray') {
      win.hide()
    } else {
      isQuitting = true
      app.quit()
    }
  })

  win.loadFile(path.join(__dirname, 'index.html'))
}

function createTray() {
  // 托盘图标：优先 .ico（Windows 下清晰度更好），失败再退到 .png
  let icon = nativeImage.createFromPath(path.join(__dirname, 'icon.ico'))
  if (icon.isEmpty()) {
    icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png'))
  }
  icon = icon.resize({ width: 16, height: 16 })

  tray = new Tray(icon)
  tray.setToolTip(APP_TITLE)

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示窗口',
      click: () => showWindow()
    },
    {
      label: '检查更新',
      click: () => {
        showWindow()
        checkForUpdates(true)
      }
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])
  tray.setContextMenu(contextMenu)

  // 单击 / 双击托盘图标都恢复窗口（Windows 习惯是单击）
  tray.on('click', () => showWindow())
  tray.on('double-click', () => showWindow())
}

function showWindow() {
  if (!win) {
    createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function isPortableBuild() {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR)
}

function setTrayTooltip(text) {
  if (tray) tray.setToolTip(text)
}

function showUpdateDialog(options) {
  const parent = win && !win.isDestroyed() && win.isVisible() ? win : null
  return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options)
}

function showInfoDialog(message, detail) {
  return showUpdateDialog({
    type: 'info',
    buttons: ['好的'],
    defaultId: 0,
    title: APP_TITLE,
    message,
    detail
  })
}

async function promptPortableUpdate() {
  showWindow()
  const { response } = await showUpdateDialog({
    type: 'info',
    buttons: ['打开发布页', '关闭'],
    defaultId: 0,
    cancelId: 1,
    title: APP_TITLE,
    message: '便携版不支持自动更新',
    detail: '请从 GitHub Releases 下载新版本，替换旧的便携版文件。'
  })
  if (response === 0) shell.openExternal(RELEASES_URL)
}

async function promptDownloadUpdate(info) {
  showWindow()
  const { response } = await showUpdateDialog({
    type: 'info',
    buttons: ['下载更新', '稍后'],
    defaultId: 0,
    cancelId: 1,
    title: APP_TITLE,
    message: `发现新版本 ${info.version}`,
    detail: `当前版本 ${app.getVersion()}，是否现在下载更新？`
  })
  if (response !== 0) return

  updateDownloadInProgress = true
  notifyUpdateError = true
  setTrayTooltip(`${APP_TITLE} - 正在下载更新…`)
  autoUpdater.downloadUpdate().catch(() => {
    // 失败统一由 autoUpdater 的 error 事件处理
  })
}

async function promptRestartToInstall(info) {
  showWindow()
  const { response } = await showUpdateDialog({
    type: 'info',
    buttons: ['立即重启安装', '稍后'],
    defaultId: 0,
    cancelId: 1,
    title: APP_TITLE,
    message: `新版本 ${info.version} 已下载完成`,
    detail: '立即重启应用完成更新；选择「稍后」会在下次退出时自动安装。'
  })
  if (response !== 0) return

  isQuitting = true
  setImmediate(() => autoUpdater.quitAndInstall())
}

function checkForUpdates(manual) {
  if (!app.isPackaged) {
    if (manual) showInfoDialog('开发模式下不检查更新', '打包安装后才会检查新版本。')
    return
  }
  if (isPortableBuild()) {
    if (manual) promptPortableUpdate()
    return
  }
  if (downloadedUpdate) {
    if (manual) promptRestartToInstall(downloadedUpdate)
    return
  }
  if (updateCheckInProgress || updateDownloadInProgress) {
    if (manual) showInfoDialog('正在处理更新', '请稍候再试。')
    return
  }

  manualUpdateCheck = manual
  notifyUpdateError = manual
  updateCheckInProgress = true
  autoUpdater.checkForUpdates().catch(() => {
    // 失败统一由 autoUpdater 的 error 事件处理
  })
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => {
    updateCheckInProgress = true
  })

  autoUpdater.on('update-available', (info) => {
    updateCheckInProgress = false
    manualUpdateCheck = false
    notifyUpdateError = false
    promptDownloadUpdate(info)
  })

  autoUpdater.on('update-not-available', () => {
    updateCheckInProgress = false
    if (manualUpdateCheck) {
      showInfoDialog('当前已是最新版本', `版本 ${app.getVersion()}`)
    }
    manualUpdateCheck = false
    notifyUpdateError = false
  })

  autoUpdater.on('download-progress', (progress) => {
    updateDownloadInProgress = true
    setTrayTooltip(`${APP_TITLE} - 正在下载更新 ${Math.round(progress.percent)}%`)
  })

  autoUpdater.on('update-downloaded', (info) => {
    updateDownloadInProgress = false
    downloadedUpdate = info
    manualUpdateCheck = false
    notifyUpdateError = false
    setTrayTooltip(APP_TITLE)
    promptRestartToInstall(info)
  })

  autoUpdater.on('error', (error) => {
    const wasDownloading = updateDownloadInProgress
    const shouldNotify = notifyUpdateError || manualUpdateCheck
    updateCheckInProgress = false
    updateDownloadInProgress = false
    manualUpdateCheck = false
    notifyUpdateError = false
    setTrayTooltip(APP_TITLE)

    if (shouldNotify) {
      showUpdateDialog({
        type: 'error',
        buttons: ['好的'],
        defaultId: 0,
        title: APP_TITLE,
        message: wasDownloading ? '下载更新失败' : '检查更新失败',
        detail: (error && error.message) || String(error)
      })
    }
  })
}

// 刷新快捷键统一交给页面刷新活动标签，避免 Electron 默认菜单把整个外壳 Reload 掉
function bindReloadShortcuts(contents) {
  const type = contents.getType()
  if (type !== 'window' && type !== 'webview') return

  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return

    const key = input.key.toLowerCase()
    const mod = input.control || input.meta
    const isHardReload =
      (mod && input.shift && !input.alt && key === 'r') ||
      (key === 'f5' && input.control && !input.shift && !input.alt)
    const isReload =
      !isHardReload &&
      ((mod && !input.shift && !input.alt && key === 'r') ||
        (key === 'f5' && !input.control && !input.shift && !input.alt))

    if (!isReload && !isHardReload) return

    event.preventDefault()
    if (win && !win.isDestroyed()) {
      win.webContents.send('browser:reload-tab', isHardReload)
    }
  })
}

app.on('web-contents-created', (_event, contents) => bindReloadShortcuts(contents))

app.whenReady().then(() => {
  loadSettings()
  createWindow()
  createTray()
  setupAutoUpdater()

  if (app.isPackaged && !isPortableBuild()) {
    setTimeout(() => checkForUpdates(false), 3000)
  }
})

app.on('window-all-closed', () => {
  // 有托盘时常驻后台，不在这里退出；退出统一走托盘菜单或关闭对话框
  if (process.platform === 'darwin') return
  if (isQuitting) app.quit()
})

app.on('activate', () => {
  showWindow()
})
