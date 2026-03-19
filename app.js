const USER_KEY = 'poop_user_v1'
const TOKEN_KEY = 'token'
const BASE_URL_KEY = 'poop_base_url_v1'
const MOCK_OPENID_KEY = 'poop_mock_openid_v1'

function getPlatform() {
  try {
    return wx.getSystemInfoSync().platform
  } catch (e) {
    return ''
  }
}

function getHostFromBaseUrl(baseUrl) {
  const s = String(baseUrl || '').trim()
  const noProto = s.replace(/^https?:\/\//i, '')
  const hostPort = noProto.split('/')[0] || ''
  return hostPort.split(':')[0] || ''
}

function isPrivateHost(host) {
  const h = String(host || '').toLowerCase()
  if (!h) return false
  if (h === 'localhost' || h === '127.0.0.1') return true
  if (h.startsWith('192.168.')) return true
  if (h.startsWith('10.')) return true
  if (h.startsWith('172.')) {
    const parts = h.split('.').map(v => parseInt(v, 10))
    if (parts.length >= 2 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
  }
  return false
}

function getOrCreateMockOpenid() {
  const existing = wx.getStorageSync(MOCK_OPENID_KEY)
  if (existing) return String(existing)
  const v = `${Date.now()}_${Math.floor(Math.random() * 1e9)}`
  wx.setStorageSync(MOCK_OPENID_KEY, v)
  return v
}

App({
  onLaunch() {
    const storedBaseUrl = wx.getStorageSync(BASE_URL_KEY)
    if (storedBaseUrl) {
      this.globalData.baseUrl = String(storedBaseUrl)
    }
    // 检查登录状态
    this.checkLoginStatus()
    if (!this.globalData.isLoggedIn) {
      this.ensureLoggedIn().catch(() => {})
    }
  },

  checkLoginStatus() {
    const userInfo = wx.getStorageSync(USER_KEY)
    const token = wx.getStorageSync(TOKEN_KEY)
    this.globalData.userInfo = userInfo || null
    this.globalData.isLoggedIn = !!token
  },

  ensureLoggedIn() {
    if (this.globalData.isLoggedIn) {
      return Promise.resolve(this.globalData.userInfo || null)
    }
    const token = wx.getStorageSync(TOKEN_KEY)
    if (token) {
      this.globalData.isLoggedIn = true
      const userInfo = wx.getStorageSync(USER_KEY) || null
      this.globalData.userInfo = userInfo
      return Promise.resolve(userInfo)
    }
    if (this._loginPromise) return this._loginPromise
    this._loginPromise = this.login({})
      .catch(err => {
        throw err
      })
      .finally(() => {
        this._loginPromise = null
      })
    return this._loginPromise
  },

  login(loginData) {
    return new Promise((resolve, reject) => {
      const doRequest = (wxCode) => {
        wx.request({
          url: `${this.globalData.baseUrl}/auth/login`,
          method: 'POST',
          data: {
            phoneCode: '',
            nickName: '',
            wxCode,
            code: wxCode
          },
          header: {
            'content-type': 'application/json'
          },
          success: res => {
            if (!(res.statusCode >= 200 && res.statusCode < 300)) {
              const body = res.data || {}
              const detail = Array.isArray(body.detail) ? body.detail : []
              const detailMsg =
                detail.length && detail[0] && detail[0].msg ? String(detail[0].msg) : ''
              const msg =
                body.message ||
                body.msg ||
                detailMsg ||
                (typeof body.detail === 'string' ? body.detail : '') ||
                `请求失败: ${res.statusCode}`
              reject(new Error(msg))
              return
            }

            const body = res.data || {}
            const token =
              body.token ||
              body.access_token ||
              body.accessToken ||
              (body.data && body.data.token) ||
              (body.data && (body.data.access_token || body.data.accessToken)) ||
              (body.result && body.result.token) ||
              (body.result && (body.result.access_token || body.result.accessToken)) ||
              ''
            const userInfo =
              body.user ||
              body.userInfo ||
              (body.data && (body.data.user || body.data.userInfo)) ||
              (body.result && (body.result.user || body.result.userInfo)) ||
              null

            if (!token) {
              reject(new Error('token missing in response'))
              return
            }

            wx.setStorageSync(TOKEN_KEY, token)
            const nextUserInfo = userInfo || null
            if (nextUserInfo) {
              wx.setStorageSync(USER_KEY, nextUserInfo)
            }
            this.globalData.userInfo = nextUserInfo

            this.globalData.isLoggedIn = true
            resolve(nextUserInfo)
          },
          fail: err => {
            reject(new Error('网络错误'))
          }
        })
      }

      const platform = getPlatform()
      const host = getHostFromBaseUrl(this.globalData.baseUrl)
      const shouldMock = platform === 'devtools' || isPrivateHost(host)
      if (shouldMock) {
        const mockOpenid = getOrCreateMockOpenid()
        doRequest(`mock:${mockOpenid}`)
        return
      }

      wx.login({
        success: loginRes => {
          const wxCode = loginRes.code
          if (!wxCode) {
            reject(new Error('wx.login code missing'))
            return
          }
          doRequest(wxCode)
        },
        fail: err => {
          reject(new Error('wx.login 失败'))
        }
      })
    })
  },

  logout() {
    wx.removeStorageSync(USER_KEY)
    wx.removeStorageSync(TOKEN_KEY)
    this.globalData.userInfo = null
    this.globalData.isLoggedIn = false
  },

  setBaseUrl(url) {
    const v = String(url || '')
    this.globalData.baseUrl = v
    wx.setStorageSync(BASE_URL_KEY, v)
  },

  globalData: {
    userInfo: null,
    isLoggedIn: false,
    baseUrl: 'https://poop-backend-234375-9-1316913482.sh.run.tcloudbase.com' // 已经替换了云托管外网地址
  }
})
