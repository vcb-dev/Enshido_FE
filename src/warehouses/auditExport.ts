import type { StockRow } from '../api/inventory'
import { gramToCt, isStoneMaterial, isWeightUnit } from '../api/inventory'
import type { FinishedGoodsStockRow } from '../api/finishedGoods'
import type { ToolAsset } from '../api/tools'
import type { RepairItem } from '../api/repairs'
import { REPAIR_STAGE_LABEL, REPAIR_STATUS_OPTIONS } from '../api/repairs'
import { columnName, type XlsxCell, type XlsxSheet } from '../dashboard/xlsx'
import type { StockProfile } from './catalog'
import type { WarehousePeriod } from './warehousePeriod'

/**
 * File Excel kiểm kê: mỗi kho một sheet. Kho có NXT (NVL chính / BTP / tiêu hao / thành phẩm) ghi
 * đầu kỳ – nhập – xuất – cuối kỳ trong khoảng ngày chọn, kèm cột "Thực tế" để thủ kho điền khi
 * đếm / cân và cột "Chênh lệch" tự tính (thực tế − cuối kỳ). Kho dụng cụ là sổ tài sản hiện tại,
 * kho sửa chữa là hàng đang giữ trong kỳ.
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
const fillCell: XlsxCell = { value: null, style: 'input' }

/** Chênh lệch = thực tế − cuối kỳ, để trống khi chưa điền thực tế. */
function diffCell(actualCol: number, closingCol: number, row: number): XlsxCell {
  const actual = `${columnName(actualCol)}${row}`
  const closing = `${columnName(closingCol)}${row}`
  return { formula: `IF(${actual}="","",${actual}-${closing})`, style: 'gram' }
}

/** Cột thông tin bên trái + các nhóm số; dựng 2 dòng tiêu đề (nhóm gộp ô + cột). */
type Group = { label: string; columns: string[] }

function headerRows(info: string[], groups: Group[], startRow: number) {
  const top: XlsxCell[] = info.map((label) => bold(label))
  const sub: XlsxCell[] = info.map(() => bold(null))
  const merges: string[] = info.map(
    (_, i) => `${columnName(i)}${startRow}:${columnName(i)}${startRow + 1}`,
  )
  let col = info.length
  for (const group of groups) {
    top.push(bold(group.label))
    for (let i = 1; i < group.columns.length; i++) top.push(bold(null))
    sub.push(...group.columns.map((label) => bold(label)))
    if (group.columns.length > 1) {
      merges.push(`${columnName(col)}${startRow}:${columnName(col + group.columns.length - 1)}${startRow}`)
    }
    col += group.columns.length
  }
  return { rows: [top, sub], merges }
}

function titleRows(title: string, subtitle: string, width: number) {
  return {
    rows: [[{ value: title, style: 'title' as const }], [subtitle], []] as XlsxCell[][],
    merges: [`A1:${columnName(Math.max(width, 1) - 1)}1`, `A2:${columnName(Math.max(width, 1) - 1)}2`],
  }
}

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

