App({
  onLaunch() {
    // 展示本地存储能力
    const logs = wx.getStorageSync('logs') || []
    logs.unshift(Date.now())
    wx.setStorageSync('logs', logs)

    // 检查登录状态
    this.checkLoginStatus()
  },

  checkLoginStatus() {
    const userInfo = wx.getStorageSync('poop_user_v1')
    const token = wx.getStorageSync('poop_token_v1')
    if (userInfo && token) {
      this.globalData.userInfo = userInfo
      this.globalData.isLoggedIn = true
    } else {
      this.globalData.userInfo = null
      this.globalData.isLoggedIn = false
    }
  },

  // 模拟登录逻辑，实际应调用后端接口
  login(loginData) {
    return new Promise((resolve, reject) => {
      // 这里应该是调用 wx.login 获取 code，再连同 loginData (如手机号加密数据) 发送给后端
      // 现阶段我们模拟成功并存储数据
      const mockUser = {
        nickName: loginData.nickName || '拉屎达人',
        avatarUrl: loginData.avatarUrl || '',
        phone: loginData.phone || '138****8888'
      }
      wx.setStorageSync('poop_user_v1', mockUser)
      wx.setStorageSync('poop_token_v1', 'mock_token_' + Date.now())
      this.globalData.userInfo = mockUser
      this.globalData.isLoggedIn = true
      resolve(mockUser)
    })
  },

  logout() {
    wx.removeStorageSync('poop_user_v1')
    wx.removeStorageSync('poop_token_v1')
    this.globalData.userInfo = null
    this.globalData.isLoggedIn = false
  },

  globalData: {
    userInfo: null,
    isLoggedIn: false,
    baseUrl: 'http://127.0.0.1:8000' // 本地开发地址
  }
})
