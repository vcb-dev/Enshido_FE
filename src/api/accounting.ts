import { apiFetch } from './auth'
import type { RepairSource } from './repairs'

const BASE = '/accounting'

export type AccountingUnit = 'week' | 'month' | 'quarter'
export type IncomeSource = 'PRODUCTION' | 'REPAIR' | 'OTHER'
/** Chi phí chính theo nhóm hàng mua. `OTHER` = vàng, đồng, BTP và mã chưa rõ loại. */
export type PurchaseGroup = 'SILVER' | 'STONE' | 'CONSUMABLE' | 'TOOL' | 'OTHER'
export type CashCategory =
  | 'REPAIR_INCOME'
  | 'STONE_SALE'
  | 'OTHER_INCOME'
  | 'RENT'
  | 'UTILITIES'
  | 'OFFICE'
  | 'OTHER_EXPENSE'
export type ExpenseCategory = 'RENT' | 'UTILITIES' | 'OFFICE' | 'OTHER_EXPENSE'
export type SilverRow = 'S999' | 'S925' | 'ALLOY' | 'RECOVERED' | 'SCRAP' | 'OTHER'
export type MovementGroup = 'SILVER' | 'STONE' | 'CONSUMABLE'

export type Flow = { opening: number; in: number; out: number; closing: number }
export type FlowRow<K extends string> = Flow & { key: K; label: string }
export type AmountRow<K extends string> = { key: K; amount: number; count: number }
type Range = { from: string; to: string }

export type AccountingOverview = {
  generatedAt: string
  today: string
  period: Range & {
    unit: AccountingUnit
    previousFrom: string
    previousTo: string
    /** Kỳ chưa hết — kỳ trước chỉ tính ngần ấy ngày đầu kỳ. */
    partial: boolean
  }
  income: { total: number; previousTotal: number; sources: AmountRow<IncomeSource>[] }
  expense: {
    total: number
    previousTotal: number
    purchases: AmountRow<PurchaseGroup>[]
    others: AmountRow<ExpenseCategory>[]
    noSupplier: { count: number; amount: number }
  }
  /** Hàng sửa đã trả, có tiền mà chưa ghi ngày trả — chưa tính vào kỳ nào. */
  undatedRepairs: { count: number; amount: number }
  trend: { month: string; income: number; expense: number }[]
  shipments: {
    amount: number
    count: number
    pendingAmount: number
    pendingCount: number
    unpricedCount: number
    buckets: (Range & { amount: number; count: number })[]
    latest: AccountingShipment[]
  }
  /** Gram. */
  silver: { rows: FlowRow<SilverRow>[]; total: Flow }
  /** Tiền. */
  values: { rows: FlowRow<'STONE' | 'CONSUMABLE'>[]; total: Flow }
  movements: { buckets: Range[] } & Record<MovementGroup, { in: number; out: number }[]>
  scrap: { gram: number; previousGram: number; count: number; buckets: (Range & { gram: number; count: number })[] }
}

export type AccountingShipment = {
  code: string
  day: string
  customerName: string
  pendingApproval: boolean
  orderCodes: string[]
  qty: number
  amount: number
  /** Có dòng chưa nhập giá. */
  unpriced: boolean
}

/** Hàng sửa đã trả, tiền lấy từ Kho sửa chữa. */
export type AccountingRepair = {
  id: string
  /** Ngày trả hàng. */
  day: string
  source: RepairSource
  ticketCode: string | null
  productCode: string | null
  productName: string | null
  content: string
  /** SL trả. */
  qty: number
  amount: number
}

export type AccountingPurchase = {
  id: string
  day: string
  name: string
  sku: string | null
  group: PurchaseGroup
  warehouseName: string
  qty: number
  unitName: string
  amount: number
  supplierName: string | null
  noSupplier: boolean
  note: string | null
}

export type AccountingStockRow = {
  id: string
  sku: string | null
  name: string
  unitName: string
  group: PurchaseGroup
  silverRow: SilverRow | null
  gram: Flow
  amount: Flow
}

export type AccountingMovement = {
  id: string
  direction: 'IN' | 'OUT'
  day: string
  sku: string | null
  name: string
  group: PurchaseGroup
  silverRow: SilverRow | null
  qty: number
  unitName: string
  gram: number
  amount: number
  /** Người nhập (phiếu nhập) hoặc người nhận (phiếu xuất). */
  person: string | null
  note: string | null
}

export type AccountingScrap = {
  id: string
  day: string
  weekStart: string
  workerName: string
  gram: number
  receivedByName: string
  note: string | null
}

export type CashEntry = {
  id: string
  entryDate: string
  category: CashCategory
  amount: number
  description: string
  partnerName: string | null
  createdByName: string
}

export type CashEntryPayload = Omit<CashEntry, 'id' | 'createdByName'>

const range = ({ from, to }: Range) => `?${new URLSearchParams({ from, to })}`

export function getAccountingOverviewApi(unit: AccountingUnit, date: string) {
  return apiFetch<AccountingOverview>(`${BASE}/overview?${new URLSearchParams({ unit, date })}`)
}
export const getAccountingShipmentsApi = (r: Range) => apiFetch<AccountingShipment[]>(`${BASE}/shipments${range(r)}`)
export const getAccountingRepairsApi = (r: Range) => apiFetch<AccountingRepair[]>(`${BASE}/repairs${range(r)}`)
export const getAccountingPurchasesApi = (r: Range) => apiFetch<AccountingPurchase[]>(`${BASE}/purchases${range(r)}`)
export const getAccountingStockApi = (r: Range) => apiFetch<AccountingStockRow[]>(`${BASE}/stock${range(r)}`)
export const getAccountingMovementsApi = (r: Range) => apiFetch<AccountingMovement[]>(`${BASE}/movements${range(r)}`)
export const getAccountingScrapsApi = (r: Range) => apiFetch<AccountingScrap[]>(`${BASE}/scraps${range(r)}`)
export const getCashEntriesApi = (r: Range) => apiFetch<CashEntry[]>(`${BASE}/entries${range(r)}`)

export function createCashEntryApi(payload: CashEntryPayload) {
  return apiFetch<{ id: string }>(`${BASE}/entries`, { method: 'POST', body: JSON.stringify(payload) })
}

export function updateCashEntryApi(id: string, payload: CashEntryPayload & { editReason: string }) {
  return apiFetch<{ id: string }>(`${BASE}/entries/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
}

export function deleteCashEntryApi(id: string) {
  return apiFetch<{ ok: true }>(`${BASE}/entries/${id}`, { method: 'DELETE' })
}
