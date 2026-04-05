const USER_KEY = 'poop_user_v1'
const TOKEN_KEY = 'token'
const BASE_URL_KEY = 'poop_base_url_v1'
const MOCK_OPENID_KEY = 'poop_mock_openid_v1'
const CLOUD_HOSTING_ENV = 'fastapi-2gimmxud3d4ef3e5'
const CLOUD_HOSTING_SERVICE = 'poop-backend'
const DEFAULT_PROFILE_NICKNAME = '噗噗'
const backendConfig = require('./backend.config')
const request = require('./utils/request')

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

function getDefaultCloudHostingConfig(baseUrl, currentCloudHosting) {
  const inferred = request.inferCloudHostingConfig(baseUrl)
  if (!inferred.env && !inferred.service) {
    return {
      env: '',
      service: ''
    }
  }
  const current = normalizeCloudHostingConfig(currentCloudHosting)
  return {
    env: current.env || inferred.env || CLOUD_HOSTING_ENV || '',
    service: current.service || inferred.service || CLOUD_HOSTING_SERVICE || ''
  }
}

function getConfiguredBackend() {
  const config = backendConfig && typeof backendConfig === 'object' ? backendConfig : {}
  const targets = config.targets && typeof config.targets === 'object' ? config.targets : {}
  const activeTarget = String(config.activeTarget || '').trim()
  const target = (activeTarget && targets[activeTarget]) || targets.cloud || null
  const baseUrl = String(target && target.baseUrl ? target.baseUrl : '').trim().replace(/\/+$/, '')
  return {
    baseUrl,
    cloudHosting: getDefaultCloudHostingConfig(baseUrl, target && target.cloudHosting ? target.cloudHosting : null),
    useStoredBaseUrl: !!config.useStoredBaseUrl
  }
}

function normalizeProfileNickname(nickname) {
  const raw = String(nickname || '').trim()
  const replaced = raw ? raw.replace(/微信用户/g, DEFAULT_PROFILE_NICKNAME).trim() : ''
  if (!replaced || /^[?？]+$/.test(replaced)) {
    return DEFAULT_PROFILE_NICKNAME
  }
  return replaced || DEFAULT_PROFILE_NICKNAME
}

function getUserNickname(userInfo) {
  if (!userInfo) return ''
  return String(
    userInfo.wechatNickName ||
    userInfo.wechatNickname ||
    userInfo.nickname ||
    userInfo.nickName ||
    ''
  ).trim()
}

function getUserAvatarUrl(userInfo) {
  if (!userInfo) return ''
  return String(
    userInfo.avatarUrl ||
    userInfo.avatar ||
    userInfo.wechatAvatarUrl ||
    ''
  ).trim()
}

function normalizeUserInfo(userInfo) {
  if (!userInfo) return null
  const nickName = normalizeProfileNickname(getUserNickname(userInfo))
  const avatarUrl = getUserAvatarUrl(userInfo)
  return {
    ...userInfo,
    nickName,
    nickname: nickName,
    avatarUrl,
    avatar: avatarUrl || userInfo.avatar || ''
  }
}

function isProfileApiMissingError(err) {
  if (!err) return false
  const message = String(err.message || err.errMsg || '').toLowerCase()
  return message.includes('not found') || message.includes('404')
}

function mergeUserInfo(currentUserInfo, incomingUserInfo, overrideUserInfo) {
  const current = normalizeUserInfo(currentUserInfo) || {}
  const incoming = normalizeUserInfo(incomingUserInfo) || {}
  const override = normalizeUserInfo(overrideUserInfo) || {}
  const nickname =
    getUserNickname(overrideUserInfo) ||
    getUserNickname(incomingUserInfo) ||
    current.nickName ||
    ''
  const avatarUrl =
    getUserAvatarUrl(overrideUserInfo) ||
    getUserAvatarUrl(incomingUserInfo) ||
    current.avatarUrl ||
    current.avatar ||
    ''

  return normalizeUserInfo({
    ...current,
    ...incoming,
    ...override,
    nickName: nickname,
    nickname,
    avatarUrl,
    avatar: avatarUrl,
    wechatAvatarUrl: avatarUrl
  })
}

