// preload.js —— 运行在每个 <webview> 内的页面前置脚本
// 目的：把「新窗口打开」的链接收敛到当前 webview 内导航，避免弹出系统浏览器或空白窗口。
//
// 相比原来的 executeJavaScript + did-finish-load 方案，preload 的优势：
// 1. 在页面任何脚本执行之前运行，更早、更可靠
// 2. 不受 SPA 客户端路由影响（did-finish-load 在 SPA 内跳转时不会重复触发）
// 3. 注入失败不会影响页面本身

;(function () {
  'use strict'

  // 单页环境下同域文档可能被复用，用标记避免重复安装
  if (window.__sbLinkGuardInstalled) return
  window.__sbLinkGuardInstalled = true

  var BLANK_TARGET = '_blank'

  /** 去掉所有 a[target="_blank"]，让链接在当前页打开 */
  function stripBlankTargets(root) {
    var scope = root || document
    var links = scope.querySelectorAll('a[target="' + BLANK_TARGET + '"]')
    for (var i = 0; i < links.length; i++) {
      links[i].removeAttribute('target')
    }
  }

  /** 拦截 window.open，改为当前页内导航 */
  function patchWindowOpen() {
    window.open = function (url) {
      if (url && url !== 'about:blank') {
        try {
          window.location.href = String(url)
        } catch (err) {
          /* 忽略非法 URL */
        }
      }
      return null
    }
  }

  /** 监听后续动态插入的链接（SPA 页面） */
  function observeMutations() {
    if (!document.documentElement) return

    var observer = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes
        for (var j = 0; j < added.length; j++) {
          var node = added[j]
          if (node.nodeType !== 1) continue
          if (node.matches && node.matches('a[target="' + BLANK_TARGET + '"]')) {
            node.removeAttribute('target')
          }
          stripBlankTargets(node)
        }
      }
    })

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['target']
    })
  }

  /** 兜底：拦截 form 的 target="_blank" 提交 */
  function stripFormTargets() {
    var forms = document.querySelectorAll('form[target="' + BLANK_TARGET + '"]')
    for (var i = 0; i < forms.length; i++) {
      forms[i].removeAttribute('target')
    }
  }

  function install() {
    patchWindowOpen()
    stripBlankTargets()
    stripFormTargets()
    observeMutations()
  }

  // 页面已在解析中就等 DOM 可用，否则直接装
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install, { once: true })
    // 同时尽早劫持 window.open，防止页面头部脚本先行调用
    patchWindowOpen()
  } else {
    install()
  }
})()