export function stockAuditSheet(input: {
  name: string
  title: string
  period: WarehousePeriod
  profile: Pick<StockProfile, 'showLocation' | 'showType' | 'showGramQty' | 'weightOnly' | 'skuLabel' | 'nameLabel'>
  items: StockRow[]
}): XlsxSheet {
  const { profile } = input
  const hasQty = !profile.weightOnly
  const hasGram = Boolean(profile.showGramQty)
  const rows = input.items.map(periodRow).filter(hasStockActivity)

  const info = [
    'STT',
    ...(profile.showLocation ? ['Vị trí'] : []),
    profile.skuLabel,
    profile.nameLabel,
    ...(profile.showType ? ['Chất loại'] : []),
    'Đơn vị',
    ...(hasGram ? ['ĐV TL'] : []),
  ]
  const figure = [...(hasQty ? ['SL'] : []), ...(hasGram ? ['TL'] : []), 'Thành tiền']
  const measure = [...(hasQty ? ['SL'] : []), ...(hasGram ? ['TL'] : [])]
  const groups: Group[] = [
    { label: 'Tồn đầu kỳ', columns: figure },
    { label: 'Nhập trong kỳ', columns: figure },
    { label: 'Xuất trong kỳ', columns: figure },
    { label: 'Tồn cuối kỳ (sổ)', columns: figure },
    { label: 'Thực tế kiểm kê', columns: measure },
    { label: 'Chênh lệch', columns: measure },
    { label: 'Ghi chú', columns: [''] },
  ]
  const width = info.length + groups.reduce((sum, group) => sum + group.columns.length, 0)
  const title = titleRows(input.title, `${periodText(input.period)} · ${rows.length} mã có tồn hoặc phát sinh`, width)
  const header = headerRows(info, groups, 4)
  const firstDataRow = 6

  const figureCols = figure.length
  const closingStart = info.length + figureCols * 3
  const actualStart = info.length + figureCols * 4

  const body = rows.map((row, i): XlsxCell[] => {
    const excelRow = firstDataRow + i
    const weightUnit = isWeightUnit(row.unit)
    const stone = isStoneMaterial(row)
    // Đá hiện TL theo ct như trên màn; kim loại theo g.
    const tl = (gram: string | null | undefined) => (stone ? g(gramToCt(gram)) : g(gram))
    const values = (qty: string, gram: string | null | undefined, amount: string): XlsxCell[] => [
      ...(hasQty ? [weightUnit ? null : g(qty)] : []),
      ...(hasGram ? [tl(gram)] : []),
      g(amount),
    ]
    const cells: XlsxCell[] = [
      i + 1,
      ...(profile.showLocation ? [row.locationCode ?? ''] : []),
      row.sku ?? '',
      row.name,
      ...(profile.showType ? [row.materialType ?? row.otherClass ?? ''] : []),
      row.unit,
      ...(hasGram ? [stone ? 'ct' : 'g'] : []),
      ...values(row.openingQty, row.openingGram, row.openingAmount),
      ...values(row.inQty, row.inGram, row.inAmount),
      ...values(row.outQty, row.outGram, row.outAmount),
      ...values(row.qty, row.closingGram, row.amount),
    ]
    cells.push(...measure.map(() => fillCell))
    measure.forEach((_, m) => {
      // Mã gram / ct không có SL — chênh lệch SL để trống.
      if (hasQty && m === 0 && weightUnit) cells.push(null)
      else cells.push(diffCell(actualStart + m, closingStart + m, excelRow))
    })
    cells.push(fillCell)
    return cells
  })

  const totalRow: XlsxCell[] = Array.from({ length: width }, () => null)
  totalRow[0] = bold('Tổng thành tiền')
  for (let group = 0; group < 4; group++) {
    const col = info.length + figureCols * group + figureCols - 1
    const amount = rows.reduce((sum, row) => {
      const value = [row.openingAmount, row.inAmount, row.outAmount, row.amount][group]
      return sum + (num(value) ?? 0)
    }, 0)
    totalRow[col] = { value: amount, style: 'boldGram' }
  }

  return {
    name: input.name,
    rows: [...title.rows, ...header.rows, ...body, ...(rows.length ? [totalRow] : [])],
    merges: [...title.merges, ...header.merges],
    freezeRows: 5,
    widths: [
      5,
      ...(profile.showLocation ? [9] : []),
      12,
      34,
      ...(profile.showType ? [14] : []),
      8,
      ...(hasGram ? [6] : []),
      ...Array.from({ length: figureCols * 4 }, () => 12),
      ...Array.from({ length: measure.length * 2 }, () => 12),
      24,
    ],
  }
}

function hasFgActivity(row: FinishedGoodsStockRow) {
  return !(isZero(row.openingQty) && isZero(row.inQty) && isZero(row.outQty) && isZero(row.qty))
}

