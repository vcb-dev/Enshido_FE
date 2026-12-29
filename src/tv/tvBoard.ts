import type { TvOutputBoard } from '../api/tvBoard'

/** Số cũ hơn mức này thì TV phải báo, không để trông như số mới. */
export const STALE_AFTER_MS = 15 * 60_000

export const TV_PATH = '/tv/'

/** Đang ở màn chiếu: không có ai đứng bấm nút, mọi thứ phải tự hồi phục. */
export const isTvPath = (pathname = window.location.pathname) => pathname.startsWith(TV_PATH)

/** So số đã xuất với mức cần có hôm nay; chưa có mục tiêu thì null. */
export function paceOf({ actual, target }: Pick<TvOutputBoard, 'actual' | 'target'>) {
  if (!target || target.requiredToday == null) return null
  if (target.shortfall === 0) return { tone: 'good', text: 'Đã đạt mục tiêu tháng' } as const
  const gap = actual - target.requiredToday
  const qty = Math.abs(gap).toLocaleString('vi-VN')
  if (gap === 0) return { tone: 'good', text: 'Đúng tiến độ' } as const
  return gap > 0
    ? ({ tone: 'good', text: `Nhanh hơn mức cần có ${qty} sản phẩm` } as const)
    : ({ tone: 'behind', text: `Chậm hơn mức cần có ${qty} sản phẩm` } as const)
}

/** Các Chủ nhật trong tháng YYYY-MM — chỉ để tích sẵn trên form, người nhập sửa rồi mới lưu. */
export function sundaysOf(month: string) {
  return daysOfMonth(month).filter((day) => weekdayOf(month, day) === 0)
}

export function daysOfMonth(month: string) {
  const [year, m] = month.split('-').map(Number)
  return Array.from({ length: new Date(Date.UTC(year, m, 0)).getUTCDate() }, (_, i) => i + 1)
}

/** 0 = Chủ nhật. */
export function weekdayOf(month: string, day: number) {
  return new Date(`${month}-${String(day).padStart(2, '0')}T00:00:00Z`).getUTCDay()
}
