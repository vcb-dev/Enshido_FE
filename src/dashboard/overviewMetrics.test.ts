import { describe, expect, it } from 'vitest'
import type { WorkerOutput } from '../api/lossReports'
import type { OverviewTicket, ProductionOverview } from '../api/productionOrders'
import { flowStages, matchTicket, overdueBands, rateFloor, recentMonths, summarizeOutput } from './overviewMetrics'

const TODAY = '2026-12-23'
const ticket = (dueDate: string | null) =>
  ({ dueDate, overdue: dueDate != null && dueDate < TODAY }) as OverviewTicket

describe('phiếu quá hạn', () => {
  it('chia đúng ranh giới nhóm, tổng bằng số phiếu quá hạn', () => {
    const tickets = ['2026-12-22', '2026-12-16', '2026-12-15', '2026-12-09', '2026-12-08', '2026-11-23', '2026-11-22', TODAY, null].map(ticket)
    expect(overdueBands(tickets, TODAY).map((band) => band.count)).toEqual([2, 2, 2, 1])
  })

  it('bộ lọc: hơn 7 ngày không gồm đúng 7 ngày, sắp đến hạn gồm hôm nay', () => {
    const match = (due: string | null, filter: 'overdue7' | 'dueSoon' | 'all') => matchTicket(ticket(due), filter, TODAY, 3)
    expect(match('2026-12-16', 'overdue7')).toBe(false)
    expect(match('2026-12-15', 'overdue7')).toBe(true)
    expect(match(TODAY, 'dueSoon')).toBe(true)
    expect(match('2026-12-26', 'dueSoon')).toBe(true)
    expect(match('2026-12-27', 'dueSoon')).toBe(false)
    expect(match('2026-12-22', 'dueSoon')).toBe(false)
    expect(match(null, 'dueSoon')).toBe(false)
    expect(match(null, 'all')).toBe(true)
  })
})

describe('flowStages', () => {
  it('gộp Cắt cây vào Đúc, giữ nguyên tổng, báo khâu chưa ai nhận', () => {
    const stages = [
      { key: 'CASTING', label: 'Đúc', waiting: 5, working: 0 },
      { key: 'CUT', label: 'Cắt cây', waiting: 2, working: 0 },
      { key: 'FILING', label: 'Nguội', waiting: 1, working: 3 },
      { key: 'STOCK', label: 'Chờ nhập kho', waiting: 4, working: 0 },
    ] as ProductionOverview['stages']
    expect(flowStages(stages).map((s) => [s.key, s.total, s.idle])).toEqual([
      ['CASTING', 7, true],
      ['FILING', 4, false],
      ['STOCK', 4, false],
    ])
  })
})

describe('rateFloor', () => {
  it('chừa chỗ dưới điểm thấp nhất, không xuống dưới 0', () => {
    expect(rateFloor([97, 100])).toBe(80)
    expect(rateFloor([null, 62])).toBe(60)
    expect(rateFloor([60])).toBe(50)
    expect(rateFloor([0, 100])).toBe(0)
    expect(rateFloor([null])).toBe(0)
  })
})

describe('sản lượng thợ', () => {
  const row = (over: Partial<WorkerOutput['rows'][number]>): WorkerOutput['rows'][number] => ({
    workerKey: 'a', workerName: 'A', stage: 'FILING', qty: 10, orderIds: ['1', '2'],
    lossGram: '2', productGram: '100', lossPercent: '2', limitPercent: null, ...over,
  })
  it('đơn đếm không trùng giữa các khâu, khâu không cân không tính vào hao', () => {
    const rows = [row({}), row({ stage: 'ENGRAVING', qty: 5, orderIds: ['2', '3'], lossGram: null, productGram: '0' }), row({ workerKey: 'b' })]
    expect(summarizeOutput(rows, 'a')).toMatchObject({ qty: 15, orders: 3, lossGram: 2, lossPercent: 2 })
    expect(summarizeOutput(rows, null)).toMatchObject({ qty: 25, orders: 3, lossGram: 4, lossPercent: 2 })
    expect(summarizeOutput([], null)).toMatchObject({ qty: 0, lossGram: null, lossPercent: null })
  })
  it('các tháng gần nhất qua năm mới', () => {
    expect(recentMonths('2027-01-05', 3)).toEqual(['2026-11', '2026-12', '2027-01'])
  })
})
