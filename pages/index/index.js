// 首页：统计 + 最近记录 + 添加记录弹窗 + 日历筛选
// 数据来源：poop-backend 接口（/home、/records、/records/page）
const request = require('../../utils/request')

// 把数字补成两位字符串，例如 3 -> "03"
function pad2(n) {
  return String(n).padStart(2, '0')
}

// Date 对象转成 YYYY-MM-DD，作为存储和筛选用的标准日期键
function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

// 把 YYYY-MM-DD 转成用于界面展示的 MM月DD日
function formatDisplayDate(dateStr) {
  const parts = dateStr.split('-').map(v => parseInt(v, 10))
  if (parts.length !== 3) return dateStr
  return `${pad2(parts[1])}月${pad2(parts[2])}日`
}

// 根据记录类型值映射到对应的标签样式类名
function getTypeClass(type) {
  if (type === 'normal') return 'tag-type-normal'
  if (type === 'dry') return 'tag-type-dry'
  if (type === 'soft') return 'tag-type-soft'
  if (type === 'diarrhea') return 'tag-type-diarrhea'
  return 'tag-type-default'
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

// 计算顶部统计：今日次数、总次数、连续打卡天数
function buildStats(records) {
  const todayStr = toDateStr(new Date())
  const todayCount = records.filter(r => r.date === todayStr).length
  const totalCount = records.length
  const counts = getDailyCounts(records)
  let streakDays = 0
  let cursor = new Date()
  while (true) {
    const key = toDateStr(cursor)
    if (!counts[key]) break
    streakDays += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return { todayCount, totalCount, streakDays }
}

// 构建 6 行 * 7 列日历网格，包含当月与前后补位日期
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

function mapRecordForUI(r, typeOptions, feelingOptions) {
  const date = r && r.date ? String(r.date) : ''
  const time = r && r.time ? String(r.time) : ''
  const type = r && r.type ? String(r.type) : ''
  const feeling = r && r.feeling ? String(r.feeling) : ''
  const note = r && typeof r.note === 'string' ? r.note : (r && r.note != null ? String(r.note) : '')

  const createdAt =
    (r && typeof r.createdAt === 'number' ? r.createdAt : 0) ||
    (r && typeof r.created_at === 'number' ? r.created_at : 0) ||
    0

  const displayDate = date ? formatDisplayDate(date) : ''
  const displayDateTime = date && time ? `${displayDate} ${time}` : (displayDate || time)

  return {
    ...r,
    date,
    time,
    type,
    feeling,
    note,
    createdAt,
    displayDate,
    displayDateTime,
    typeLabel: (typeOptions.find(o => o.value === type) || {}).label || type,
    feelingLabel: (feelingOptions.find(o => o.value === feeling) || {}).label || feeling,
    typeClass: getTypeClass(type)
  }
}

function fetchRecordsPage(page, pageSize) {
  return request('/records/page', { data: { page, pageSize } }).then(res => {
    const items = res && Array.isArray(res.items) ? res.items : []
    const hasMore = !!(res && res.hasMore)
    return { items, hasMore }
  })
}

function fetchAllRecordsPaged(pageSize = 200) {
  const items = []
  let page = 1
  const next = () => {
    return fetchRecordsPage(page, pageSize).then(res => {
      items.push(...res.items)
      if (res.hasMore) {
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
    // 顶部统计展示数据
    stats: {
      todayCount: 0,
      totalCount: 0,
      streakDays: 0
    },
    // “拉一次”按钮是否处于聚焦/按下态，用于控制粪便图标放大
    poopBtnActive: false,
    // 全局图标配置：统一管理粪便/马桶/水花图标
    iconMap: {
      poop: '💩',
      toilet: '🚽',
      splash: '💦'
    },
    // 当前选中的日期（用于筛选“最近记录”）
    selectedDate: '',
    // 当前选中日期下的最近记录（最多 3 条）
    recentRecords: [],
    recentHasMore: true,
    recentLoading: false,
    // 准备动画蒙层状态
    showPrep: false,
    showPrepToilet: false,
    showPrepSplash: false,
    showPrepBottomText: false,
    // 添加记录底部弹窗状态
    showAddSheet: false,
    // 日历弹窗状态
    showCalendar: false,
    // 添加记录表单
    form: {
      date: '',
      time: '',
      type: 'normal',
      feeling: 'comfortable',
      note: ''
    },
    // 便便类型选项
    typeOptions: [
      { value: 'normal', label: '正常' },
      { value: 'dry', label: '干燥' },
      { value: 'soft', label: '稀软' },
      { value: 'diarrhea', label: '腹泻' }
    ],
    // 感受选项
    feelingOptions: [
      { value: 'comfortable', label: '舒适' },
      { value: 'normal', label: '一般' },
      { value: 'effort', label: '费力' },
      { value: 'unwell', label: '不适' }
    ],
    // 日历周标题
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    // 当前日历展示年月
    calendarYear: 0,
    calendarMonth: 0,
    // 日历网格数据
    calendarDays: [],
    // 登录状态
    isLoggedIn: false
  },

  // 页面显示时初始化选中日期并刷新所有展示数据
  onShow() {
    const app = getApp()
    const finish = () => {
      this.setData({ isLoggedIn: app.globalData.isLoggedIn })
      const todayStr = toDateStr(new Date())
      if (!this.data.selectedDate) {
        this.setData({ selectedDate: todayStr })
      }
      this.refresh()
    }
    app.ensureLoggedIn().then(finish).catch(finish)
  },

  ensureLogin() {
    const app = getApp()
    wx.showLoading({ title: '登录中...' })
    return app.ensureLoggedIn()
      .then(() => {
        wx.hideLoading()
        this.setData({ isLoggedIn: true })
      })
      .catch(err => {
        wx.hideLoading()
        wx.showToast({ title: err && err.message ? err.message : '登录失败', icon: 'none' })
        throw err
      })
  },

  // 页面隐藏时清理动画计时器，避免定时任务泄漏
  onHide() {
    this.clearPrepTimers()
  },

  // 页面卸载时同样清理计时器
  onUnload() {
    this.clearPrepTimers()
  },

  // 统一刷新：读取缓存记录 -> 计算统计 -> 构建列表和日历
  refresh() {
    const app = getApp()
    const isLoggedIn = !!(app && app.globalData && app.globalData.isLoggedIn)
    if (!isLoggedIn) {
      this._recentBuffer = []
      this._recentPage = 0
      this._recentPageHasMore = false
      this._dailyCounts = {}
      this.setData({
        isLoggedIn: false,
        recentRecords: [],
        recentHasMore: false,
        stats: { todayCount: 0, totalCount: 0, streakDays: 0 }
      })
      return
    }

    const selectedDate = this.data.selectedDate || toDateStr(new Date())
    this.setData({ recentLoading: true, recentHasMore: true })

    Promise.all([request('/home'), fetchRecordsPage(1, 10), fetchAllRecordsPaged(200)])
      .then(([homeStats, recentRes, allRecords]) => {
        const allList = Array.isArray(allRecords) ? allRecords : []
        const fallbackStats = buildStats(allList)
        const stats = {
          todayCount: homeStats && typeof homeStats.todayCount === 'number' ? homeStats.todayCount : fallbackStats.todayCount,
          totalCount: homeStats && typeof homeStats.totalCount === 'number' ? homeStats.totalCount : fallbackStats.totalCount,
          streakDays: homeStats && typeof homeStats.streakDays === 'number' ? homeStats.streakDays : fallbackStats.streakDays
        }

        const items = recentRes && Array.isArray(recentRes.items) ? recentRes.items : []
        const mapped = items.map(r => mapRecordForUI(r, this.data.typeOptions, this.data.feelingOptions))
        const recentRecords = mapped.slice(0, 3)
        this._recentBuffer = mapped.slice(3)
        this._recentPage = 1
        this._recentPageHasMore = !!(recentRes && recentRes.hasMore)

        const dailyCounts = getDailyCounts(allList)
        this._dailyCounts = dailyCounts
        const d = selectedDate.split('-').map(v => parseInt(v, 10))
        const year = d[0] || new Date().getFullYear()
        const month = d[1] || new Date().getMonth() + 1
        const calendarDays = buildMonthCalendar(year, month, selectedDate, dailyCounts)

        const recentHasMore = (this._recentBuffer && this._recentBuffer.length > 0) || this._recentPageHasMore
        this.setData({
          stats,
          recentRecords,
          recentHasMore,
          recentLoading: false,
          calendarYear: year,
          calendarMonth: month,
          calendarDays
        })
      })
      .catch(err => {
        this.setData({ recentLoading: false })
        wx.showToast({ title: err && err.message ? err.message : '刷新失败', icon: 'none' })
      })
  },

  // 占位空函数：用于阻止遮罩层点击事件穿透
  noop() {},

  // 跳转到底部 tab 的“我的”页面
  goProfile() {
    wx.switchTab({ url: '/pages/profile/profile' })
  },

  // 打开日历弹窗并刷新数据
  openCalendar() {
    this.setData({ showCalendar: true })
    this.refresh()
  },

  // 关闭日历弹窗
  closeCalendar() {
    this.setData({ showCalendar: false })
  },

  // 切换到上一个月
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

  // 切换到下一个月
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

  // “拉一次”按钮聚焦/按下：触发粪便图标放大
  onPoopBtnFocus() {
    this.setData({ poopBtnActive: true })
  },

  // “拉一次”按钮失焦/松开：恢复粪便图标原大小
  onPoopBtnBlur() {
    this.setData({ poopBtnActive: false })
  },

  // 选择日历中的某一天并刷新列表
  selectCalendarDay(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return
    this.setData({ selectedDate: date, showCalendar: false })
    this.refresh()
  },

  // 点击“拉一次”后先展示准备动画，再打开添加记录弹窗
  startAddRecord() {
    this.setData({ poopBtnActive: false })
    const app = getApp()
    const openSheet = () => {
      const now = new Date()
      const time = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
      const date = this.data.selectedDate || toDateStr(now)
      this.clearPrepTimers()
      this.setData({
        showPrep: true,
        showPrepToilet: false,
        showPrepSplash: false,
        showPrepBottomText: false,
        form: { date, time, type: 'normal', feeling: 'comfortable', note: '' }
      })
      this._prepToiletTimer = setTimeout(() => {
        this.setData({ showPrepToilet: true })
      }, 180)
      this._prepSplashTimer = setTimeout(() => {
        this.setData({ showPrepSplash: true })
      }, 1120)
      this._prepBottomTextTimer = setTimeout(() => {
        this.setData({ showPrepBottomText: true })
      }, 1260)
      this._prepFinishTimer = setTimeout(() => {
        this.setData({ showPrep: false, showAddSheet: true })
      }, 1580)
    }
    if (!(app && app.globalData && app.globalData.isLoggedIn)) {
      this.ensureLogin().then(openSheet).catch(() => {})
      return
    }
    openSheet()
  },

  // 关闭添加记录弹窗
  closeAddSheet() {
    this.setData({ showAddSheet: false })
  },

  // 清理准备动画中的所有计时器，避免多次触发叠加
  clearPrepTimers() {
    if (this._prepToiletTimer) {
      clearTimeout(this._prepToiletTimer)
      this._prepToiletTimer = null
    }
    if (this._prepSplashTimer) {
      clearTimeout(this._prepSplashTimer)
      this._prepSplashTimer = null
    }
    if (this._prepBottomTextTimer) {
      clearTimeout(this._prepBottomTextTimer)
      this._prepBottomTextTimer = null
    }
    if (this._prepFinishTimer) {
      clearTimeout(this._prepFinishTimer)
      this._prepFinishTimer = null
    }
  },

  // 更新时间字段（HH:mm）
  onTimeChange(e) {
    this.setData({ 'form.time': e.detail.value })
  },

  // 选择便便类型
  selectType(e) {
    const value = e.currentTarget.dataset.value
    this.setData({ 'form.type': value })
  },

  // 选择感受
  selectFeeling(e) {
    const value = e.currentTarget.dataset.value
    this.setData({ 'form.feeling': value })
  },

  // 输入备注文本
  onNoteInput(e) {
    this.setData({ 'form.note': e.detail.value })
  },

  onReachBottom() {
    this.loadMoreRecentRecords()
  },

  loadMoreRecentRecords() {
    const app = getApp()
    if (!(app && app.globalData && app.globalData.isLoggedIn)) return
    if (this.data.recentLoading) return
    if (!this.data.recentHasMore) return

    const current = Array.isArray(this.data.recentRecords) ? this.data.recentRecords : []
    let need = current.length < 10 ? (10 - current.length) : 10
    if (need <= 0) need = 10

    const buffer = Array.isArray(this._recentBuffer) ? this._recentBuffer.slice() : []
    const append = []
    const take = buffer.splice(0, need)
    append.push(...take)
    need -= take.length

    const finish = () => {
      this._recentBuffer = buffer
      const nextRecords = current.concat(append)
      const hasMore = (buffer.length > 0) || !!this._recentPageHasMore
      this.setData({
        recentRecords: nextRecords,
        recentHasMore: hasMore,
        recentLoading: false
      })
    }

    this.setData({ recentLoading: true })

    if (need <= 0) {
      finish()
      return
    }
    if (!this._recentPageHasMore) {
      finish()
      return
    }

    const nextPage = (this._recentPage || 1) + 1
    fetchRecordsPage(nextPage, 10)
      .then(res => {
        const mapped = (res.items || []).map(r => mapRecordForUI(r, this.data.typeOptions, this.data.feelingOptions))
        const addNow = mapped.slice(0, need)
        const left = mapped.slice(need)
        append.push(...addNow)
        buffer.push(...left)
        this._recentPage = nextPage
        this._recentPageHasMore = !!res.hasMore
        finish()
      })
      .catch(err => {
        this.setData({ recentLoading: false })
        wx.showToast({ title: err && err.message ? err.message : '加载失败', icon: 'none' })
      })
  },

  // 保存记录：校验必填 -> 写入缓存 -> 刷新页面
  saveRecord() {
    const { date, time, type, feeling, note } = this.data.form
    if (!type || !feeling) {
      wx.showToast({ title: '请选择类型和感受', icon: 'none' })
      return
    }
    request('/records', {
      method: 'POST',
      data: {
        date,
        time,
        type,
        feeling,
        note: (note || '').trim()
      }
    })
      .then(() => {
        this.setData({ showAddSheet: false })
        wx.showToast({ title: '已保存', icon: 'success' })
        this.refresh()
      })
      .catch(err => {
        wx.showToast({ title: err && err.message ? err.message : '保存失败', icon: 'none' })
      })
  },

  // 删除记录：二次确认后从缓存移除并刷新
  deleteRecord(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.showModal({
      title: '删除记录',
      content: '确定要删除这条记录吗？',
      confirmText: '删除',
      confirmColor: '#e24d4d',
      success: res => {
        if (!res.confirm) return
        request(`/records/${id}`, { method: 'DELETE' })
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.refresh()
          })
          .catch(err => {
            wx.showToast({ title: err && err.message ? err.message : '删除失败', icon: 'none' })
          })
      }
    })
  }
})
