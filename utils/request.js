const USER_KEY = 'poop_user_v1'
const TOKEN_KEY = 'token'

const request = (url, options = {}) => {
  return new Promise((resolve, reject) => {
    const app = getApp()
    let token = wx.getStorageSync(TOKEN_KEY);
    
    let header = {
      'content-type': 'application/json',
      ...options.header
    };

    if (token) {
      header['Authorization'] = 'Bearer ' + token;
    }

    // 处理完整的 URL
    const baseUrl = app && app.globalData && app.globalData.baseUrl ? String(app.globalData.baseUrl) : ''
    let fullUrl = url.startsWith('http') ? url : (baseUrl + url);

    wx.request({
      url: fullUrl,
      method: options.method || 'GET',
      data: options.data || {},
      header: header,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else if (res.statusCode === 401) {
          wx.removeStorageSync(USER_KEY);
          wx.removeStorageSync(TOKEN_KEY);
          if (app && app.globalData) {
            app.globalData.userInfo = null
            app.globalData.isLoggedIn = false
          }
          wx.showToast({
            title: '请先登录',
            icon: 'none'
          });
          // 可以跳转到登录页
          // wx.switchTab({ url: '/pages/profile/profile' })
          reject(res);
        } else {
          wx.showToast({
            title: '请求失败: ' + res.statusCode,
            icon: 'none'
          });
          reject(res);
        }
      },
      fail(err) {
        wx.showToast({
          title: '网络错误',
          icon: 'none'
        });
        reject(err);
      }
    })
  })
}

module.exports = request;
