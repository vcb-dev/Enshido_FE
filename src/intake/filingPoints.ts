/** Điểm quy đổi khâu Nguội cho MỘT sản phẩm (tính KPI thợ sau này). null = chưa có điểm, không tự điền số. */
export const FILING_POINTS_LABEL = 'Điểm khâu Nguội (mỗi sản phẩm)'
export const NO_FILING_POINTS = 'Chưa có điểm'

/** Khớp giới hạn ở BE. */
const MAX_POINTS = 100_000

export function formatFilingPoints(value: string | null | undefined) {
  if (value == null || value === '') return NO_FILING_POINTS
  return `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} điểm`
}

/** Ô nhập → payload: để trống là không có điểm. */
export function filingPointsPayload(value: string): number | null {
  const text = value.trim()
  return text ? Number(text) : null
}

/** Rule của ô nhập: không bắt buộc, có nhập thì phải lớn hơn 0 và tối đa 2 số lẻ. */
export function validateFilingPoints(value: unknown): true | string {
  const text = String(value ?? '').trim()
  if (!text) return true
  const points = Number(text)
  if (!Number.isFinite(points) || points <= 0) return 'Nhập điểm lớn hơn 0 hoặc để trống'
  if (/\.\d{3,}$/.test(text)) return 'Tối đa 2 số lẻ'
  if (points > MAX_POINTS) return 'Điểm tối đa 100.000'
  return true
}
