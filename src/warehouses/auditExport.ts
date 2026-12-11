import type { StockRow } from '../api/inventory'
import { gramToCt, isStoneMaterial, isWeightUnit } from '../api/inventory'
import { FG_FLOW_STATUS, fgFlowStatus, type FinishedGoodsStockRow } from '../api/finishedGoods'
import type { ToolAsset } from '../api/tools'
import type { RepairItem } from '../api/repairs'
import { REPAIR_STAGE_LABEL, REPAIR_STATUS_OPTIONS } from '../api/repairs'
import { columnName, type XlsxCell, type XlsxSheet } from '../dashboard/xlsx'
import { withFgPeriodFigures } from '../finishedGoods/fgPeriod'
import { REQUEST_TYPE_META } from '../orders/catalog'
import {
  REPAIR_WAREHOUSE,
  THANH_PHAM_WAREHOUSE,
  TOOL_WAREHOUSE,
  stockProfile,
  type StockProfile,
  type WarehouseCode,
} from './catalog'
import { vnDayOf, type WarehousePeriod } from './warehousePeriod'
import { repairInPeriod } from './repairs/repairPeriod'

export { repairInPeriod }

/**
 * File Excel kiểm kê: mỗi kho một sheet. Kho có NXT (NVL chính / BTP / tiêu hao / thành phẩm) ghi
 * đầu kỳ – nhập – xuất – cuối kỳ trong khoảng ngày chọn, kèm cột "Thực tế" để thủ kho điền khi
 * đếm / cân và cột "Chênh lệch" tự tính (thực tế − cuối kỳ). Kho dụng cụ là sổ tài sản hiện tại,
 * kho sửa chữa là hàng đang giữ trong kỳ.
 *
 * Mỗi kho có danh mục cột: người xuất tick cột nào thì file có cột đó (thứ tự theo danh mục).
 * Cột có sẵn từ trước tick mặc định; trường thêm (khách, người nhập, chi phí sửa…) tick mới xuất.
 */

export function formatDay(day: string) {
  const [y, m, d] = day.split('-')
  return `${d}/${m}/${y}`
}

export function periodText(period: WarehousePeriod) {
  return `Từ ${formatDay(period.from)} đến ${formatDay(period.to)}`
}

