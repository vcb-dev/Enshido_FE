import { apiFetch } from './auth'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'
const BASE = '/tv-board'
const DISPLAY_TIMEOUT_MS = 20_000

export type TvOutputBasis = 'FINAL_QC' | 'STOCKED' | 'SHIPPED' | 'SHIPPED_APPROVED'

export type TvOutputBoard = {
  month: string
  today: string
  actual: number
  todayQty: number
  yesterdayQty: number
  days: { day: string; qty: number; off: boolean }[]
  /** Null = tháng này chưa ai đặt mục tiêu. */
  target: {
    qty: number
    workDays: number
    passedDays: number
    /** Gồm cả hôm nay. */
    remainingDays: number
    requiredToday: number | null
    shortfall: number
    perDay: number | null
  } | null
}

export type TvDisplayData = {
  generatedAt: string
  /** Câu định nghĩa "xuất xưởng"; null = chưa chọn cách tính. */
  definition: string | null
  board: TvOutputBoard
}

/** Link chiếu sai hoặc đã đổi — khác mất mạng: phải lấy link mới, đợi thêm cũng không có số. */
export class TvLinkError extends Error {}

/**
 * Số cho màn TV. Không đi qua apiFetch: TV không có phiên đăng nhập, và mất mạng thì tự hỏi lại theo
 * chu kỳ chứ không vào chế độ ngoại tuyến của app. Có hạn giờ để một lần treo không làm đứng số.
 */
export async function getTvDisplayApi(token: string): Promise<TvDisplayData> {
  const res = await fetch(`${API_BASE}${BASE}/display/${encodeURIComponent(token)}`, {
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(DISPLAY_TIMEOUT_MS),
  })
  if (res.status === 404) throw new TvLinkError('Link chiếu không đúng hoặc đã được đổi')
  if (!res.ok) throw new Error(`Lỗi HTTP ${res.status}`)
  return (await res.json()) as TvDisplayData
}

export type TvOutputLine = { day: string; qty: number; code: string; orderCode: string; productName: string }

export type TvSettings = {
  month: string
  token: string | null
  basis: TvOutputBasis | null
  definitions: Record<TvOutputBasis, string>
  target: { targetQty: number; offDays: number[]; updatedByName: string; updatedAt: string } | null
  lines: TvOutputLine[]
}

/** `month` dạng YYYY-MM. */
export function getTvSettingsApi(month: string) {
  return apiFetch<TvSettings>(`${BASE}/settings?${new URLSearchParams({ month }).toString()}`)
}

export function saveTvTargetApi(
  month: string,
  payload: { targetQty: number; offDays: number[]; editReason?: string },
) {
  return apiFetch<TvSettings>(`${BASE}/targets/${month}`, { method: 'PUT', body: JSON.stringify(payload) })
}

export function saveTvBasisApi(payload: { basis: TvOutputBasis; editReason?: string }) {
  return apiFetch<{ success: true }>(`${BASE}/basis`, { method: 'PUT', body: JSON.stringify(payload) })
}

export function renewTvLinkApi() {
  return apiFetch<{ token: string }>(`${BASE}/link`, { method: 'POST', body: '{}' })
}
