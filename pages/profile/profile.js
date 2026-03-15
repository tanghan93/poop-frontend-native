const STORAGE_KEY = 'poop_records_v1'
const USER_KEY = 'poop_user_v1'

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function getRecords() {
  const list = wx.getStorageSync(STORAGE_KEY) || []
  if (!Array.isArray(list)) return []
  return list
}

// 把记录列表转成日期次数统计，用于日历展示
function getDailyCounts(records) {
  const counts = {}
  records.forEach(r => {
    if (r && r.date) {
      counts[r.date] = (counts[r.date] || 0) + 1
    }
  })
  return counts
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

function buildStats(records) {
  const totalCount = records.length
  const dailyCounts = getDailyCounts(records)
  let streakDays = 0
  let cursor = new Date()
  while (true) {
    const key = toDateStr(cursor)
    if (!dailyCounts[key]) break
    streakDays += 1
    cursor.setDate(cursor.getDate() - 1)
  }

  let useDays = 0
  if (records.length) {
    const sorted = records.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    const firstDate = sorted[0].date
    const parts = (firstDate || '').split('-').map(v => parseInt(v, 10))
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      const start = new Date(parts[0], parts[1] - 1, parts[2])
      const today = new Date()
      const diff = Math.floor((new Date(toDateStr(today)).getTime() - new Date(toDateStr(start)).getTime()) / (24 * 60 * 60 * 1000))
      useDays = diff + 1
    }
  }

  return { totalCount, streakDays, useDays }
}

Page({
  data: {
    nickname: '用户昵称',
    avatarText: 'U',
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

  onShow() {
    const app = getApp()
    const user = app.globalData.userInfo
    const isLoggedIn = app.globalData.isLoggedIn
    const nickname = user && user.nickName ? user.nickName : '用户昵称'
    const avatarText = nickname ? nickname.slice(0, 1).toUpperCase() : 'U'
    const phone = user && user.phone ? user.phone : ''
    
    this.setData({ 
      nickname, 
      avatarText, 
      phone,
      isLoggedIn 
    })
    
    if (isLoggedIn) {
      this.refresh()
    }
  },

  refresh() {
    if (!this.data.isLoggedIn) return
    const records = getRecords()
    const stats = buildStats(records)
    const dailyCounts = getDailyCounts(records)

    const selectedDate = this.data.selectedDate || toDateStr(new Date())
    const d = selectedDate.split('-').map(v => parseInt(v, 10))
    const year = d[0] || new Date().getFullYear()
    const month = d[1] || new Date().getMonth() + 1
    const calendarDays = buildMonthCalendar(year, month, selectedDate, dailyCounts)

    this.setData({
      stats,
      selectedDate,
      calendarYear: year,
      calendarMonth: month,
      calendarDays
    })
  },

  // 获取手机号并登录
  onGetPhoneNumber(e) {
    if (e.detail.errMsg === 'getPhoneNumber:ok') {
      const app = getApp()
      wx.showLoading({ title: '登录中...' })
      app.login({ 
        phone: '138****' + Math.floor(Math.random() * 9000 + 1000),
        nickName: '拉屎达人'
      }).then((user) => {
        wx.hideLoading()
        this.setData({ 
          isLoggedIn: true,
          nickname: user.nickName,
          avatarText: user.nickName.slice(0, 1).toUpperCase(),
          phone: user.phone
        })
        wx.showToast({ title: '登录成功', icon: 'success' })
        this.refresh()
      })
    } else {
      wx.showToast({ title: '登录失败', icon: 'none' })
    }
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
            nickname: '用户昵称',
            avatarText: 'U',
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

  getUserProfile() {
    wx.getUserProfile({
      desc: '用于展示昵称',
      success: res => {
        wx.setStorageSync(USER_KEY, res.userInfo)
        const nickname = res.userInfo.nickName || '用户昵称'
        this.setData({ nickname, avatarText: nickname.slice(0, 1).toUpperCase() })
      }
    })
  },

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
    const dailyCounts = getDailyCounts(getRecords())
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
    const dailyCounts = getDailyCounts(getRecords())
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
