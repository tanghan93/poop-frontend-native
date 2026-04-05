const request = require('../../utils/request')

const USER_KEY = 'poop_user_v1'
const DEFAULT_NICKNAME = '用户昵称'
const DEFAULT_AVATAR_TEXT = 'U'
const GENERATED_NICKNAME = '噗噗'

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function getDailyCounts(records) {
  const counts = {}
  records.forEach(r => {
    if (r && r.date) {
      counts[r.date] = (counts[r.date] || 0) + 1
    }
  })
  return counts
}

function normalizeProfileNickname(nickname) {
  const raw = String(nickname || '').trim()
  const replaced = raw ? raw.replace(/微信用户/g, GENERATED_NICKNAME).trim() : ''
  if (!replaced || /^[?？]+$/.test(replaced)) {
    return GENERATED_NICKNAME
  }
  return replaced || GENERATED_NICKNAME
}

function getWechatNickname(user) {
  if (!user) return ''
  return normalizeProfileNickname(
    user.wechatNickName ||
    user.wechatNickname ||
    user.nickName ||
    user.nickname ||
    ''
  )
}

function getWechatAvatarUrl(user) {
  if (!user) return ''
  return String(
    user.wechatAvatarUrl ||
    user.avatarUrl ||
    user.avatar ||
    ''
  ).trim()
}

function getUserDisplayData(user, isLoggedIn) {
  const nickname = isLoggedIn ? getWechatNickname(user) : DEFAULT_NICKNAME
  const avatarUrl = isLoggedIn ? getWechatAvatarUrl(user) : ''
  const phone = isLoggedIn && user && user.phone ? String(user.phone) : ''
  return {
    nickname,
    nicknameDraft: nickname === DEFAULT_NICKNAME ? '' : nickname,
    avatarText: nickname ? nickname.slice(0, 1).toUpperCase() : DEFAULT_AVATAR_TEXT,
    avatarUrl,
    hasWechatNickname: isLoggedIn && nickname !== DEFAULT_NICKNAME,
    hasWechatAvatar: isLoggedIn && !!avatarUrl,
    phone,
    isLoggedIn: !!isLoggedIn
  }
}

function buildMonthCalendar(year, month, selectedDateStr, dailyCounts) {
  const first = new Date(year, month - 1, 1)
  const firstDow = first.getDay()
  const start = new Date(year, month - 1, 1 - firstDow)
  const days = []
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    const dateStr = toDateStr(d)
    const isCurrentMonth = d.getMonth() === month - 1
    const count = dailyCounts[dateStr] || 0
    days.push({
      key: dateStr,
      day: d.getDate(),
      date: dateStr,
      isCurrentMonth,
      hasRecord: count > 0,
      recordCount: count,
      isSelected: dateStr === selectedDateStr
    })
  }
  return days
}

function calcUseDays(records) {
  if (!Array.isArray(records) || !records.length) return 0
  let minDateStr = ''
  for (let i = 0; i < records.length; i += 1) {
    const d = records[i] && records[i].date ? String(records[i].date) : ''
    if (!d) continue
    if (!minDateStr || d < minDateStr) minDateStr = d
  }
  if (!minDateStr) return 0
  const parts = minDateStr.split('-').map(v => parseInt(v, 10))
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return 0
  const start = new Date(parts[0], parts[1] - 1, parts[2])
  const today = new Date()
  const diff = Math.floor(
    (new Date(toDateStr(today)).getTime() - new Date(toDateStr(start)).getTime()) / (24 * 60 * 60 * 1000)
  )
  return diff >= 0 ? diff + 1 : 0
}

function fetchAllRecordsPaged() {
  const pageSize = 100
  const items = []
  let page = 1
  const next = () => {
    return request('/records/page', { data: { page, pageSize } }).then(res => {
      const resItems = res && Array.isArray(res.items) ? res.items : []
      items.push(...resItems)
      if (res && res.hasMore) {
        page += 1
        if (page > 200) return items
        return next()
      }
      return items
    })
  }
  return next()
}

