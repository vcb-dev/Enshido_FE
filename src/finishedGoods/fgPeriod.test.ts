import { describe, expect, it } from 'vitest'
import { fgFlowStatus, type FinishedGoodsStockRow } from '../api/finishedGoods'
import { monthPeriod } from '../warehouses/warehousePeriod'
import { fgReceiptInPeriod, fgStockInPeriod, withFgPeriodFigures } from './fgPeriod'

const november = monthPeriod('2026-11')

const zero = {
  openingQty: '0',
  openingAmount: '0',
  inQty: '0',
  inAmount: '0',
  outQty: '0',
  outAmount: '0',
  qty: '0',
  amount: '0',
}

function row(patch: Partial<FinishedGoodsStockRow>): FinishedGoodsStockRow {
  return {
    id: 'r1',
    orderCode: 'A001',
    receivedAt: '2026-11-05T03:00:00.000Z',
    qty: '5',
    amount: '500',
    shippedQty: 0,
    remainingQty: 5,
    ...patch,
  } as FinishedGoodsStockRow
}

describe('fgStockInPeriod', () => {
  it('hiện đơn có số trong kỳ', () => {
    expect(fgStockInPeriod(row({ period: { ...zero, inQty: '5', qty: '5' } }), november)).toBe(true)
    expect(fgStockInPeriod(row({ period: { ...zero, openingQty: '2', qty: '2' } }), november)).toBe(true)
    expect(fgStockInPeriod(row({ period: { ...zero, openingQty: '2', outQty: '2' } }), november)).toBe(true)
  })

  it('ẩn đơn đã xuất hết trước kỳ hoặc nhập sau kỳ', () => {
    expect(fgStockInPeriod(row({ qty: '0', shippedQty: 5, period: zero }), november)).toBe(false)
    expect(fgStockInPeriod(row({ receivedAt: '2026-12-02T03:00:00.000Z', period: zero }), november)).toBe(false)
  })

  it('đơn chờ nhập hiện từ ngày tạo, kể cả kỳ sau', () => {
    const waiting = row({ qty: '0', shippedQty: 0, remainingQty: 0, period: zero })
    expect(fgStockInPeriod(waiting, november)).toBe(true)
    expect(fgStockInPeriod(waiting, monthPeriod('2026-12'))).toBe(true)
    expect(fgStockInPeriod(waiting, monthPeriod('2026-10'))).toBe(false)
  })

  it('dòng chưa có số theo kỳ (vừa thêm, chưa tải lại) luôn hiện', () => {
    expect(fgStockInPeriod(row({ period: undefined }), november)).toBe(true)
  })
})

describe('withFgPeriodFigures', () => {
  it('thay số bằng số theo kỳ, trạng thái kho giữ theo số hiện tại', () => {
    // Hiện tại: còn 5, đã xuất 3 → Chờ xuất. Cuối tháng 11 đã hết (đầu kỳ 3, xuất 3).
    const current = row({ qty: '5', shippedQty: 3, period: { ...zero, openingQty: '3', outQty: '3', qty: '0' } })
    const shown = withFgPeriodFigures(current)
    expect(shown.qty).toBe('0')
    expect(shown.openingQty).toBe('3')
    expect(shown.remainingQty).toBe(5)
    expect(fgFlowStatus(shown)).toBe('WAITING_OUT')
    expect(fgFlowStatus(current)).toBe('WAITING_OUT')
  })

  it('không có số theo kỳ thì giữ nguyên dòng', () => {
    const current = row({ period: null })
    expect(withFgPeriodFigures(current)).toBe(current)
  })
})

describe('fgReceiptInPeriod', () => {
  it('đã nhập thì theo ngày nhập giờ Việt Nam', () => {
    expect(fgReceiptInPeriod({ status: 'RECEIVED', receivedAt: '2026-11-30T18:00:00.000Z' }, november)).toBe(false)
    expect(fgReceiptInPeriod({ status: 'RECEIVED', receivedAt: '2026-10-31T18:00:00.000Z' }, november)).toBe(true)
  })

  it('còn chờ nhập thì hiện mọi kỳ từ ngày tạo', () => {
    expect(fgReceiptInPeriod({ status: 'PENDING', receivedAt: '2026-10-20T03:00:00.000Z' }, november)).toBe(true)
    expect(fgReceiptInPeriod({ status: 'PENDING', receivedAt: '2026-12-01T03:00:00.000Z' }, november)).toBe(false)
  })
})
