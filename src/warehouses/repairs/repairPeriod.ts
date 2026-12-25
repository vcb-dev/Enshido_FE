import type { RepairItem } from '../../api/repairs'
import type { WarehousePeriod } from '../warehousePeriod'

/**
 * Hàng có mặt trong kho sửa chữa lúc nào đó trong kỳ: nhận trước cuối kỳ, chưa trả đủ trước đầu kỳ.
 * Dùng chung cho bảng Kho sửa chữa (thủ kho xem theo kỳ) và sheet sửa chữa của file Excel kiểm kê —
 * hàng gửi kỳ trước mà chưa trả vẫn hiện ở kỳ sau.
 */
export function repairInPeriod(item: RepairItem, period: WarehousePeriod) {
  if (item.receivedAt.slice(0, 10) > period.to) return false
  const returnedBefore =
    item.returnedAt && item.returnedQty != null && item.returnedAt.slice(0, 10) < period.from
      ? item.returnedQty
      : 0
  return item.qty - returnedBefore > 0
}

/** Hàng trả trong kỳ — Thành tiền sửa của kỳ chỉ cộng các dòng này, khớp doanh thu sửa chữa màn Kế toán. */
export function repairReturnedInPeriod(item: RepairItem, period: WarehousePeriod) {
  const day = item.returnedAt?.slice(0, 10)
  return day != null && day >= period.from && day <= period.to
}