export function finishedGoodsAuditSheet(input: {
  name: string
  title: string
  period: WarehousePeriod
  items: FinishedGoodsStockRow[]
}): XlsxSheet {
  const rows = input.items
    .map((row) => (row.period ? { ...row, ...row.period } : row))
    .filter(hasFgActivity)
  const info = ['STT', 'Mã SX', 'Mã đơn hàng', 'Mã lệnh', 'Mô tả', 'Size', 'Chất liệu', 'Màu xi', 'TL/chiếc (g)', 'Giá vốn/chiếc']
  const pair = ['SL', 'Thành tiền']
  const groups: Group[] = [
    { label: 'Tồn đầu kỳ', columns: pair },
    { label: 'Nhập trong kỳ', columns: pair },
    { label: 'Xuất trong kỳ', columns: pair },
    { label: 'Tồn cuối kỳ (sổ)', columns: pair },
    { label: 'Thực tế', columns: ['SL'] },
    { label: 'Chênh lệch', columns: ['SL'] },
    { label: 'Ghi chú', columns: [''] },
  ]
  const width = info.length + 11
  const title = titleRows(input.title, `${periodText(input.period)} · ${rows.length} thành phẩm có tồn hoặc phát sinh`, width)
  const header = headerRows(info, groups, 4)
  const closingCol = info.length + 6
  const actualCol = info.length + 8
  const body = rows.map((row, i): XlsxCell[] => [
    i + 1,
    row.sxCode ?? row.model3dCode ?? '',
    row.intakeCode ?? '',
    row.orderCode,
    row.description,
    row.sizeLabel ?? '',
    row.mainMaterial ?? '',
    row.platingColor ?? '',
    g(row.weight ?? row.netWeightPerUnit),
    g(row.unitCost),
    g(row.openingQty),
    g(row.openingAmount),
    g(row.inQty),
    g(row.inAmount),
    g(row.outQty),
    g(row.outAmount),
    g(row.qty),
    g(row.amount),
    fillCell,
    diffCell(actualCol, closingCol, 6 + i),
    fillCell,
  ])
  const totals: XlsxCell[] = Array.from({ length: width }, () => null)
  totals[0] = bold('Tổng')
  const sumOf = (pick: (row: FinishedGoodsStockRow) => string) =>
    rows.reduce((sum, row) => sum + (num(pick(row)) ?? 0), 0)
  const pickers: Array<(row: FinishedGoodsStockRow) => string> = [
    (r) => r.openingQty,
    (r) => r.openingAmount,
    (r) => r.inQty,
    (r) => r.inAmount,
    (r) => r.outQty,
    (r) => r.outAmount,
    (r) => r.qty,
    (r) => r.amount,
  ]
  pickers.forEach((pick, k) => {
    totals[info.length + k] = { value: sumOf(pick), style: 'boldGram' }
  })
  return {
    name: input.name,
    rows: [...title.rows, ...header.rows, ...body, ...(rows.length ? [totals] : [])],
    merges: [...title.merges, ...header.merges],
    freezeRows: 5,
    widths: [5, 11, 11, 11, 32, 8, 10, 10, 11, 13, 9, 13, 9, 13, 9, 13, 9, 13, 10, 10, 24],
  }
}

export function toolAuditSheet(input: { name: string; title: string; today: string; items: ToolAsset[] }): XlsxSheet {
  const columns = [
    'STT',
    'Mã TS',
    'Tên tài sản',
    'Nhóm',
    'Đơn vị',
    'Ngày mua',
    'Đơn giá',
    'Trong kho',
    'Người giữ',
    'Đang giữ',
    'Hỏng',
    'Tổng (sổ)',
    'Trạng thái',
    'Bộ phận',
    'Đã dán nhãn',
    'Kiểm kê lần cuối',
    'Thực tế',
    'Chênh lệch',
    'Ghi chú',
  ]
  const title = titleRows(
    input.title,
    `Số liệu hiện tại ngày ${formatDay(input.today)} (sổ tài sản không theo kỳ) · ${input.items.length} tài sản`,
    columns.length,
  )
  const totalCol = 11
  const actualCol = 16
  const body = input.items.map((asset, i): XlsxCell[] => {
    const inStock = num(asset.inStock) ?? 0
    const held = num(asset.held) ?? 0
    const damaged = num(asset.damaged) ?? 0
    return [
      i + 1,
      asset.code ?? '',
      asset.name,
      asset.group?.name ?? '',
      asset.unit.name,
      asset.purchasedAt ? formatDay(asset.purchasedAt.slice(0, 10)) : '',
      g(asset.unitPrice),
      g(inStock),
      asset.holders.map((h) => `${h.name} (${Number(h.qty)})`).join(', '),
      g(held),
      g(damaged),
      g(inStock + held + damaged),
      asset.statusLabel,
      asset.departmentLabel ?? '',
      asset.labelStuck ? 'Có' : '',
      asset.auditCheckedAt
        ? `${formatDay(asset.auditCheckedAt.slice(0, 10))}${asset.auditCheckedByName ? ` · ${asset.auditCheckedByName}` : ''}`
        : '',
      fillCell,
      diffCell(actualCol, totalCol, 5 + i),
      fillCell,
    ]
  })
  return {
    name: input.name,
    rows: [...title.rows, columns.map((label) => bold(label)), ...body],
    merges: title.merges,
    freezeRows: 4,
    widths: [5, 14, 30, 14, 8, 11, 12, 10, 28, 10, 8, 10, 14, 12, 10, 22, 10, 10, 24],
  }
}

