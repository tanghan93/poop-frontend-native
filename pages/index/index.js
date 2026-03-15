const STORAGE_KEY = 'poop_records_v1'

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

// 从本地缓存读取所有记录，且保证返回值一定是数组
function getRecords() {
  const list = wx.getStorageSync(STORAGE_KEY) || []
  if (!Array.isArray(list)) return []
  return list
}

// 把记录列表写回本地缓存
function saveRecords(list) {
  wx.setStorageSync(STORAGE_KEY, list)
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
    this.setData({ isLoggedIn: app.globalData.isLoggedIn })
    
    const todayStr = toDateStr(new Date())
    if (!this.data.selectedDate) {
      this.setData({ selectedDate: todayStr })
    }
    this.refresh()
  },

  // 获取手机号并登录
  onGetPhoneNumber(e) {
    this.setData({ poopBtnActive: false })
    if (e.detail.errMsg === 'getPhoneNumber:ok') {
      const app = getApp()
      // e.detail.code 是小程序获取手机号的凭证
      wx.showLoading({ title: '登录中...' })
      app.login({ 
        phone: '138****' + Math.floor(Math.random() * 9000 + 1000), // 模拟获取到的手机号
        nickName: '拉屎达人'
      }).then(() => {
        wx.hideLoading()
        this.setData({ isLoggedIn: true })
        wx.showToast({ title: '登录成功', icon: 'success' })
        // 登录成功后刷新页面显示统计和记录，由用户再次点击触发记录
        this.refresh()
      })
    } else {
      wx.showToast({ title: '登录失败', icon: 'none' })
    }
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
    const records = getRecords().slice()
    // 按创建时间倒序，保证最近记录优先
    records.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    const stats = buildStats(records)
    const selectedDate = this.data.selectedDate || toDateStr(new Date())

    // 仅展示当前选中日期下的记录，最多 3 条
    const filtered = records.filter(r => r.date === selectedDate)
    const recentRecords = filtered.slice(0, 3).map(r => ({
      ...r,
      // 补充用于 UI 展示的衍生字段
      displayDate: formatDisplayDate(r.date),
      typeLabel: (this.data.typeOptions.find(o => o.value === r.type) || {}).label || r.type,
      feelingLabel: (this.data.feelingOptions.find(o => o.value === r.feeling) || {}).label || r.feeling,
      typeClass: getTypeClass(r.type)
    }))

    // 基于记录日期集合构建日历数据
    const dailyCounts = getDailyCounts(records)
    const d = selectedDate.split('-').map(v => parseInt(v, 10))
    const year = d[0] || new Date().getFullYear()
    const month = d[1] || new Date().getMonth() + 1
    const calendarDays = buildMonthCalendar(year, month, selectedDate, dailyCounts)

    this.setData({
      stats,
      recentRecords,
      calendarYear: year,
      calendarMonth: month,
      calendarDays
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
    const dailyCounts = getDailyCounts(getRecords())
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
    const dailyCounts = getDailyCounts(getRecords())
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
    // 分阶段控制“马桶/水花/底部文案”出现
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

  // 保存记录：校验必填 -> 写入缓存 -> 刷新页面
  saveRecord() {
    const { date, time, type, feeling, note } = this.data.form
    if (!type || !feeling) {
      wx.showToast({ title: '请选择类型和感受', icon: 'none' })
      return
    }
    const record = {
      id: `${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      date,
      time,
      type,
      feeling,
      note: (note || '').trim(),
      createdAt: Date.now()
    }
    const list = getRecords().slice()
    list.unshift(record)
    saveRecords(list)
    this.setData({ showAddSheet: false })
    wx.showToast({ title: '已保存', icon: 'success' })
    this.refresh()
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
        const list = getRecords().filter(r => r.id !== id)
        saveRecords(list)
        this.refresh()
      }
    })
  }
})
