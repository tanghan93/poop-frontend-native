// 我的页：展示登录信息、统计数据，并提供月视图日历
// 数据来源：poop-backend 接口（/home、/records）
const request = require('../../utils/request')

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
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
    // 展示用的用户信息（登录后从 globalData 取值）
    nickname: '用户昵称',
    avatarText: 'U',
    phone: '',
    isLoggedIn: false,
    // 展示用统计：总记录、连续天数、使用天数
    stats: {
      totalCount: 0,
      streakDays: 0,
      useDays: 0
    },
    // 日历弹窗状态与数据
    showCalendar: false,
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    selectedDate: '',
    calendarYear: 0,
    calendarMonth: 0,
    calendarDays: []
  },

  onShow() {
    const app = getApp()
    const sync = () => {
      const user = app.globalData.userInfo
      const isLoggedIn = app.globalData.isLoggedIn
      const nickname = user && (user.nickname || user.nickName) ? (user.nickname || user.nickName) : '用户昵称'
      const avatarText = nickname ? nickname.slice(0, 1).toUpperCase() : 'U'
      const phone = user && user.phone ? user.phone : ''
      this.setData({
        nickname,
        avatarText,
        phone,
        isLoggedIn
      })
      if (isLoggedIn) this.refresh()
    }
    app.ensureLoggedIn().then(sync).catch(sync)
  },

  // 刷新统计与日历：读取缓存 -> 计算统计 -> 构建日历网格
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

  onLogin() {
    const app = getApp()
    wx.showLoading({ title: '登录中...' })
    app.ensureLoggedIn()
      .then((user) => {
        wx.hideLoading()
        const nickname = user && user.nickName ? user.nickName : '用户昵称'
        const phone = user && user.phone ? user.phone : ''
        this.setData({
          isLoggedIn: true,
          nickname,
          avatarText: nickname.slice(0, 1).toUpperCase(),
          phone
        })
        wx.showToast({ title: '登录成功', icon: 'success' })
        this.refresh()
      })
      .catch(err => {
        wx.hideLoading()
        wx.showToast({ title: err && err.message ? err.message : '登录失败', icon: 'none' })
      })
  },

  // 退出登录：清空缓存中的用户信息与 token（模拟），并重置页面展示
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