/** Phần đã trả tính tới cuối kỳ (trả sau kỳ thì coi như vẫn giữ). */
function returnedBy(item: RepairItem, to: string) {
  if (item.returnedQty == null || !item.returnedAt) return 0
  return item.returnedAt.slice(0, 10) <= to ? item.returnedQty : 0
}

/** Hàng có mặt trong kho sửa chữa lúc nào đó trong kỳ: nhận trước cuối kỳ, chưa trả đủ trước đầu kỳ. */
export function repairInPeriod(item: RepairItem, period: WarehousePeriod) {
  if (item.receivedAt.slice(0, 10) > period.to) return false
  const returnedBefore =
    item.returnedAt && item.returnedQty != null && item.returnedAt.slice(0, 10) < period.from
      ? item.returnedQty
      : 0
  return item.qty - returnedBefore > 0
}

const REPAIR_STATUS_LABEL = Object.fromEntries(REPAIR_STATUS_OPTIONS.map((o) => [o.value, o.label]))

export function repairAuditSheet(input: {
  name: string
  title: string
  period: WarehousePeriod
  items: RepairItem[]
}): XlsxSheet {
  const rows = input.items
    .filter((item) => repairInPeriod(item, input.period))
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
  const columns = [
    'STT',
    'Số phiếu',
    'Ngày nhận',
    'Hàng',
    'Giai đoạn',
    'Mã SP',
    'Tên SP',
    'Nội dung sửa',
    'SL gửi',
    'Đã trả tới cuối kỳ',
    'Còn giữ cuối kỳ (sổ)',
    'Ngày trả',
    'Trạng thái hiện tại',
    'Thực tế',
    'Chênh lệch',
    'Ghi chú',
  ]
  const title = titleRows(
    input.title,
    `${periodText(input.period)} · ${rows.length} dòng hàng có trong kho trong kỳ`,
    columns.length,
  )
  const holdingCol = 10
  const actualCol = 13
  const body = rows.map((item, i): XlsxCell[] => {
    const returned = returnedBy(item, input.period.to)
    return [
      i + 1,
      item.ticketCode ?? '',
      formatDay(item.receivedAt.slice(0, 10)),
      item.source,
      REPAIR_STAGE_LABEL[item.stage],
      item.productCode ?? '',
      item.productName ?? '',
      item.content,
      g(item.qty),
      g(returned),
      g(Math.max(0, item.qty - returned)),
      item.returnedAt ? formatDay(item.returnedAt.slice(0, 10)) : '',
      REPAIR_STATUS_LABEL[item.status] ?? item.status,
      fillCell,
      diffCell(actualCol, holdingCol, 5 + i),
      fillCell,
    ]
  })
  return {
    name: input.name,
    rows: [...title.rows, columns.map((label) => bold(label)), ...body],
    merges: title.merges,
    freezeRows: 4,
    widths: [5, 12, 11, 7, 16, 12, 26, 30, 8, 10, 12, 11, 16, 10, 10, 24],
  }
}
