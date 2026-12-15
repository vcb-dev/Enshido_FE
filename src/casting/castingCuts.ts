import type { CastingSlip } from '../api/castingSlips'
import type { ProductionStatus } from '../api/productionOrders'
import { STATUS_META } from '../orders/catalog'

export function hasCastingSlipCutData(slip: CastingSlip) {
  return slip.restWeightGram != null || slip.orders.some(
    (line) => line.blankQty != null || line.blankWeightGram != null,
  )
}

export function canCutCastingSlip(slip: CastingSlip) {
  return getCastingSlipCutBlockedReason(slip) === null
}

export function getCastingSlipCutBlockedReason(slip: CastingSlip): string | null {
  if (slip.status !== 'DONE') return 'Phiếu chưa Đúc xong.'
  if (hasCastingSlipCutData(slip)) return 'Phiếu đã cắt cây, không thể cắt lại.'
  if (!(Number(slip.castTreeWeightGram) > 0)) return 'Chưa có trọng lượng cây thông sau đúc.'
  if (!slip.orders.length) return 'Phiếu chưa có đơn để cắt cây.'
  const blocked = slip.orders.filter((line) => line.status !== 'CAST_DONE' || line.productionOrderCode)
  if (blocked.length) {
    return `Đơn ${blocked.map((line) => line.code).join(', ')} đã chuyển bước hoặc đã có lệnh sản xuất; không thể cắt cây.`
  }
  return null
}

/**
 * Thủ kho còn báo lỗi đúc được: phiếu chờ xác nhận, hoặc đã xác nhận Đúc xong mà chưa cắt cây
 * (2026-12-05 — xác nhận rồi mới thấy hỏng, vd đơn 1 sp hỏng cả đơn thì ô SL lỗi đúc lúc cắt cây
 * không ghi được).
 */
export function canReportCastFail(slip: CastingSlip) {
  return slip.status === 'PENDING_CONFIRMATION' || canCutCastingSlip(slip)
}

function asProductionStatus(value: string | null | undefined): ProductionStatus | null {
  if (!value) return null
  if (value === 'WAIT_COOLING') return 'WAIT_FILING'
  return value in STATUS_META ? (value as ProductionStatus) : null
}

/** Trạng thái hiện tại của một đơn trên phiếu đúc / sau cắt cây. */
export function slipOrderStatus(line: CastingSlip['orders'][number]): ProductionStatus | null {
  return asProductionStatus(line.orderStatus ?? line.status)
}

/** Trạng thái lộ trình các đơn trên phiếu — sau cắt cây hiện từ Chờ nguội trở đi. */
export function slipJourneyStatuses(slip: CastingSlip): ProductionStatus[] {
  const seen = new Set<ProductionStatus>()
  const statuses: ProductionStatus[] = []
  for (const line of slip.orders) {
    const status = asProductionStatus(line.orderStatus ?? line.status)
    if (!status || seen.has(status)) continue
    seen.add(status)
    statuses.push(status)
  }
  return statuses
}

/** Mã lệnh SX các đơn đã cắt cây trên những phiếu đúc này (bỏ trùng, giữ thứ tự trên phiếu). */
export function cutProductionOrderCodes(slips: CastingSlip[]): string[] {
  const codes = slips.flatMap((slip) =>
    slip.orders.map((line) => line.productionOrderCode).filter((code): code is string => Boolean(code)),
  )
  return [...new Set(codes)]
}

/** Trang in phiếu tổng nhiều lệnh SX một lượt, mỗi lệnh một trang. */
export function productionBatchPrintUrl(codes: string[]) {
  return `/orders/print-batch?codes=${codes.map(encodeURIComponent).join(',')}`
}
