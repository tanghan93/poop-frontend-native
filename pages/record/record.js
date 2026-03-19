// 记录页：展示全部记录，并提供添加/删除能力
// 数据来源：poop-backend 接口（/records、/records/page）
const request = require('../../utils/request')

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function formatDisplayDate(dateStr) {
  const parts = dateStr.split('-').map(v => parseInt(v, 10))
  if (parts.length !== 3) return dateStr
  return `${pad2(parts[1])}月${pad2(parts[2])}日`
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

  return {
    ...r,
    date,
    time,
    type,
    feeling,
    note,
    createdAt,
    displayDate: date ? formatDisplayDate(date) : '',
    typeLabel: (typeOptions.find(o => o.value === type) || {}).label || type,
    feelingLabel: (feelingOptions.find(o => o.value === feeling) || {}).label || feeling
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
    // 列表渲染用的记录数据（已补充 displayDate/typeLabel/feelingLabel）
    records: [],
    // 底部弹窗开关
    showAddSheet: false,
    // 添加记录表单（date/time 会在打开弹窗时默认填充）
    form: {
      date: '',
      time: '',
      type: '',
      feeling: '',
      note: ''
    },
    typeOptions: [
      { value: 'normal', label: '正常' },
      { value: 'dry', label: '干燥' },
      { value: 'soft', label: '稀软' },
      { value: 'diarrhea', label: '腹泻' }
    ],
    feelingOptions: [
      { value: 'comfortable', label: '舒适' },
      { value: 'normal', label: '一般' },
      { value: 'effort', label: '费力' },
      { value: 'unwell', label: '不适' }
    ]
  },

  onShow() {
    this.refresh()
  },

  // 读取缓存并映射成可直接用于 UI 渲染的结构
  refresh() {
    const app = getApp()
    if (!(app && app.globalData && app.globalData.isLoggedIn)) {
      this.setData({ records: [] })
      return
    }
    fetchAllRecordsPaged(200)
      .then(records => {
        const list = Array.isArray(records) ? records : []
        const mapped = list.map(r => mapRecordForUI(r, this.data.typeOptions, this.data.feelingOptions))
        mapped.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        this.setData({ records: mapped })
      })
      .catch(err => {
        wx.showToast({ title: err && err.message ? err.message : '刷新失败', icon: 'none' })
      })
  },

  noop() {},

  openAddSheet() {
    const now = new Date()
    const date = toDateStr(now)
    const time = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
    this.setData({
      showAddSheet: true,
      form: { date, time, type: '', feeling: '', note: '' }
    })
  },

  closeAddSheet() {
    this.setData({ showAddSheet: false })
  },

  onTimeChange(e) {
    this.setData({ 'form.time': e.detail.value })
  },

  selectType(e) {
    const value = e.currentTarget.dataset.value
    this.setData({ 'form.type': value })
  },

  selectFeeling(e) {
    const value = e.currentTarget.dataset.value
    this.setData({ 'form.feeling': value })
  },

  onNoteInput(e) {
    this.setData({ 'form.note': e.detail.value })
  },

  // 保存记录：校验必填 -> 写入缓存 -> 刷新列表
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
