const { app, BrowserWindow, shell, Tray, Menu, dialog, nativeImage } = require('electron')
const path = require('path')

let win = null
let tray = null
// 标记「真的要退出」，区别于点窗口关闭按钮（那个只是最小化到托盘）
let isQuitting = false

const APP_TITLE = 'Small Browser'

function createWindow() {
  win = new BrowserWindow({
    width: 393,
    height: 600,
    autoHideMenuBar: true,
    title: APP_TITLE,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      sandbox: false,
      webviewTag: true
    }
  })

  // 新窗口/弹窗由系统浏览器处理
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // 点关闭按钮时不退出，询问是否最小化到托盘
  win.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()

    const response = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['最小化到托盘', '直接退出', '取消'],
      defaultId: 0,
      cancelId: 2,
      title: APP_TITLE,
      message: '要退出 ' + APP_TITLE + ' 吗？',
      detail: '选择「最小化到托盘」可在后台继续运行，双击托盘图标恢复窗口。'
    })

    if (response === 0) {
      win.hide()
    } else if (response === 1) {
      isQuitting = true
      app.quit()
    }
    // response === 2（取消）：什么都不做，窗口保持原样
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

app.whenReady().then(() => {
  createWindow()
  createTray()
})

app.on('window-all-closed', () => {
  // 有托盘时常驻后台，不在这里退出；退出统一走托盘菜单或关闭对话框
  if (process.platform === 'darwin') return
  if (isQuitting) app.quit()
})

app.on('activate', () => {
  showWindow()
})
