import type { AccountingUnit, CashCategory, ExpenseCategory, IncomeSource, PurchaseGroup } from '../api/accounting'
import { addDays, weekStart } from '../dashboard/lossReport'

export const ACCOUNTING_COLOR = {
  income: '#8a5a1f',
  expense: '#e0ab7a',
  repair: '#2f8f97',
  other: '#c99a2e',
  /** Nhập đậm, xuất nhạt để người mù màu đỏ – lục vẫn tách được hai đường. */
  in: '#0f6b45',
  out: '#e58a63',
}

// ——— Khoản mục ———

export const INCOME_SOURCE: Record<IncomeSource, { label: string; color: string }> = {
  PRODUCTION: { label: 'Doanh thu sản xuất', color: ACCOUNTING_COLOR.income },
  REPAIR: { label: 'Doanh thu sửa chữa', color: ACCOUNTING_COLOR.repair },
  OTHER: { label: 'Doanh thu khác', color: ACCOUNTING_COLOR.other },
}

export const PURCHASE_LABEL: Record<PurchaseGroup, string> = {
  SILVER: 'Mua bạc',
  STONE: 'Mua đá',
  CONSUMABLE: 'Vật tư tiêu hao',
  TOOL: 'Tài sản, công cụ, dụng cụ',
  OTHER: 'Vàng, đồng, BTP và NVL khác',
}

/**
 * `legacy`: khoản cũ, không ghi mới và không tính doanh thu — tiền sửa chữa nay lấy từ Kho sửa chữa, cộng
 * thêm khoản ghi tay sẽ tính hai lần.
 */
export const CASH_CATEGORIES: { value: CashCategory; label: string; income: boolean; legacy?: boolean }[] = [
  { value: 'REPAIR_INCOME', label: 'Gia công, sửa chữa (cũ)', income: true, legacy: true },
  { value: 'STONE_SALE', label: 'Bán đá', income: true },
  { value: 'OTHER_INCOME', label: 'Thu khác', income: true },
  { value: 'RENT', label: 'Mặt bằng', income: false },
  { value: 'UTILITIES', label: 'Điện nước', income: false },
  { value: 'OFFICE', label: 'Văn phòng phẩm', income: false },
  { value: 'OTHER_EXPENSE', label: 'Chi phí khác', income: false },
]
const categoryOf = (value: CashCategory) => CASH_CATEGORIES.find((item) => item.value === value)!
export const cashLabel = (value: CashCategory) => categoryOf(value).label
export const isIncome = (value: CashCategory) => categoryOf(value).income
export const isExpenseCategory = (value: CashCategory): value is ExpenseCategory => !isIncome(value)

export const isLegacy = (value: CashCategory) => Boolean(categoryOf(value).legacy)
/** Khoản thu ghi tay được cộng vào Doanh thu khác — khớp cách cộng của server. */
export const isCountedIncome = (value: CashCategory) => isIncome(value) && !isLegacy(value)

// ——— Số tiền ———

const short = (value: number, digits: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: digits })

/** Tiền rút gọn: { value: "2,05", unit: "tỷ" }, { value: "440", unit: "triệu" }. */
export function moneyParts(value: number): { value: string; unit: string } {
  const abs = Math.abs(value)
  // Ngưỡng tính theo số sau làm tròn, không để ra "1.000 triệu".
  if (abs >= 999_500_000) return { value: short(value / 1e9, 2), unit: 'tỷ' }
  if (abs >= 999_500) return { value: short(value / 1e6, abs >= 1e8 ? 0 : 1), unit: 'triệu' }
  if (abs >= 1000) return { value: short(value / 1000, 0), unit: 'nghìn' }
  return { value: short(value, 0), unit: 'đ' }
}

export function moneyShort(value: number) {
  if (value === 0) return '0'
  const parts = moneyParts(value)
  return `${parts.value} ${parts.unit}`
}

/** "1.250.000 đ" */
export const moneyFull = (value: number) => `${value.toLocaleString('vi-VN', { maximumFractionDigits: 0 })} đ`

/** Đơn vị triệu đồng cho bảng tồn: "320", "13,3". */
export const inMillions = (value: number) => short(value / 1e6, Math.abs(value) >= 1e8 ? 0 : 1)

export const grams = (value: number) => short(value, 1)

// ——— Kỳ xem ———

export const UNIT_OPTIONS: { value: AccountingUnit; label: string }[] = [
  { value: 'week', label: 'Tuần' },
  { value: 'month', label: 'Tháng' },
  { value: 'quarter', label: 'Quý' },
]

const UNIT_WORD: Record<AccountingUnit, string> = { week: 'tuần', month: 'tháng', quarter: 'quý' }
export const unitWord = (unit: AccountingUnit) => UNIT_WORD[unit]

export const isUnit = (value: string | null): value is AccountingUnit => value != null && value in UNIT_WORD

/** Ngày thật dạng YYYY-MM-DD — chặn link gõ tay kiểu 2026-13-40. */
export function isDayKey(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
}

const monthStart = (key: string, months = 0) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10)
}

/** Tuần / tháng / quý chứa ngày `date` — cùng cách chia với server. */
export function unitRange(unit: AccountingUnit, date: string) {
  if (unit === 'week') {
    const from = weekStart(date)
    return { from, to: addDays(from, 6) }
  }
  if (unit === 'month') return { from: monthStart(date), to: addDays(monthStart(date, 1), -1) }
  const from = monthStart(date, -((Number(date.slice(5, 7)) - 1) % 3))
  return { from, to: addDays(monthStart(from, 3), -1) }
}

/** Ngày đầu của kỳ liền trước (-1) / liền sau (1). */
export function shiftPeriod(unit: AccountingUnit, date: string, step: 1 | -1) {
  const { from, to } = unitRange(unit, date)
  return unitRange(unit, addDays(step > 0 ? to : from, step)).from
}

/** "Tháng 12/2026", "Quý 4/2026", "Tuần 21/12 – 27/12/2026". */
export function periodLabel(unit: AccountingUnit, date: string) {
  const { from, to } = unitRange(unit, date)
  const [y, m, d] = from.split('-')
  if (unit === 'month') return `Tháng ${Number(m)}/${y}`
  if (unit === 'quarter') return `Quý ${Math.floor(Number(m) / 3) + 1}/${y}`
  const [ty, tm, td] = to.split('-')
  return `Tuần ${d}/${m}${ty === y ? '' : `/${y}`} – ${td}/${tm}/${ty}`
}

/** Nhãn một cột: "21/12", "14–20/12", "30/11–6/12"; cả tháng thì "T12". */
export function bucketLabel({ from, to }: { from: string; to: string }) {
  const [, m, d] = from.split('-').map(Number)
  const [, tm, td] = to.split('-').map(Number)
  if (from === to) return `${d}/${m}`
  if (unitRange('month', from).from === from && unitRange('month', from).to === to) return `T${m}`
  return m === tm ? `${d}–${td}/${m}` : `${d}/${m}–${td}/${tm}`
}

/** % thay đổi so với kỳ trước; kỳ trước 0 thì không so được. */
export function change(current: number, previous: number) {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null
}