App({
  onLaunch() {
    if (wx.cloud && typeof wx.cloud.init === 'function') {
      try {
        wx.cloud.init({})
      } catch (e) {}
    }
    const configuredBackend = getConfiguredBackend()
    this.globalData.defaultBaseUrl = configuredBackend.baseUrl
    this.globalData.baseUrl = configuredBackend.baseUrl
    this.globalData.cloudHosting = configuredBackend.cloudHosting
    if (configuredBackend.useStoredBaseUrl) {
      const storedBaseUrl = wx.getStorageSync(BASE_URL_KEY)
      if (storedBaseUrl) {
        this.setBaseUrl(String(storedBaseUrl))
      }
    }
    this.checkLoginStatus()
    if (!this.globalData.isLoggedIn) {
      this.ensureLoggedIn().catch(() => {})
    }
  },

  checkLoginStatus() {
    const userInfo = normalizeUserInfo(wx.getStorageSync(USER_KEY))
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
      const userInfo = normalizeUserInfo(wx.getStorageSync(USER_KEY)) || null
      this.globalData.userInfo = userInfo
      return this.fetchUserProfile().catch(() => userInfo)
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
      const requestedNickname = loginData && (loginData.nickName || loginData.nickname)
        ? normalizeProfileNickname(loginData.nickName || loginData.nickname)
        : ''
      const requestedAvatarUrl = loginData && (loginData.avatarUrl || loginData.avatar || loginData.wechatAvatarUrl)
        ? String(loginData.avatarUrl || loginData.avatar || loginData.wechatAvatarUrl).trim()
        : ''
      const doRequest = (wxCode) => {
        request.raw('/auth/login', {
          method: 'POST',
          skipAuth: true,
          data: {
            phoneCode: '',
            nickName: requestedNickname,
            avatarUrl: requestedAvatarUrl,
            wxCode,
            code: wxCode
          }
        })
          .then(res => {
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
            const currentUserInfo =
              this.globalData.userInfo ||
              normalizeUserInfo(wx.getStorageSync(USER_KEY)) ||
              null
            const nextUserInfo = mergeUserInfo(currentUserInfo, userInfo, {
              ...(requestedNickname ? {
                nickName: requestedNickname,
                nickname: requestedNickname
              } : {}),
              ...(requestedAvatarUrl ? {
                avatarUrl: requestedAvatarUrl,
                avatar: requestedAvatarUrl,
                wechatAvatarUrl: requestedAvatarUrl
              } : {})
            })
            if (nextUserInfo) {
              wx.setStorageSync(USER_KEY, nextUserInfo)
            }
            this.globalData.userInfo = nextUserInfo

            this.globalData.isLoggedIn = true
            resolve(nextUserInfo)
          })
          .catch(() => {
            reject(new Error('网络错误'))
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

  fetchUserProfile() {
    return request('/auth/profile', {
      silentStatusCodes: [404]
    })
      .then(userInfo => {
        const nextUserInfo = mergeUserInfo(this.globalData.userInfo, userInfo)
        if (nextUserInfo) {
          wx.setStorageSync(USER_KEY, nextUserInfo)
        }
        this.globalData.userInfo = nextUserInfo
        return nextUserInfo
      })
      .catch(err => {
        if (isProfileApiMissingError(err)) {
          return this.globalData.userInfo || normalizeUserInfo(wx.getStorageSync(USER_KEY)) || null
        }
        throw err
      })
  },

  syncProfileToServer(profileData) {
    const payload = {}
    if (profileData && Object.prototype.hasOwnProperty.call(profileData, 'nickName')) {
      payload.nickName = normalizeProfileNickname(profileData.nickName)
    } else if (profileData && Object.prototype.hasOwnProperty.call(profileData, 'nickname')) {
      payload.nickName = normalizeProfileNickname(profileData.nickname)
    }
    if (profileData && (
      Object.prototype.hasOwnProperty.call(profileData, 'avatarUrl') ||
      Object.prototype.hasOwnProperty.call(profileData, 'avatar') ||
      Object.prototype.hasOwnProperty.call(profileData, 'wechatAvatarUrl')
    )) {
      payload.avatarUrl = String(
        profileData.avatarUrl ||
        profileData.avatar ||
        profileData.wechatAvatarUrl ||
        ''
      ).trim()
    }
    return request('/auth/profile', {
      method: 'PUT',
      data: payload,
      silentStatusCodes: [404]
    }).then(userInfo => {
      const nextUserInfo = mergeUserInfo(this.globalData.userInfo, userInfo, payload)
      if (nextUserInfo) {
        wx.setStorageSync(USER_KEY, nextUserInfo)
      }
      this.globalData.userInfo = nextUserInfo
      return nextUserInfo
    }).catch(err => {
      if (!isProfileApiMissingError(err)) {
        throw err
      }
      return this.login(payload).then(userInfo => {
        const nextUserInfo = mergeUserInfo(this.globalData.userInfo, userInfo, payload)
        if (nextUserInfo) {
          wx.setStorageSync(USER_KEY, nextUserInfo)
        }
        this.globalData.userInfo = nextUserInfo
        this.globalData.isLoggedIn = true
        return nextUserInfo
      })
    })
  },

  syncNicknameToServer(nickName) {
    return this.syncProfileToServer({
      nickName
    })
  },

  syncAvatarToServer(avatarUrl) {
    return this.syncProfileToServer({
      avatarUrl
    })
  },

  logout() {
    wx.removeStorageSync(USER_KEY)
    wx.removeStorageSync(TOKEN_KEY)
    this.globalData.userInfo = null
    this.globalData.isLoggedIn = false
  },

  getBaseUrl() {
    return this.globalData.baseUrl || this.globalData.defaultBaseUrl || ''
  },

  setBaseUrl(url, cloudHosting) {
    const fallbackUrl = this.globalData.defaultBaseUrl || getConfiguredBackend().baseUrl
    const v = String(url || fallbackUrl).trim().replace(/\/+$/, '') || fallbackUrl
    this.globalData.baseUrl = v
    this.globalData.cloudHosting =
      typeof cloudHosting === 'undefined'
        ? getDefaultCloudHostingConfig(v, this.globalData.cloudHosting)
        : normalizeCloudHostingConfig(cloudHosting)
    wx.setStorageSync(BASE_URL_KEY, v)
  },

  globalData: {
    ...(() => {
      const configuredBackend = getConfiguredBackend()
      return {
        defaultBaseUrl: configuredBackend.baseUrl,
        baseUrl: configuredBackend.baseUrl,
        cloudHosting: configuredBackend.cloudHosting
      }
    })(),
    userInfo: null,
    isLoggedIn: false
  }
})
