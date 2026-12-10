import { fgFlowStatus, type FinishedGoodsReceiptRow, type FinishedGoodsStockRow } from '../api/finishedGoods'
import { inPeriod, vnDayOf, type WarehousePeriod } from '../warehouses/warehousePeriod'

/**
 * Key bảng Tồn theo kỳ. Vẫn nằm dưới ['finished-goods-stock'] nên mọi chỗ làm mới / vá tồn thành phẩm
 * theo tiền tố đó (nhập, xuất, phiếu xuất…) đều chạm cả bảng này.
 */
export function fgStockPeriodKey(period: WarehousePeriod) {
  return ['finished-goods-stock', 'period', period.from, period.to] as const
}

/**
 * Đơn hiện trên bảng Tồn kho thành phẩm theo kỳ: có số trong kỳ (đầu kỳ / nhập / xuất / cuối kỳ khác 0),
 * hoặc đang chờ nhập từ trước cuối kỳ (chưa có số nhưng thủ kho còn phải nhận). Đơn đã xuất hết trước kỳ
 * hay nhập sau kỳ thì ẩn. Dòng không kèm số theo kỳ (vừa thêm, chưa tải lại) luôn hiện.
 */
export function fgStockInPeriod(row: FinishedGoodsStockRow, period: WarehousePeriod) {
  const p = row.period
  if (!p) return true
  if ([p.openingQty, p.inQty, p.outQty, p.qty].some((value) => Number(value) !== 0)) return true
  return fgFlowStatus(row) === 'WAITING_IN' && vnDayOf(row.receivedAt) <= period.to
}

/**
 * Dòng hiện trên bảng Tồn: có số theo kỳ thì thay đầu kỳ / nhập / xuất / cuối kỳ bằng số đó. Trạng thái
 * kho chốt theo số hiện tại trước khi thay; còn hàng để xuất (`remainingQty`) cũng giữ số hiện tại.
 */
export function withFgPeriodFigures(row: FinishedGoodsStockRow): FinishedGoodsStockRow {
  const p = row.period
  if (!p) return row
  return {
    ...row,
    flowStatus: fgFlowStatus(row),
    openingQty: p.openingQty,
    openingAmount: p.openingAmount,
    inQty: p.inQty,
    inAmount: p.inAmount,
    outQty: p.outQty,
    outAmount: p.outAmount,
    qty: p.qty,
    amount: p.amount,
  }
}

/** Dòng tab Nhập theo kỳ: đã nhập thì theo ngày nhập; còn chờ nhập thì hiện từ ngày tạo tới khi nhận. */
export function fgReceiptInPeriod(row: Pick<FinishedGoodsReceiptRow, 'status' | 'receivedAt'>, period: WarehousePeriod) {
  const day = vnDayOf(row.receivedAt)
  return row.status === 'PENDING' ? Boolean(day) && day <= period.to : inPeriod(day, period)
}
