import { describe, expect, it } from 'vitest'
import { filterWorkerOrders, summarizeWorkerOrders, workerOrderSheets, type WorkerOrderRow } from './workerOrders'

const row = (patch: Partial<WorkerOrderRow>): WorkerOrderRow => ({
  workerKey: 'a',
  workerName: 'Thợ A',
  stage: 'FILING',
  metal: 'SILVER',
  orderCode: 'DH001',
  productNames: ['Nhẫn trơn'],
  qty: 5,
  inGram: '52',
  returnedGram: '51',
  productGram: '50',
  lossGram: '1',
  lossPercent: '2',
  limitPercent: '1.5',
  waiting: false,
  days: ['2026-12-05', '2026-12-09'],
  tickets: [],
  ...patch,
})
const rows = [
  row({ tickets: [{ ...row({}), code: 'A001-1' }] }),
  row({ stage: 'PLATING', lossGram: '3', productGram: '50' }),
  row({ workerKey: 'b', workerName: 'Thợ B', orderCode: 'DH002', productNames: ['Lắc tay'] }),
]

describe('lọc đơn theo thợ', () => {
  const none = { stage: '', worker: '', search: '' }
  it('theo khâu, theo thợ', () => {
    expect(filterWorkerOrders(rows, { ...none, stage: 'FILING' })).toHaveLength(2)
    expect(filterWorkerOrders(rows, { ...none, stage: 'FILING', worker: 'b' })).toEqual([rows[2]])
  })
  it('tìm không dấu theo sản phẩm và mã phiếu', () => {
    expect(filterWorkerOrders(rows, { ...none, search: 'lac tay' })).toEqual([rows[2]])
    expect(filterWorkerOrders(rows, { ...none, search: 'a001-1' })).toEqual([rows[0]])
  })
})

describe('dòng tổng', () => {
  it('một đơn qua hai khâu đếm một lần, % hao tính trên tổng hàng đạt', () => {
    expect(summarizeWorkerOrders(rows)).toMatchObject({
      orders: 2,
      workers: 2,
      qty: 15,
      productGram: 150,
      lossGram: 5,
      lossPercent: 3.33,
      mixed: false,
    })
  })
  it('không cộng gram vàng vào bạc', () => {
    const total = summarizeWorkerOrders([...rows, row({ metal: 'GOLD', lossGram: '9' })])
    expect(total).toMatchObject({ mixed: true, metal: 'SILVER', lossGram: 5, qty: 20 })
    expect(summarizeWorkerOrders([row({ metal: 'GOLD', lossGram: '9' })])).toMatchObject({ metal: 'GOLD', lossGram: 9 })
  })
  it('chưa chốt cân thì trống, không phải 0', () => {
    const waiting = row({ inGram: null, returnedGram: null, productGram: null, lossGram: null, waiting: true })
    expect(summarizeWorkerOrders([waiting])).toMatchObject({ qty: 5, lossGram: null, lossPercent: null, waiting: true })
  })
})

it('Excel: số cột khớp tiêu đề, có dòng tổng', () => {
  const [orders, tickets] = workerOrderSheets('2026-12', rows)
  expect(orders.rows).toHaveLength(rows.length + 2)
  expect(orders.rows[1]).toHaveLength(orders.rows[0].length)
  expect(orders.widths).toHaveLength(orders.rows[0].length)
  expect(orders.rows[1][0]).toBe('12/2026')
  expect(orders.rows[0][1]).toMatchObject({ value: 'Ngày QC nhận' })
  expect(orders.rows[1][1]).toBe('05/12/2026, 09/12/2026')
  expect(tickets.rows).toHaveLength(2)
  expect(tickets.rows[1]).toHaveLength(tickets.rows[0].length)
})
