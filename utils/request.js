const app = getApp()

const request = (url, options = {}) => {
  return new Promise((resolve, reject) => {
    let token = wx.getStorageSync('token');
    
    let header = {
      'content-type': 'application/json',
      ...options.header
    };

    if (token) {
      header['Authorization'] = 'Bearer ' + token;
    }

    // 处理完整的 URL
    let fullUrl = url.startsWith('http') ? url : (app.globalData.baseUrl + url);

    wx.request({
      url: fullUrl,
      method: options.method || 'GET',
      data: options.data || {},
      header: header,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else if (res.statusCode === 401) {
          wx.removeStorageSync('token');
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
