import type { ShippedOrdersReport } from '../api/productionOrders'
import { addDays } from './lossReport'

export type ShippedOrderItem = ShippedOrdersReport['items'][number]

/** Khoá đơn hàng của dòng: mã DH…, đơn không có DH thì mã lệnh. */
export const orderKeyOf = (item: ShippedOrderItem) => item.intakeCode ?? item.orderCodes[0] ?? item.key

/** Bỏ dấu + chữ thường để tìm "nhan" ra "Nhẫn". */
function fold(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
}

/** Lọc theo khách và chữ tìm (mã phiếu / DH / lệnh / SX / tên SP / người đặt). */
export function filterShipped(items: readonly ShippedOrderItem[], customer: string | null, search: string) {
  const keyword = fold(search.trim())
  return items.filter((item) => {
    if (customer && item.customerName !== customer) return false
    if (!keyword) return true
    const haystack = [
      item.shipmentCode,
      item.intakeCode,
      item.placedBy,
      ...item.orderCodes,
      ...item.sxCodes,
      ...item.productNames,
    ]
      .filter(Boolean)
      .join(' ')
    return fold(haystack).includes(keyword)
  })
}

/**
 * Số tổng của các dòng đang hiện. "Đơn" đếm theo DH khác nhau — một đơn xuất làm hai phiếu vẫn
 * tính một đơn. TL null khi chưa dòng nào có TL.
 */
export function summarizeShipped(items: readonly ShippedOrderItem[]) {
  const known = items.filter((item) => item.weightGram != null)
  return {
    shipments: new Set(items.map((item) => item.shipmentCode)).size,
    pendingShipments: new Set(items.filter((item) => item.pendingApproval).map((item) => item.shipmentCode)).size,
    orders: new Set(items.map(orderKeyOf)).size,
    qty: items.reduce((sum, item) => sum + item.qty, 0),
    weightGram: known.length ? Math.round(known.reduce((sum, item) => sum + Number(item.weightGram), 0) * 100) / 100 : null,
    weightMissing: items.some((item) => item.weightMissing),
  }
}

/** Khách có trong kỳ, nhiều sản phẩm nhất lên đầu. */
export function shippedCustomers(items: readonly ShippedOrderItem[]) {
  const qty = new Map<string, number>()
  for (const item of items) qty.set(item.customerName, (qty.get(item.customerName) ?? 0) + item.qty)
  return [...qty.entries()]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'vi'))
    .map(([customerName]) => customerName)
}

/**
 * Cột biểu đồ: mỗi ngày trong kỳ một cột (kể cả ngày không xuất), kỳ dài hơn `maxDays` ngày thì
 * gom theo tháng. Mỗi cột: số đơn (DH khác nhau) và số sản phẩm.
 */
export function shippedBuckets(items: readonly ShippedOrderItem[], from: string, to: string, maxDays = 31) {
  const days: string[] = []
  for (let day = from; day <= to && days.length <= 400; day = addDays(day, 1)) days.push(day)
  const byMonth = days.length > maxDays
  const keyOf = (day: string) => (byMonth ? day.slice(0, 7) : day)
  const keys = [...new Set(days.map(keyOf))]
  const buckets = new Map(keys.map((key) => [key, { key, orders: new Set<string>(), qty: 0 }]))
  for (const item of items) {
    const bucket = buckets.get(keyOf(item.shippedAt))
    if (!bucket) continue
    bucket.orders.add(orderKeyOf(item))
    bucket.qty += item.qty
  }
  return {
    byMonth,
    buckets: [...buckets.values()].map((bucket) => ({ key: bucket.key, orders: bucket.orders.size, qty: bucket.qty })),
  }
}