Page({
  data: {
    nickname: DEFAULT_NICKNAME,
    nicknameDraft: '',
    avatarText: DEFAULT_AVATAR_TEXT,
    avatarUrl: '',
    hasWechatNickname: false,
    hasWechatAvatar: false,
    phone: '',
    isLoggedIn: false,
    stats: {
      totalCount: 0,
      streakDays: 0,
      useDays: 0
    },
    showCalendar: false,
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    selectedDate: '',
    calendarYear: 0,
    calendarMonth: 0,
    calendarDays: []
  },

  beginLoading(title = '加载中...') {
    const currentCount = this._loadingCount || 0
    if (!currentCount) {
      wx.showLoading({ title })
    }
    this._loadingCount = currentCount + 1
  },

  endLoading() {
    const currentCount = this._loadingCount || 0
    if (!currentCount) return
    const nextCount = currentCount - 1
    this._loadingCount = nextCount
    if (!nextCount) {
      wx.hideLoading()
    }
  },

  onHide() {
    if (this._loadingCount) {
      this._loadingCount = 0
      wx.hideLoading()
    }
  },

  onShow() {
    const app = getApp()
    const user = app.globalData.userInfo
    const syncDisplayData = (user, isLoggedIn) => {
      this.setData(getUserDisplayData(user, isLoggedIn))
    }

    syncDisplayData(app.globalData.userInfo, app.globalData.isLoggedIn)

    if (app.globalData.isLoggedIn && typeof app.fetchUserProfile === 'function') {
      app.fetchUserProfile()
        .then(user => {
          syncDisplayData(user, true)
        })
        .catch(() => {})
    }

    if (app.globalData.isLoggedIn) {
      this.refresh()
    }
  },

  onLogin() {
    const app = getApp()
    this.beginLoading('登录中...')
    app.ensureLoggedIn()
      .then(user => {
        if (typeof app.fetchUserProfile === 'function') {
          return app.fetchUserProfile().catch(() => user)
        }
        return user
      })
      .then(user => {
        this.endLoading()
        const displayData = getUserDisplayData(user, true)
        this.setData(displayData)
        wx.showToast({ title: '登录成功', icon: 'success' })
        this.refresh()
      })
      .catch(err => {
        this.endLoading()
        wx.showToast({ title: err && err.message ? err.message : '登录失败', icon: 'none' })
      })
  },

  updateLocalUserInfo(patch) {
    const app = getApp()
    const currentUser = app.globalData.userInfo || {}
    const nextUser = {
      ...currentUser,
      ...patch
    }
    app.globalData.userInfo = nextUser
    wx.setStorageSync(USER_KEY, nextUser)
    this.setData(getUserDisplayData(nextUser, true))
    return nextUser
  },

  onNicknameInput(e) {
    this.setData({
      nicknameDraft: e && e.detail && typeof e.detail.value === 'string' ? e.detail.value : ''
    })
  },

  onNicknameBlur(e) {
    if (!this.data.isLoggedIn) return
    const rawNickname = e && e.detail && typeof e.detail.value === 'string'
      ? e.detail.value.trim()
      : ''

    if (!rawNickname) {
      this.setData({
        nicknameDraft: this.data.hasWechatNickname ? this.data.nickname : ''
      })
      return
    }

    const nickName = normalizeProfileNickname(rawNickname)
    const app = getApp()
    this.beginLoading('保存中...')
    app.syncNicknameToServer(nickName)
      .then(user => {
        this.endLoading()
        this.updateLocalUserInfo({
          ...user,
          wechatNickName: nickName,
          nickName,
          nickname: nickName
        })
        wx.showToast({ title: '昵称已更新', icon: 'success' })
      })
      .catch(err => {
        this.endLoading()
        this.setData({
          nicknameDraft: this.data.hasWechatNickname ? this.data.nickname : ''
        })
        wx.showToast({ title: err && err.message ? err.message : '保存失败', icon: 'none' })
      })
  },

  onChooseAvatar(e) {
    if (!this.data.isLoggedIn) return
    const avatarUrl = e && e.detail && e.detail.avatarUrl ? String(e.detail.avatarUrl) : ''
    if (!avatarUrl) {
      wx.showToast({ title: '未获取到头像', icon: 'none' })
      return
    }

    const app = getApp()
    this.beginLoading('保存中...')
    app.syncAvatarToServer(avatarUrl)
      .then(user => {
        this.endLoading()
        this.updateLocalUserInfo({
          ...user,
          wechatAvatarUrl: avatarUrl,
          avatarUrl,
          avatar: avatarUrl
        })
        wx.showToast({ title: '头像已更新', icon: 'success' })
      })
      .catch(err => {
        this.endLoading()
        wx.showToast({ title: err && err.message ? err.message : '保存失败', icon: 'none' })
      })
  },

  refresh() {
    if (!this.data.isLoggedIn) return
    const selectedDate = this.data.selectedDate || toDateStr(new Date())
    const d = selectedDate.split('-').map(v => parseInt(v, 10))
    const year = d[0] || new Date().getFullYear()
    const month = d[1] || new Date().getMonth() + 1

    Promise.all([request('/home'), fetchAllRecordsPaged()])
      .then(([homeStats, records]) => {
        const list = Array.isArray(records) ? records : []
        const dailyCounts = getDailyCounts(list)
        this._dailyCounts = dailyCounts
        const useDays = calcUseDays(list)
        const stats = {
          totalCount: homeStats && typeof homeStats.totalCount === 'number' ? homeStats.totalCount : list.length,
          streakDays: homeStats && typeof homeStats.streakDays === 'number' ? homeStats.streakDays : 0,
          useDays
        }

        this.setData({
          stats,
          selectedDate,
          calendarYear: year,
          calendarMonth: month,
          calendarDays: buildMonthCalendar(year, month, selectedDate, dailyCounts)
        })
      })
      .catch(err => {
        wx.showToast({ title: err && err.message ? err.message : '刷新失败', icon: 'none' })
      })
  },

  onLogout() {
    const app = getApp()
    wx.showModal({
      title: '提示',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          app.logout()
          this.setData({
            isLoggedIn: false,
            nickname: DEFAULT_NICKNAME,
            nicknameDraft: '',
            avatarText: DEFAULT_AVATAR_TEXT,
            avatarUrl: '',
            hasWechatNickname: false,
            hasWechatAvatar: false,
            phone: '',
            stats: {
              totalCount: 0,
              streakDays: 0,
              useDays: 0
            }
          })
          wx.showToast({ title: '已退出', icon: 'success' })
        }
      }
    })
  },

  noop() {},

  openCalendar() {
    this.setData({ showCalendar: true })
    this.refresh()
  },

  closeCalendar() {
    this.setData({ showCalendar: false })
  },

  prevMonth() {
    let y = this.data.calendarYear
    let m = this.data.calendarMonth - 1
    if (m <= 0) {
      y -= 1
      m = 12
    }
    const dailyCounts = this._dailyCounts || {}
    const calendarDays = buildMonthCalendar(y, m, this.data.selectedDate, dailyCounts)
    this.setData({ calendarYear: y, calendarMonth: m, calendarDays })
  },

  nextMonth() {
    let y = this.data.calendarYear
    let m = this.data.calendarMonth + 1
    if (m >= 13) {
      y += 1
      m = 1
    }
    const dailyCounts = this._dailyCounts || {}
    const calendarDays = buildMonthCalendar(y, m, this.data.selectedDate, dailyCounts)
    this.setData({ calendarYear: y, calendarMonth: m, calendarDays })
  },

  selectCalendarDay(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return
    this.setData({ selectedDate: date, showCalendar: false })
    this.refresh()
  }
})
