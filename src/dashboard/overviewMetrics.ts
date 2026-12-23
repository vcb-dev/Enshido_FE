import type { WorkerOutput } from '../api/lossReports'
import type { OverviewTicket, ProductionOverview } from '../api/productionOrders'

/** Số ngày trễ hạn giao tính tới hôm nay (âm = còn hạn). */
export function daysLate(dueDate: string, today: string) {
  return Math.round((Date.parse(today) - Date.parse(dueDate)) / 86_400_000)
}

/** Nhóm trễ hạn, nhẹ → nặng; màu một sắc đậm dần để đọc được mức độ. */
export const OVERDUE_BANDS = [
  { key: '1-7', label: '1–7 ngày', min: 1, max: 7, color: '#e59f6c' },
  { key: '8-14', label: '8–14 ngày', min: 8, max: 14, color: '#cf7140' },
  { key: '15-30', label: '15–30 ngày', min: 15, max: 30, color: '#a8431f' },
  { key: '30+', label: 'Trên 30 ngày', min: 31, max: Infinity, color: '#6e2012' },
] as const

export function overdueBands(tickets: readonly OverviewTicket[], today: string) {
  const late = tickets.flatMap((ticket) => (ticket.overdue && ticket.dueDate ? [daysLate(ticket.dueDate, today)] : []))
  return OVERDUE_BANDS.map((band) => ({
    ...band,
    count: late.filter((days) => days >= band.min && days <= band.max).length,
  }))
}

/** Phiếu trễ hơn ngần này ngày thì đưa lên "Cần quyết định hôm nay". */
export const OVERDUE_ALERT_DAYS = 7

/** Bộ lọc bảng Phiếu cần theo dõi — cũng là giá trị `?filter=` khi bấm từ thẻ Tổng quan. */
export const TICKET_FILTERS = ['all', 'overdue', 'overdue7', 'dueToday', 'dueSoon'] as const
export type TicketFilter = (typeof TICKET_FILTERS)[number]

export function matchTicket(ticket: OverviewTicket, filter: TicketFilter, today: string, dueSoonDays: number) {
  if (filter === 'all') return true
  if (!ticket.dueDate) return false
  const late = daysLate(ticket.dueDate, today)
  if (filter === 'overdue') return late > 0
  if (filter === 'overdue7') return late > OVERDUE_ALERT_DAYS
  if (filter === 'dueToday') return late === 0
  return late <= 0 && late >= -dueSoonDays
}

/**
 * Ô dòng chảy sản xuất: gộp Cắt cây vào Đúc (cắt cây là bước cuối của phiếu đúc). Tổng các ô vẫn bằng
 * "Đang trong xưởng". `idle` = có hàng chờ mà không ai đang làm.
 */
export function flowStages(stages: ProductionOverview['stages']) {
  const cut = stages.find((stage) => stage.key === 'CUT')
  return stages
    .filter((stage) => stage.key !== 'CUT')
    .map((stage) => {
      const merged = stage.key === 'CASTING' && cut
      const waiting = stage.waiting + (merged ? cut.waiting : 0)
      const working = stage.working + (merged ? cut.working : 0)
      return {
        key: stage.key,
        label: stage.label,
        waiting,
        working,
        total: waiting + working,
        idle: stage.key !== 'STOCK' && waiting > 0 && working === 0,
      }
    })
}

/** Điểm trên đường đạt QC lần đầu; mốc không có lượt QC thì null (đường đứt, không vẽ 0%). */
export function qcRates(trend: ProductionOverview['trend']) {
  return trend.map((bucket) => ({
    key: bucket.key,
    start: bucket.start,
    end: bucket.end,
    passed: bucket.qcPassed,
    total: bucket.qcTotal,
    rate: bucket.qcTotal ? (bucket.qcPassed / bucket.qcTotal) * 100 : null,
  }))
}

/** Đáy trục % của đường QC: làm tròn xuống bậc 10, luôn chừa ít nhất 20 điểm tới 100%. */
export function rateFloor(rates: readonly (number | null)[]) {
  const known = rates.filter((rate): rate is number => rate != null)
  if (!known.length) return 0
  return Math.max(0, Math.min(80, Math.floor((Math.min(...known) - 1) / 10) * 10))
}

/** Dòng của thợ đang chọn (null = cả xưởng) và số tổng của các dòng đó. */
export function summarizeOutput(rows: WorkerOutput['rows'], workerKey: string | null) {
  const shown = workerKey ? rows.filter((row) => row.workerKey === workerKey) : rows
  const weighed = shown.filter((row) => row.lossGram != null)
  const lossGram = weighed.reduce((sum, row) => sum + Number(row.lossGram), 0)
  const productGram = weighed.reduce((sum, row) => sum + Number(row.productGram), 0)
  return {
    rows: shown,
    qty: shown.reduce((sum, row) => sum + row.qty, 0),
    orders: new Set(shown.flatMap((row) => row.orderIds)).size,
    lossGram: weighed.length ? lossGram : null,
    lossPercent: productGram > 0 ? (lossGram / productGram) * 100 : null,
  }
}

/** `count` tháng gần nhất (YYYY-MM), cũ trước. */
export function recentMonths(today: string, count: number) {
  const [year, month] = today.split('-').map(Number)
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 7),
  )
}
