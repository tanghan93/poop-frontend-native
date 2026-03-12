const STORAGE_KEY = 'poop_records_v1'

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

function getRecords() {
  const list = wx.getStorageSync(STORAGE_KEY) || []
  if (!Array.isArray(list)) return []
  return list
}

function saveRecords(list) {
  wx.setStorageSync(STORAGE_KEY, list)
}

Page({
  data: {
    records: [],
    showAddSheet: false,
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

  refresh() {
    const records = getRecords().slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    const mapped = records.map(r => ({
      ...r,
      displayDate: formatDisplayDate(r.date),
      typeLabel: (this.data.typeOptions.find(o => o.value === r.type) || {}).label || r.type,
      feelingLabel: (this.data.feelingOptions.find(o => o.value === r.feeling) || {}).label || r.feeling
    }))
    this.setData({ records: mapped })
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
