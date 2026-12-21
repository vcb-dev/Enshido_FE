import { describe, expect, it } from 'vitest'
import { filterShipped, shippedBuckets, shippedCustomers, summarizeShipped, type ShippedOrderItem } from './shippedOrders'

const item = (overrides: Partial<ShippedOrderItem> = {}): ShippedOrderItem => ({
  key: 'PX0001:DH100',
  shipmentCode: 'PX0001',
  shippedAt: '2026-12-20',
  customerName: 'VCB',
  pendingApproval: false,
  intakeCode: 'DH100',
  orderCodes: ['A100'],
  sxCodes: ['SX100'],
  productNames: ['Nhẫn bạc'],
  sizeLabels: ['10'],
  placedBy: 'Lan',
  qty: 2,
  weightGram: '3.5',
  weightMissing: false,
  ...overrides,
})

describe('tab Đơn hàng xuất', () => {
  const items = [
    item(),
    item({ key: 'PX0002:DH100', shipmentCode: 'PX0002', customerName: 'VPC', pendingApproval: true, qty: 5, weightGram: '1.25' }),
    item({
      key: 'PX0002:A200',
      shipmentCode: 'PX0002',
      customerName: 'VPC',
      intakeCode: null,
      orderCodes: ['A200'],
      sxCodes: ['SX200'],
      productNames: ['Lắc tay'],
      shippedAt: '2026-12-18',
      weightGram: null,
      weightMissing: true,
    }),
  ]

  it('cộng số: đơn đếm theo DH khác nhau, phiếu chờ kế toán, TL bỏ dòng chưa có', () => {
    expect(summarizeShipped(items)).toEqual({
      shipments: 2,
      pendingShipments: 1,
      orders: 2,
      qty: 9,
      weightGram: 4.75,
      weightMissing: true,
    })
    expect(summarizeShipped([])).toMatchObject({ orders: 0, weightGram: null })
  })

  it('lọc theo khách và tìm không dấu', () => {
    expect(filterShipped(items, 'VCB', '')).toHaveLength(1)
    expect(filterShipped(items, null, 'lac').map((row) => row.key)).toEqual(['PX0002:A200'])
    expect(filterShipped(items, null, 'sx100')).toHaveLength(2)
    expect(shippedCustomers(items)).toEqual(['VPC', 'VCB'])
  })

  it('biểu đồ theo ngày, kỳ dài thì theo tháng', () => {
    const daily = shippedBuckets(items, '2026-12-17', '2026-12-20')
    expect(daily.byMonth).toBe(false)
    expect(daily.buckets).toEqual([
      { key: '2026-12-17', orders: 0, qty: 0 },
      { key: '2026-12-18', orders: 1, qty: 2 },
      { key: '2026-12-19', orders: 0, qty: 0 },
      { key: '2026-12-20', orders: 1, qty: 7 },
    ])
    const monthly = shippedBuckets(items, '2026-10-01', '2026-12-20')
    expect(monthly.byMonth).toBe(true)
    expect(monthly.buckets.map((bucket) => [bucket.key, bucket.orders, bucket.qty])).toEqual([
      ['2026-10', 0, 0],
      ['2026-11', 0, 0],
      ['2026-12', 2, 9],
    ])
  })
})
