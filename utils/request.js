const USER_KEY = 'poop_user_v1'
const TOKEN_KEY = 'token'

function getAppSafe() {
  try {
    return getApp()
  } catch (e) {
    return null
  }
}

function getHostFromUrl(url) {
  const s = String(url || '').trim()
  if (!/^https?:\/\//i.test(s)) return ''
  const noProto = s.replace(/^https?:\/\//i, '')
  const hostPort = noProto.split('/')[0] || ''
  return hostPort.split(':')[0] || ''
}

function inferCloudHostingConfig(baseUrl) {
  const host = getHostFromUrl(baseUrl)
  if (!host || !/\.sh\.run\.tcloudbase\.com$/i.test(host)) {
    return {
      env: '',
      service: ''
    }
  }

  const prefix = host.replace(/\.sh\.run\.tcloudbase\.com$/i, '')
  const parts = prefix.split('-')
  const tail = parts.slice(-3)
  const canInferEnv = tail.length === 3 && tail.every(part => /^\d+$/.test(part))

  return {
    env: canInferEnv ? tail.join('-') : '',
    service: canInferEnv ? parts.slice(0, -3).join('-') : prefix
  }
}

function normalizeCloudHostingConfig(cloudHosting) {
  if (!cloudHosting) {
    return {
      env: '',
      service: ''
    }
  }

  if (typeof cloudHosting === 'string') {
    return {
      env: String(cloudHosting),
      service: ''
    }
  }

  return {
    env: String(cloudHosting.env || ''),
    service: String(cloudHosting.service || '')
  }
}

function getCloudHostingConfig(app) {
  const baseUrl = app && app.globalData && app.globalData.baseUrl ? String(app.globalData.baseUrl) : ''
  const inferred = inferCloudHostingConfig(baseUrl)
  const cloudHosting = normalizeCloudHostingConfig(
    app && app.globalData && app.globalData.cloudHosting ? app.globalData.cloudHosting : null
  )

  return {
    env: String(cloudHosting.env || inferred.env || ''),
    service: String(cloudHosting.service || inferred.service || '')
  }
}

function normalizePath(url, baseUrl) {
  const s = String(url || '').trim()
  if (!s) return '/'
  if (!/^https?:\/\//i.test(s)) {
    return s.startsWith('/') ? s : `/${s}`
  }

  const targetHost = getHostFromUrl(s)
  const baseHost = getHostFromUrl(baseUrl)
  if (!targetHost || (baseHost && targetHost !== baseHost)) return ''

  const noProto = s.replace(/^https?:\/\//i, '')
  const slashIndex = noProto.indexOf('/')
  return slashIndex >= 0 ? noProto.slice(slashIndex) : '/'
}

function wxRequest(fullUrl, options, header) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: fullUrl,
      method: options.method || 'GET',
      data: options.data || {},
      header,
      dataType: options.dataType,
      responseType: options.responseType,
      success(res) {
        resolve(res)
      },
      fail(err) {
        reject(err)
      }
    })
  })
}

function rawRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const app = getAppSafe()
    const token = options.skipAuth ? '' : wx.getStorageSync(TOKEN_KEY)
    const header = {
      'content-type': 'application/json',
      ...options.header
    }

    if (token) {
      header.Authorization = 'Bearer ' + token
    }

    const baseUrl = app && app.globalData && app.globalData.baseUrl ? String(app.globalData.baseUrl) : ''
    const fullUrl = /^https?:\/\//i.test(url) ? String(url) : (baseUrl + url)
    const cloudHosting = getCloudHostingConfig(app)
    const path = normalizePath(fullUrl, baseUrl)
    const method = String(options.method || 'GET').toUpperCase()
    const canUseContainer =
      !!path &&
      (method === 'GET' || method === 'POST') &&
      !!cloudHosting.env &&
      !!cloudHosting.service &&
      !!wx.cloud &&
      typeof wx.cloud.callContainer === 'function'

    if (canUseContainer) {
      wx.cloud.callContainer({
        config: {
          env: cloudHosting.env
        },
        path,
        method: options.method || 'GET',
        data: options.data || {},
        header: {
          ...header,
          'X-WX-SERVICE': cloudHosting.service
        },
        dataType: options.dataType,
        responseType: options.responseType,
        success(res) {
          resolve({
            ...res,
            statusCode: typeof res.statusCode === 'number' ? res.statusCode : 200
          })
        },
        fail(err) {
          wxRequest(fullUrl, options, header)
            .then(resolve)
            .catch(reject)
        }
      })
      return
    }

    wxRequest(fullUrl, options, header)
      .then(resolve)
      .catch(reject)
  })
}

function getErrorMessage(res) {
  const body = res && res.data ? res.data : {}
  const detail = Array.isArray(body.detail) ? body.detail : []
  const detailMsg = detail.length && detail[0] && detail[0].msg ? String(detail[0].msg) : ''
  return (
    body.message ||
    body.msg ||
    detailMsg ||
    (typeof body.detail === 'string' ? body.detail : '') ||
    `请求失败: ${res.statusCode}`
  )
}

function shouldSuppressToast(options, statusCode) {
  if (!options) return false
  if (options.suppressErrorToast) return true
  const silentStatusCodes = Array.isArray(options.silentStatusCodes) ? options.silentStatusCodes : []
  return typeof statusCode === 'number' && silentStatusCodes.includes(statusCode)
}

const request = (url, options = {}) => {
  return new Promise((resolve, reject) => {
    const app = getAppSafe()

    rawRequest(url, options)
      .then(res => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
        } else if (res.statusCode === 401) {
          wx.removeStorageSync(USER_KEY)
          wx.removeStorageSync(TOKEN_KEY)
          if (app && app.globalData) {
            app.globalData.userInfo = null
            app.globalData.isLoggedIn = false
          }
          if (!shouldSuppressToast(options, res.statusCode)) {
            wx.showToast({
              title: '请先登录',
              icon: 'none'
            })
          }
          reject(new Error('请先登录'))
        } else {
          const message = getErrorMessage(res)
          if (!shouldSuppressToast(options, res.statusCode)) {
            wx.showToast({
              title: message,
              icon: 'none'
            })
          }
          reject(new Error(message))
        }
      })
      .catch(err => {
        if (!options.suppressErrorToast) {
          wx.showToast({
            title: err && err.message ? err.message : '网络错误',
            icon: 'none'
          })
        }
        reject(err instanceof Error ? err : new Error('网络错误'))
      })
  })
}

request.raw = rawRequest
request.inferCloudHostingConfig = inferCloudHostingConfig

module.exports = request
