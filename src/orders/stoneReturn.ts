import type { StoneLine } from '../api/productionOrders'

const COUNT_UNITS = new Set(['viên', 'vien'])

/**
 * Xem trước đá thừa của một mã khi QC cân gói thừa — khớp cách BE tính: viên thừa = viên cấp ×
 * TL thừa / TL cấp; SL xuất = SL cấp × (TL cấp − TL thừa) / TL cấp (mã tính theo viên làm tròn).
 * BE chia theo từng lần cấp nên con số cuối có thể lệch ±1 viên khi một mã được cấp nhiều lần.
 */
export function stoneReturnPreview(line: Pick<StoneLine, 'qty' | 'stoneCount' | 'weight' | 'unit'>, returned: number) {
  const weight = Number(line.weight)
  if (!(weight > 0) || !(returned >= 0)) return null
  const ratio = Math.min(returned / weight, 1)
  const qty = Number(line.qty) * (1 - ratio)
  return {
    /** null = đá tính theo ct / g không đếm viên. */
    returnedCount: line.stoneCount != null ? Math.round(line.stoneCount * ratio) : null,
    usedQty: COUNT_UNITS.has(line.unit.trim().toLowerCase())
      ? Math.round(qty)
      : Math.round(qty * 10_000) / 10_000,
  }
}

/** Nguồn của TL đá gắn — hiện kèm số để QC biết hệ thống lấy từ đâu. */
export type StoneSetSource = 'none' | 'pack' | 'count' | 'handed'

export const STONE_SET_SOURCE_LABEL: Record<StoneSetSource, string> = {
  none: 'thợ trả lại hết đá — không tính đá',
  pack: 'TL đá cấp − gói thừa',
  count: 'chia theo số viên gắn',
  handed: 'TL đá đã cấp',
}

/**
 * TL đá gắn lên BTP ở khâu Vào đá (g) = đá thực tế giao — khớp thứ tự BE dùng khi QC nhận lại
 * (2026-11-30, người dùng chốt: hao bạc Vào đá tính theo đá thực tế, không còn lấy TL đá 3D):
 * 0. Thợ không gắn viên đá nào — gói thừa QC cân bằng toàn bộ đá đang giữ, hoặc đã trả hết túi
 *    giữa khâu: 0;
 * 1. Mọi gói cấp đều cân: TL đá đã cấp − TL gói thừa QC cân;
 * 2. Dòng cấp cũ đếm viên: chia TL đã cấp theo số viên gắn / số viên đã cấp;
 * 3. Có TL đá đã cấp: nguyên TL đó.
 * Trả null khi khâu chưa cấp đá nào.
 */
export function stoneSetWeight(input: {
  /** TL đá đã cấp cho khâu (g), đã trừ túi thợ trả giữa khâu; null = chưa cấp đá cân gói. */
  handedGram: number | null
  /** Mọi dòng cấp đều có TL gói. */
  allWeighed: boolean
  /** Tổng TL gói đá thừa QC cân (g). */
  returnedPackGram: number
  /** Số viên đã cấp (đã trừ trả giữa khâu); null = không đếm viên. */
  stonesHanded: number | null
  /** Số viên thợ trả lại (dòng cấp cũ đếm viên). */
  returnedCount: number
  /** Tổng TL túi thợ trả giữa khâu (g). */
  earlyReturnedGram?: number
}): { gram: number; source: StoneSetSource } | null {
  const round = (value: number) => Math.round(value * 10_000) / 10_000
  const handed = input.handedGram
  if (handed == null) return null
  if (
    input.allWeighed && handed > 0
      ? handed - input.returnedPackGram <= 1e-9
      : handed <= 0 && (input.earlyReturnedGram ?? 0) > 0
  ) {
    return { gram: 0, source: 'none' }
  }
  if (input.allWeighed) {
    return { gram: round(Math.max(handed - input.returnedPackGram, 0)), source: 'pack' }
  }
  if (input.stonesHanded != null && input.stonesHanded > 0) {
    const set = Math.max(0, input.stonesHanded - input.returnedCount)
    return { gram: round((handed * set) / input.stonesHanded), source: 'count' }
  }
  return { gram: round(handed), source: 'handed' }
}

/** TL đá 3D (g) của phần hàng giao = TL đá 3D cả đơn × SL giao / SL đơn; không khai 3D thì null. */
export function stone3dShare(stone3dGram: number | null, orderQty: number, handedQty: number): number | null {
  if (stone3dGram == null || !(stone3dGram > 0) || !(orderQty > 0)) return null
  return Math.round(((stone3dGram * handedQty) / orderQty) * 10_000) / 10_000
}

/** Mốc TL đá 3D lệch đá thực tế quá tỉ lệ này thì báo — thường do khai TL đá 3D sai (theo 1 sp, nhầm ct/g). */
export const STONE_3D_TOLERANCE = 0.3

/**
 * So TL đá 3D (đã chia theo SL giao) với đá thực tế gắn lên (TL gói cấp − gói thừa). Lệch quá
 * `STONE_3D_TOLERANCE` thì trả về số liệu để cảnh báo — hao hụt tính theo đá thực tế nên đây chỉ
 * nhắc rà lại file 3D hoặc gói đá thừa cân sai. Trả null khi không lệch hoặc thiếu số.
 */
export function stone3dMismatch(stone3dGram: number | null, actualGram: number | null) {
  if (stone3dGram == null || actualGram == null || !(stone3dGram > 0) || !(actualGram > 0)) return null
  const diff = stone3dGram - actualGram
  const ratio = diff / actualGram
  if (Math.abs(ratio) <= STONE_3D_TOLERANCE + 1e-9) return null
  const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits
  return {
    stone3dGram: round(stone3dGram, 4),
    actualGram: round(actualGram, 4),
    /** Âm = 3D nhẹ hơn thực tế. */
    diffGram: round(diff, 4),
    diffPercent: round(ratio * 100, 1),
  }
}
