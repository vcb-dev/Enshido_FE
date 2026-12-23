import { describe, expect, it } from 'vitest'
import type { OverviewTicket } from '../api/productionOrders'
import { activeRange, drillTickets, encodeDrill, foldText, parseDrill, ticketFilters, type DrillSpec } from './drill'
import { overdueBands } from './overviewMetrics'

const TODAY = '2026-12-23'

describe('ngăn chi tiết lưu trên URL', () => {
  it('ghi rồi đọc lại đúng, kể cả tên thợ có dấu và ký tự &', () => {
    const spec: DrillSpec = { kind: 'performance', from: '2026-12-01', to: TODAY, stage: 'FILING', worker: 'name:Tú & Đạt' }
    const url = new URLSearchParams({ drill: encodeDrill(spec) }).toString()
    expect(parseDrill(new URLSearchParams(url).get('drill'))).toEqual(spec)
  })

  it('bỏ ô trống; loại lạ hoặc thiếu thì không mở', () => {
    expect(encodeDrill({ kind: 'debts', show: undefined })).toBe('kind=debts')
    expect(parseDrill('kind=xoa-het')).toBeNull()
    expect(parseDrill('kind=finished&from=xx&to=2026-12-23')).toBeNull()
    expect(parseDrill(null)).toBeNull()
  })

  it('kỳ trước chỉ dùng khi có đủ khoảng ngày', () => {
    const spec: DrillSpec = { kind: 'qc', from: '2026-12-17', to: TODAY, prev: '1' }
    expect(activeRange(spec)).toEqual({ from: '2026-12-17', to: TODAY })
    expect(activeRange({ ...spec, pfrom: '2026-12-10', pto: '2026-12-16' })).toEqual({ from: '2026-12-10', to: '2026-12-16' })
  })
})

describe('phiếu đứng sau con số', () => {
  const ticket = (stage: OverviewTicket['stage'], dueDate: string | null, working = false) =>
    ({ stage, dueDate, working, overdue: dueDate != null && dueDate < TODAY }) as OverviewTicket
  const tickets = [
    ticket('CASTING', '2026-12-22'),
    ticket('CUT', '2026-12-10', true),
    ticket('FILING', '2026-11-01'),
    ticket('STOCK', null),
  ]

  it('ô Đúc gồm cả Cắt cây', () => {
    expect(drillTickets(tickets, { kind: 'tickets', stage: 'CASTING' }, TODAY)).toHaveLength(2)
  })

  it('nút lọc theo ngày trễ khớp số trên biểu đồ', () => {
    const spec: DrillSpec = { kind: 'tickets', late: 'overdue' }
    const late = drillTickets(tickets, spec, TODAY)
    const counts = ticketFilters(spec, TODAY).map((filter) => late.filter(filter.match).length)
    expect(counts).toEqual([3, ...overdueBands(tickets, TODAY).map((band) => band.count)])
  })

  it('phiếu công đoạn chỉ tính Nguội → Xi', () => {
    const filter = ticketFilters({ kind: 'tickets' }, TODAY).find((item) => item.value === 'worker')!
    expect(tickets.filter(filter.match).map((item) => item.stage)).toEqual(['FILING'])
  })
})

it('foldText bỏ dấu tiếng Việt', () => {
  expect(foldText('Nhẫn Đính Đá')).toBe('nhan dinh da')
})
