import type { FinishedGoodsStockRow } from '../api/finishedGoods'
import { formatQty } from '../api/inventory'
import { STAGE_LABEL } from '../orders/catalog'

/**
 * TL một thành phẩm hiện trên Tồn: TL nhập tay (thủ kho cân) nếu có, không thì TL QC cân gần
 * nhất của lệnh SX — kèm khâu đã cân khi không phải Xi (đơn Chuyển khâu bỏ qua Xi).
 */
export function fgWeightOf(row: Pick<FinishedGoodsStockRow, 'weight' | 'measuredWeight' | 'measuredStage'>) {
  if (row.weight != null && row.weight !== '') {
    return { gram: row.weight, text: `${formatQty(row.weight)} g`, source: null as string | null }
  }
  if (row.measuredWeight != null && row.measuredWeight !== '') {
    const source = row.measuredStage ? `QC cân ở ${STAGE_LABEL[row.measuredStage]}` : 'QC cân'
    return { gram: row.measuredWeight, text: `${formatQty(row.measuredWeight)} g`, source }
  }
  return null
}

/** Ghi chú nguồn TL: chỉ nói rõ khi TL lấy từ khâu trước Xi. */
export function fgWeightNote(row: Pick<FinishedGoodsStockRow, 'weight' | 'measuredWeight' | 'measuredStage'>) {
  const weight = fgWeightOf(row)
  if (!weight?.source || row.measuredStage === 'PLATING') return null
  return `theo ${STAGE_LABEL[row.measuredStage!]}`
}