const num = (value: string | number | null | undefined) => {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
const g = (value: string | number | null | undefined): XlsxCell => ({ value: num(value), style: 'gram' })
const bold = (value: string | number | null): XlsxCell => ({ value, style: 'bold' })
const text = (value: string | number | null | undefined): XlsxCell => (value == null ? '' : String(value))
const fillCell: XlsxCell = { value: null, style: 'input' }
const day = (value: string | null | undefined) => (value ? formatDay(value.slice(0, 10)) : '')

/** Chênh lệch = thực tế − cuối kỳ, để trống khi chưa điền thực tế. */
function diffFormula(actual: string, closing: string): XlsxCell {
  return { formula: `IF(${actual}="","",${actual}-${closing})`, style: 'gram' }
}

type CellAt = {
  /** STT của dòng (1, 2…). */
  index: number
  /** Ô cùng dòng của cột `key` (vd "S6") — để viết công thức. */
  ref: (key: string) => string
}

export type AuditColumn<R> = {
  key: string
  /** Tên cột; cột trong nhóm thì là dòng tiêu đề thứ hai (SL / TL / Thành tiền). */
  label: string
  /** Nhóm gộp ô trên dòng tiêu đề đầu, vd "Tồn đầu kỳ". */
  group?: string
  width: number
  /** false = trường thêm, chỉ xuất khi tick. Bỏ trống = có trong file mặc định như trước. */
  defaultOn?: boolean
  /** Cột công thức chỉ xuất được khi các cột này cũng xuất (Chênh lệch cần Thực tế + Tồn cuối kỳ). */
  requires?: string[]
  cell: (row: R, at: CellAt) => XlsxCell
  /** Có thì dòng cuối cộng cột này. */
  total?: (rows: R[]) => number
}

/** Dùng ở hộp thoại chọn cột — chỉ đọc key / nhãn / nhóm. */
export type AnyAuditColumn = AuditColumn<never>

export function defaultAuditKeys(columns: readonly AnyAuditColumn[]) {
  return columns.filter((column) => column.defaultOn !== false).map((column) => column.key)
}

/**
 * Cột thêm vào danh mục sau khi đã có hộp thoại chọn cột (PR FE #162). Lựa chọn lưu từ trước khi
 * nhớ danh sách cột đã thấy (`seen`) coi như chưa thấy các cột này.
 */
export const AUDIT_COLUMNS_ADDED_LATER: readonly string[] = ['productCode']

/**
 * Cột tick lại từ lần xuất trước: giữ cột đã tick còn trong danh mục, thêm cột mới (mặc định bật) chưa có
 * lúc lưu — để cột mới như "Mã sản phẩm" không bị ẩn với người đã lưu lựa chọn. Chưa lưu gì thì mặc định.
 */
export function restorePickedKeys(
  columns: readonly AnyAuditColumn[],
  saved: readonly string[] | undefined,
  seen: readonly string[] | undefined,
) {
  const keys = columns.map((column) => column.key)
  const kept = new Set((saved ?? []).filter((key) => keys.includes(key)))
  if (!kept.size) return defaultAuditKeys(columns)
  const known = new Set(seen ?? keys.filter((key) => !AUDIT_COLUMNS_ADDED_LATER.includes(key)))
  for (const column of columns) {
    if (column.defaultOn !== false && !known.has(column.key)) kept.add(column.key)
  }
  return keys.filter((key) => kept.has(key))
}

/** Cột sẽ xuất: theo danh sách tick (giữ thứ tự danh mục), bỏ cột công thức thiếu cột nó cần. */
export function activeAuditColumns<R>(columns: readonly AuditColumn<R>[], picked?: readonly string[]) {
  const chosen = columns.filter((column) => (picked ? picked.includes(column.key) : column.defaultOn !== false))
  const keys = new Set(chosen.map((column) => column.key))
  return chosen.filter((column) => (column.requires ?? []).every((key) => keys.has(key)))
}

/** Hai dòng tiêu đề: cột lẻ gộp dọc, cột cùng nhóm gộp ngang ô tên nhóm. */
function groupedHeader<R>(columns: AuditColumn<R>[], startRow: number) {
  const top: XlsxCell[] = []
  const sub: XlsxCell[] = []
  const merges: string[] = []
  let i = 0
  while (i < columns.length) {
    const group = columns[i].group
    if (!group) {
      top.push(bold(columns[i].label))
      sub.push(bold(null))
      merges.push(`${columnName(i)}${startRow}:${columnName(i)}${startRow + 1}`)
      i += 1
      continue
    }
    let end = i
    while (end + 1 < columns.length && columns[end + 1].group === group) end += 1
    for (let k = i; k <= end; k++) {
      top.push(bold(k === i ? group : null))
      sub.push(bold(columns[k].label))
    }
    if (end > i) merges.push(`${columnName(i)}${startRow}:${columnName(end)}${startRow}`)
    i = end + 1
  }
  return { rows: [top, sub], merges }
}

function titleRows(title: string, subtitle: string, width: number) {
  return {
    rows: [[{ value: title, style: 'title' as const }], [subtitle], []] as XlsxCell[][],
    merges: [`A1:${columnName(Math.max(width, 1) - 1)}1`, `A2:${columnName(Math.max(width, 1) - 1)}2`],
  }
}

function renderAuditSheet<R>(input: {
  name: string
  title: string
  subtitle: string
  columns: readonly AuditColumn<R>[]
  picked?: readonly string[]
  rows: R[]
  totalLabel?: string
}): XlsxSheet {
  const columns = activeAuditColumns(input.columns, input.picked)
  const title = titleRows(input.title, input.subtitle, columns.length)
  const headerStart = title.rows.length + 1
  const header = columns.some((column) => column.group)
    ? groupedHeader(columns, headerStart)
    : { rows: [columns.map((column) => bold(column.label))], merges: [] as string[] }
  const firstDataRow = headerStart + header.rows.length
  const position = new Map(columns.map((column, i) => [column.key, i]))

  const body = input.rows.map((row, i): XlsxCell[] => {
    const at: CellAt = {
      index: i + 1,
      ref: (key) => `${columnName(position.get(key) ?? 0)}${firstDataRow + i}`,
    }
    return columns.map((column) => column.cell(row, at))
  })

  const totals: XlsxCell[][] = []
  if (input.rows.length && columns.some((column) => column.total)) {
    const row = columns.map((column): XlsxCell =>
      column.total ? { value: column.total(input.rows), style: 'boldGram' } : null,
    )
    if (columns.length && !columns[0].total) row[0] = bold(input.totalLabel ?? 'Tổng')
    totals.push(row)
  }

  return {
    name: input.name,
    rows: [...title.rows, ...header.rows, ...body, ...totals],
    merges: [...title.merges, ...header.merges],
    freezeRows: firstDataRow - 1,
    widths: columns.map((column) => column.width),
  }
}

const sumOf = <R>(rows: R[], pick: (row: R) => string | number | null | undefined) =>
  rows.reduce((sum, row) => sum + (num(pick(row)) ?? 0), 0)

const isZero = (value: string | null | undefined) => !value || Number(value) === 0

/** Mã không có gì trong kỳ (đầu kỳ, nhập, xuất, cuối kỳ đều 0) thì bỏ khỏi file kiểm kê. */
export function hasStockActivity(row: StockRow) {
  return !(
    isZero(row.openingQty) &&
    isZero(row.inQty) &&
    isZero(row.outQty) &&
    isZero(row.qty) &&
    isZero(row.openingGram) &&
    isZero(row.inGram) &&
    isZero(row.outGram) &&
    isZero(row.closingGram) &&
    isZero(row.amount)
  )
}

/** Dòng tồn (đã thay số theo kỳ nếu có). */
export function periodRow(row: StockRow): StockRow {
  const p = row.period
  if (!p) return row
  return { ...row, ...p }
}

type AuditStockProfile = Pick<
  StockProfile,
  'showLocation' | 'showType' | 'showGramQty' | 'weightOnly' | 'skuLabel' | 'nameLabel'
> &
  Partial<Pick<StockProfile, 'showShapeColor' | 'showSize' | 'showBodyMetal' | 'showProductKind'>>

const STOCK_FIGURES = [
  { key: 'opening', label: 'Tồn đầu kỳ', qty: 'openingQty', gram: 'openingGram', amount: 'openingAmount' },
  { key: 'in', label: 'Nhập trong kỳ', qty: 'inQty', gram: 'inGram', amount: 'inAmount' },
  { key: 'out', label: 'Xuất trong kỳ', qty: 'outQty', gram: 'outGram', amount: 'outAmount' },
  { key: 'closing', label: 'Tồn cuối kỳ (sổ)', qty: 'qty', gram: 'closingGram', amount: 'amount' },
] as const

/** Cột kho NVL chính / BTP / tiêu hao — theo cấu hình hiển thị của từng kho. */
export function stockAuditColumns(profile: AuditStockProfile): AuditColumn<StockRow>[] {
  const hasQty = !profile.weightOnly
  const hasGram = Boolean(profile.showGramQty)
  // Đá hiện TL theo ct như trên màn; kim loại theo g. Mã gram / ct không có SL.
  const tl = (row: StockRow, gram: string | null | undefined) => (isStoneMaterial(row) ? g(gramToCt(gram)) : g(gram))
  const qty = (row: StockRow, value: string) => (isWeightUnit(row.unit) ? null : g(value))

  const info: AuditColumn<StockRow>[] = [
    { key: 'stt', label: 'STT', width: 5, cell: (_, at) => at.index },
    ...(profile.showLocation
      ? [{ key: 'location', label: 'Vị trí', width: 9, cell: (row: StockRow) => text(row.locationCode) }]
      : []),
    { key: 'sku', label: profile.skuLabel, width: 12, cell: (row) => text(row.sku) },
    { key: 'name', label: profile.nameLabel, width: 34, cell: (row) => row.name },
    ...(profile.showType
      ? [{ key: 'type', label: 'Chất loại', width: 14, cell: (row: StockRow) => text(row.materialType ?? row.otherClass) }]
      : []),
    { key: 'unit', label: 'Đơn vị', width: 8, cell: (row) => row.unit },
    ...(hasGram
      ? [{ key: 'gramUnit', label: 'ĐV TL', width: 6, cell: (row: StockRow) => (isStoneMaterial(row) ? 'ct' : 'g') }]
      : []),
  ]
  const extras: AuditColumn<StockRow>[] = [
    ...(profile.showShapeColor
      ? [
          { key: 'shape', label: 'Hình dạng', width: 12, defaultOn: false, cell: (row: StockRow) => text(row.shape) },
          { key: 'color', label: 'Màu', width: 10, defaultOn: false, cell: (row: StockRow) => text(row.color) },
        ]
      : []),
    ...(profile.showSize
      ? [{ key: 'size', label: 'Size', width: 8, defaultOn: false, cell: (row: StockRow) => text(row.sizeLabel) }]
      : []),
    ...(profile.showBodyMetal
      ? [{ key: 'bodyMetal', label: 'Kim loại', width: 12, defaultOn: false, cell: (row: StockRow) => text(row.bodyMetal) }]
      : []),
    ...(profile.showProductKind
      ? [{ key: 'productKind', label: 'Phân loại SP', width: 12, defaultOn: false, cell: (row: StockRow) => text(row.productKind) }]
      : []),
    { key: 'classification', label: 'Phân loại', width: 12, defaultOn: false, cell: (row) => text(row.classification) },
    { key: 'stockUnitPrice', label: 'Đơn giá tồn', width: 12, defaultOn: false, cell: (row) => g(row.stockUnitPrice) },
    { key: 'stockedAt', label: 'Ngày bắt đầu tồn', width: 11, defaultOn: false, cell: (row) => day(row.stockedAt) },
    { key: 'availability', label: 'Trạng thái', width: 12, defaultOn: false, cell: (row) => text(row.availabilityLabel) },
    { key: 'materialNote', label: 'Ghi chú mã', width: 20, defaultOn: false, cell: (row) => text(row.note) },
  ]
  const figures = STOCK_FIGURES.flatMap((f): AuditColumn<StockRow>[] => [
    ...(hasQty
      ? [{ key: `${f.key}Qty`, label: 'SL', group: f.label, width: 12, cell: (row: StockRow) => qty(row, row[f.qty]) }]
      : []),
    ...(hasGram
      ? [{ key: `${f.key}Gram`, label: 'TL', group: f.label, width: 12, cell: (row: StockRow) => tl(row, row[f.gram]) }]
      : []),
    {
      key: `${f.key}Amount`,
      label: 'Thành tiền',
      group: f.label,
      width: 12,
      cell: (row) => g(row[f.amount]),
      total: (rows) => sumOf(rows, (row) => row[f.amount]),
    },
  ])
  const audit: AuditColumn<StockRow>[] = [
    ...(hasQty ? [{ key: 'actualQty', label: 'SL', group: 'Thực tế kiểm kê', width: 12, cell: () => fillCell }] : []),
    ...(hasGram ? [{ key: 'actualGram', label: 'TL', group: 'Thực tế kiểm kê', width: 12, cell: () => fillCell }] : []),
    ...(hasQty
      ? [
          {
            key: 'diffQty',
            label: 'SL',
            group: 'Chênh lệch',
            width: 12,
            requires: ['actualQty', 'closingQty'],
            // Mã gram / ct không có SL — chênh lệch SL để trống.
            cell: (row: StockRow, at: CellAt) =>
              isWeightUnit(row.unit) ? null : diffFormula(at.ref('actualQty'), at.ref('closingQty')),
          },
        ]
      : []),
    ...(hasGram
      ? [
          {
            key: 'diffGram',
            label: 'TL',
            group: 'Chênh lệch',
            width: 12,
            requires: ['actualGram', 'closingGram'],
            cell: (_: StockRow, at: CellAt) => diffFormula(at.ref('actualGram'), at.ref('closingGram')),
          },
        ]
      : []),
    { key: 'note', label: 'Ghi chú', width: 24, cell: () => fillCell },
  ]
  return [...info, ...extras, ...figures, ...audit]
}

export function stockAuditSheet(input: {
  name: string
  title: string
  period: WarehousePeriod
  profile: AuditStockProfile
  items: StockRow[]
  picked?: readonly string[]
}): XlsxSheet {
  const rows = input.items.map(periodRow).filter(hasStockActivity)
  return renderAuditSheet({
    name: input.name,
    title: input.title,
    subtitle: `${periodText(input.period)} · ${rows.length} mã có tồn hoặc phát sinh`,
    columns: stockAuditColumns(input.profile),
    picked: input.picked,
    rows,
    totalLabel: 'Tổng thành tiền',
  })
}

function hasFgActivity(row: FinishedGoodsStockRow) {
  return !(isZero(row.openingQty) && isZero(row.inQty) && isZero(row.outQty) && isZero(row.qty))
}

const FG_FIGURES = [
  { key: 'opening', label: 'Tồn đầu kỳ', qty: 'openingQty', amount: 'openingAmount' },
  { key: 'in', label: 'Nhập trong kỳ', qty: 'inQty', amount: 'inAmount' },
  { key: 'out', label: 'Xuất trong kỳ', qty: 'outQty', amount: 'outAmount' },
  { key: 'closing', label: 'Tồn cuối kỳ (sổ)', qty: 'qty', amount: 'amount' },
] as const

export function finishedGoodsAuditColumns(): AuditColumn<FinishedGoodsStockRow>[] {
  type R = FinishedGoodsStockRow
  const info: AuditColumn<R>[] = [
    { key: 'stt', label: 'STT', width: 5, cell: (_, at) => at.index },
    { key: 'sxCode', label: 'Mã SX', width: 11, cell: (row) => text(row.sxCode ?? row.model3dCode) },
    { key: 'productCode', label: 'Mã sản phẩm', width: 14, cell: (row) => text(row.productCode) },
    { key: 'intakeCode', label: 'Mã đơn hàng', width: 11, cell: (row) => text(row.intakeCode) },
    { key: 'orderCode', label: 'Mã lệnh', width: 11, cell: (row) => row.orderCode },
    { key: 'description', label: 'Mô tả', width: 32, cell: (row) => row.description },
    { key: 'sizeLabel', label: 'Size', width: 8, cell: (row) => text(row.sizeLabel) },
    { key: 'mainMaterial', label: 'Chất liệu', width: 10, cell: (row) => text(row.mainMaterial) },
    { key: 'platingColor', label: 'Màu xi', width: 10, cell: (row) => text(row.platingColor) },
    { key: 'weight', label: 'TL/chiếc (g)', width: 11, cell: (row) => g(row.weight ?? row.netWeightPerUnit) },
    { key: 'unitCost', label: 'Giá vốn/chiếc', width: 13, cell: (row) => g(row.unitCost) },
  ]
  const extras: AuditColumn<R>[] = [
    { key: 'customer', label: 'Khách hàng', width: 11, defaultOn: false, cell: (row) => text(row.customerSource) },
    { key: 'customerCode', label: 'Mã của khách', width: 12, defaultOn: false, cell: (row) => text(row.customerCode) },
    { key: 'placedBy', label: 'Người đặt đơn', width: 16, defaultOn: false, cell: (row) => text(row.placedBy) },
    {
      key: 'requestType',
      label: 'Loại đơn',
      width: 13,
      defaultOn: false,
      cell: (row) => REQUEST_TYPE_META[row.requestType]?.label ?? text(row.requestType),
    },
    { key: 'qtyUnit', label: 'ĐVT', width: 7, defaultOn: false, cell: (row) => text(row.qtyUnit) },
    {
      key: 'netWeight',
      label: 'TL tính tiền/chiếc (g)',
      width: 12,
      defaultOn: false,
      cell: (row) => g(row.netWeightPerUnit),
    },
    { key: 'receivedAt', label: 'Ngày nhập kho', width: 11, defaultOn: false, cell: (row) => day(vnDayOf(row.receivedAt)) },
    { key: 'receivedByName', label: 'Người nhập kho', width: 16, defaultOn: false, cell: (row) => text(row.receivedByName) },
    {
      key: 'flowStatus',
      label: 'Trạng thái kho',
      width: 11,
      defaultOn: false,
      cell: (row) => FG_FLOW_STATUS[fgFlowStatus(row)].label,
    },
    {
      key: 'availability',
      label: 'Trạng thái thành phẩm',
      width: 13,
      defaultOn: false,
      cell: (row) => text(row.availabilityLabel),
    },
  ]
  const figures = FG_FIGURES.flatMap((f): AuditColumn<R>[] => [
    {
      key: `${f.key}Qty`,
      label: 'SL',
      group: f.label,
      width: 9,
      cell: (row) => g(row[f.qty]),
      total: (rows) => sumOf(rows, (row) => row[f.qty]),
    },
    {
      key: `${f.key}Amount`,
      label: 'Thành tiền',
      group: f.label,
      width: 13,
      cell: (row) => g(row[f.amount]),
      total: (rows) => sumOf(rows, (row) => row[f.amount]),
    },
  ])
  const audit: AuditColumn<R>[] = [
    { key: 'actualQty', label: 'SL', group: 'Thực tế', width: 10, cell: () => fillCell },
    {
      key: 'diffQty',
      label: 'SL',
      group: 'Chênh lệch',
      width: 10,
      requires: ['actualQty', 'closingQty'],
      cell: (_, at) => diffFormula(at.ref('actualQty'), at.ref('closingQty')),
    },
    { key: 'note', label: 'Ghi chú', width: 24, cell: () => fillCell },
  ]
  return [...info, ...extras, ...figures, ...audit]
}

/**
 * Thành phẩm đưa vào file: số theo kỳ thay số tích luỹ (trạng thái kho chốt theo số hiện tại trước
 * khi thay), bỏ đơn không có tồn / phát sinh trong kỳ. Sheet kiểm kê và sheet chi phí dùng chung.
 */
export function fgAuditRows(items: FinishedGoodsStockRow[]) {
  return items.map(withFgPeriodFigures).filter(hasFgActivity)
}

export function finishedGoodsAuditSheet(input: {
  name: string
  title: string
  period: WarehousePeriod
  items: FinishedGoodsStockRow[]
  picked?: readonly string[]
}): XlsxSheet {
  const rows = fgAuditRows(input.items)
  return renderAuditSheet({
    name: input.name,
    title: input.title,
    subtitle: `${periodText(input.period)} · ${rows.length} thành phẩm có tồn hoặc phát sinh`,
    columns: finishedGoodsAuditColumns(),
    picked: input.picked,
    rows,
  })
}

export function toolAuditColumns(): AuditColumn<ToolAsset>[] {
  const inStock = (asset: ToolAsset) => num(asset.inStock) ?? 0
  const held = (asset: ToolAsset) => num(asset.held) ?? 0
  const damaged = (asset: ToolAsset) => num(asset.damaged) ?? 0
  return [
    { key: 'stt', label: 'STT', width: 5, cell: (_, at) => at.index },
    { key: 'code', label: 'Mã TS', width: 14, cell: (asset) => text(asset.code) },
    { key: 'name', label: 'Tên tài sản', width: 30, cell: (asset) => asset.name },
    { key: 'group', label: 'Nhóm', width: 14, cell: (asset) => text(asset.group?.name) },
    { key: 'unit', label: 'Đơn vị', width: 8, cell: (asset) => asset.unit.name },
    { key: 'purchasedAt', label: 'Ngày mua', width: 11, cell: (asset) => day(asset.purchasedAt) },
    { key: 'unitPrice', label: 'Đơn giá', width: 12, cell: (asset) => g(asset.unitPrice) },
    { key: 'purchasedQty', label: 'SL mua', width: 9, defaultOn: false, cell: (asset) => g(asset.purchasedQty) },
    { key: 'purchaseAmount', label: 'Thành tiền mua', width: 13, defaultOn: false, cell: (asset) => g(asset.purchaseAmount) },
    { key: 'inStock', label: 'Trong kho', width: 10, cell: (asset) => g(inStock(asset)) },
    {
      key: 'holders',
      label: 'Người giữ',
      width: 28,
      cell: (asset) => asset.holders.map((h) => `${h.name} (${Number(h.qty)})`).join(', '),
    },
    { key: 'held', label: 'Đang giữ', width: 10, cell: (asset) => g(held(asset)) },
    { key: 'damaged', label: 'Hỏng', width: 8, cell: (asset) => g(damaged(asset)) },
    { key: 'total', label: 'Tổng (sổ)', width: 10, cell: (asset) => g(inStock(asset) + held(asset) + damaged(asset)) },
    { key: 'status', label: 'Trạng thái', width: 14, cell: (asset) => asset.statusLabel },
    { key: 'department', label: 'Bộ phận', width: 12, cell: (asset) => text(asset.departmentLabel) },
    { key: 'labelStuck', label: 'Đã dán nhãn', width: 10, cell: (asset) => (asset.labelStuck ? 'Có' : '') },
    {
      key: 'auditChecked',
      label: 'Kiểm kê lần cuối',
      width: 22,
      cell: (asset) =>
        asset.auditCheckedAt
          ? `${day(asset.auditCheckedAt)}${asset.auditCheckedByName ? ` · ${asset.auditCheckedByName}` : ''}`
          : '',
    },
    {
      key: 'accountingChecked',
      label: 'Kế toán kiểm lần cuối',
      width: 22,
      defaultOn: false,
      cell: (asset) =>
        asset.accountingCheckedAt
          ? `${day(asset.accountingCheckedAt)}${asset.accountingCheckedByName ? ` · ${asset.accountingCheckedByName}` : ''}`
          : '',
    },
    {
      key: 'companyAllocation',
      label: 'Phân bổ',
      width: 14,
      defaultOn: false,
      cell: (asset) => text(asset.companyAllocation),
    },
    { key: 'assetNote', label: 'Ghi chú tài sản', width: 20, defaultOn: false, cell: (asset) => text(asset.note) },
    { key: 'actual', label: 'Thực tế', width: 10, cell: () => fillCell },
    {
      key: 'diff',
      label: 'Chênh lệch',
      width: 10,
      requires: ['actual', 'total'],
      cell: (_, at) => diffFormula(at.ref('actual'), at.ref('total')),
    },
    { key: 'note', label: 'Ghi chú', width: 24, cell: () => fillCell },
  ]
}

export function toolAuditSheet(input: {
  name: string
  title: string
  today: string
  items: ToolAsset[]
  picked?: readonly string[]
}): XlsxSheet {
  return renderAuditSheet({
    name: input.name,
    title: input.title,
    subtitle: `Số liệu hiện tại ngày ${formatDay(input.today)} (sổ tài sản không theo kỳ) · ${input.items.length} tài sản`,
    columns: toolAuditColumns(),
    picked: input.picked,
    rows: input.items,
  })
}

/** Phần đã trả tính tới cuối kỳ (trả sau kỳ thì coi như vẫn giữ). */
function returnedBy(item: RepairItem, to: string) {
  if (item.returnedQty == null || !item.returnedAt) return 0
  return item.returnedAt.slice(0, 10) <= to ? item.returnedQty : 0
}

const REPAIR_STATUS_LABEL = Object.fromEntries(REPAIR_STATUS_OPTIONS.map((o) => [o.value, o.label]))

export function repairAuditColumns(period: WarehousePeriod): AuditColumn<RepairItem>[] {
  const returned = (item: RepairItem) => returnedBy(item, period.to)
  return [
    { key: 'stt', label: 'STT', width: 5, cell: (_, at) => at.index },
    { key: 'ticketCode', label: 'Số phiếu', width: 12, cell: (item) => text(item.ticketCode) },
    { key: 'receivedAt', label: 'Ngày nhận', width: 11, cell: (item) => day(item.receivedAt) },
    { key: 'source', label: 'Hàng', width: 7, cell: (item) => item.source },
    { key: 'stage', label: 'Giai đoạn', width: 16, cell: (item) => REPAIR_STAGE_LABEL[item.stage] },
    { key: 'senderName', label: 'Người gửi', width: 16, defaultOn: false, cell: (item) => text(item.senderName) },
    { key: 'productCode', label: 'Mã SP', width: 12, cell: (item) => text(item.productCode) },
    { key: 'productName', label: 'Tên SP', width: 26, cell: (item) => text(item.productName) },
    { key: 'content', label: 'Nội dung sửa', width: 30, cell: (item) => item.content },
    { key: 'qty', label: 'SL gửi', width: 8, cell: (item) => g(item.qty) },
    { key: 'returned', label: 'Đã trả tới cuối kỳ', width: 10, cell: (item) => g(returned(item)) },
    {
      key: 'holding',
      label: 'Còn giữ cuối kỳ (sổ)',
      width: 12,
      cell: (item) => g(Math.max(0, item.qty - returned(item))),
    },
    { key: 'returnedAt', label: 'Ngày trả', width: 11, cell: (item) => day(item.returnedAt) },
    { key: 'status', label: 'Trạng thái hiện tại', width: 16, cell: (item) => REPAIR_STATUS_LABEL[item.status] ?? item.status },
    { key: 'repairedBy', label: 'Người sửa', width: 16, defaultOn: false, cell: (item) => text(item.repairedBy) },
    { key: 'receiverName', label: 'Người nhận hàng trả', width: 16, defaultOn: false, cell: (item) => text(item.receiverName) },
    { key: 'stoneName', label: 'Loại đá', width: 14, defaultOn: false, cell: (item) => text(item.stoneName) },
    { key: 'stoneAmount', label: 'Tiền đá / sp', width: 12, defaultOn: false, cell: (item) => g(item.stoneAmount) },
    { key: 'silverWeight', label: 'TL bạc / sp (g)', width: 11, defaultOn: false, cell: (item) => g(item.silverWeight) },
    { key: 'silverAmount', label: 'Tiền bạc / sp', width: 12, defaultOn: false, cell: (item) => g(item.silverAmount) },
    { key: 'laborAmount', label: 'Tiền công / sp', width: 12, defaultOn: false, cell: (item) => g(item.laborAmount) },
    { key: 'totalAmount', label: 'Tổng chi phí sửa', width: 13, defaultOn: false, cell: (item) => g(item.totalAmount) },
    { key: 'itemNote', label: 'Ghi chú thủ kho', width: 20, defaultOn: false, cell: (item) => text(item.note) },
    { key: 'actual', label: 'Thực tế', width: 10, cell: () => fillCell },
    {
      key: 'diff',
      label: 'Chênh lệch',
      width: 10,
      requires: ['actual', 'holding'],
      cell: (_, at) => diffFormula(at.ref('actual'), at.ref('holding')),
    },
    { key: 'note', label: 'Ghi chú', width: 24, cell: () => fillCell },
  ]
}

export function repairAuditSheet(input: {
  name: string
  title: string
  period: WarehousePeriod
  items: RepairItem[]
  picked?: readonly string[]
}): XlsxSheet {
  const rows = input.items
    .filter((item) => repairInPeriod(item, input.period))
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
  return renderAuditSheet({
    name: input.name,
    title: input.title,
    subtitle: `${periodText(input.period)} · ${rows.length} dòng hàng có trong kho trong kỳ`,
    columns: repairAuditColumns(input.period),
    picked: input.picked,
    rows,
  })
}

/** Danh mục cột của sheet kiểm kê một kho — hộp thoại xuất dùng để hiện ô tick. */
export function auditColumnsFor(code: WarehouseCode, period: WarehousePeriod): AnyAuditColumn[] {
  if (code === THANH_PHAM_WAREHOUSE) return finishedGoodsAuditColumns()
  if (code === TOOL_WAREHOUSE) return toolAuditColumns()
  if (code === REPAIR_WAREHOUSE) return repairAuditColumns(period)
  return stockAuditColumns(stockProfile(code))
}
