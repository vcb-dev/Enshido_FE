import {
  FG_FLOW_STATUS,
  fgFlowStatus,
  type FgCostReportItem,
  type FgCostReportLine,
  type FgCostReportOrder,
  type FinishedGoodsStockRow,
} from '../api/finishedGoods'
import { gramToCt } from '../api/inventory'
import type { OrderCosting } from '../api/productionOrders'
import type { XlsxCell, XlsxSheet } from '../dashboard/xlsx'
import { REQUEST_TYPE_META } from '../orders/catalog'
import { vnDayOf } from '../warehouses/warehousePeriod'
import { fgWeightOf } from './fgWeight'

/**
 * Sheet "Chi phí thành phẩm" trong hộp thoại Xuất Excel kiểm kê — để đưa lên phần mềm kế toán.
 * Người xuất tự tick cột: có cột nào ở nhóm Chi phí thì mỗi khoản chi phí một dòng (thông tin thành
 * phẩm lặp lại từng dòng); không tick cột chi phí nào thì mỗi thành phẩm một dòng.
 * Cấu thành chi phí (2026-12-11, kế toán): mỗi vật tư một dòng — SL dùng = SL xuất + SL xuất bổ sung,
 * kèm TL nguyên liệu thu hồi; tiền công gộp theo khâu. Tổng giá trị các dòng = giá vốn của đơn.
 */

export type FgCostKind = 'MATERIAL' | 'RECOVERED' | 'LABOR' | 'OTHER'

export const FG_COST_KINDS: Array<{ value: FgCostKind; label: string; hint: string }> = [
  { value: 'MATERIAL', label: 'NVL', hint: 'Mỗi mã NVL xuất cho đơn một dòng (bạc, đá, BTP…)' },
  {
    value: 'RECOVERED',
    label: 'Thu hồi',
    hint: 'Nguyên liệu thu hồi nhập lại kho (mã chưa xuất cho đơn) — giá trị ghi số âm',
  },
  { value: 'LABOR', label: 'Tiền công', hint: 'Tiền công gộp theo khâu' },
  { value: 'OTHER', label: 'Chi phí khác', hint: 'Chi phí ghi tay trên đơn, giá vốn đầu kỳ' },
]

const KIND_LABEL: Record<FgCostKind, string> = {
  MATERIAL: 'NVL',
  RECOVERED: 'Thu hồi',
  LABOR: 'Tiền công',
  OTHER: 'Chi phí khác',
}

/** Một khoản chi phí của thành phẩm (mỗi vật tư một dòng) — một dòng khi xuất theo khoản chi phí. */
export type FgCostLine = {
  kind: FgCostKind
  sku: string | null
  name: string
  /** SL xuất cho đơn theo ĐVT của mã (mã gram / ct là TL), đã trừ BTP hàng đạt nhập lại rồi xuất lại. */
  issuedQty: number | null
  /** SL xuất bổ sung — thợ xin thêm. */
  extraQty: number | null
  /** BTP hàng đạt nhập lại kho rồi khâu sau xuất lại — đã trừ khỏi SL xuất. */
  restockQty: number | null
  /** SL dùng = SL xuất + SL xuất bổ sung. */
  qty: number | null
  /** Số viên / chiếc — chỉ mã đếm được. */
  count: number | null
  gram: number | null
  /** TL nguyên liệu thu hồi nhập lại kho (g). */
  recoveredGram: number | null
  unit: string | null
  unitPrice: number | null
  issuedAmount: number | null
  /** Giá trị thu hồi (số dương — đã trừ trong Giá trị). */
  recoveredAmount: number | null
  /** Giá trị vào giá vốn = xuất − thu hồi. */
  amount: number
  /** YYYY-MM-DD */
  date: string | null
  /** Kho của mã, hoặc thợ làm khâu, hoặc người ghi chi phí khác. */
  source: string | null
  note: string | null
}

const num = (value: string | number | null | undefined) => {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}
const blank = {
  issuedQty: null,
  extraQty: null,
  restockQty: null,
  qty: null,
  count: null,
  gram: null,
  recoveredGram: null,
  unit: null,
  unitPrice: null,
  issuedAmount: null,
  recoveredAmount: null,
} satisfies Partial<FgCostLine>

/** Dòng gộp từ server → số cho Excel. */
function fromReportLine(line: FgCostReportLine): FgCostLine {
  return {
    kind: line.kind,
    sku: line.sku,
    name: line.name,
    issuedQty: num(line.issuedQty),
    extraQty: num(line.extraQty),
    restockQty: num(line.restockQty),
    qty: num(line.qty),
    count: num(line.count),
    gram: num(line.gram),
    recoveredGram: num(line.recoveredGram),
    unit: line.unit,
    unitPrice: num(line.unitPrice),
    issuedAmount: num(line.issuedAmount),
    recoveredAmount: num(line.recoveredAmount),
    amount: num(line.amount) ?? 0,
    date: line.date,
    source: line.source,
    note: line.note,
  }
}

/**
 * Cấu thành chi phí của một thành phẩm: lấy dòng server đã gộp (mỗi vật tư một dòng). Server cũ chưa
 * trả `lines` thì gộp tạm từ bảng giá vốn theo mã NVL (không trừ được BTP nhập lại).
 */
export function fgCostLines(item: Pick<FgCostReportItem, 'costing' | 'lines'>): FgCostLine[] {
  if (item.lines) return item.lines.map(fromReportLine)
  return fallbackLines(item.costing)
}

function fallbackLines(costing: OrderCosting): FgCostLine[] {
  const materials = new Map<string, FgCostLine>()
  for (const item of costing.materials) {
    const key = `${item.sku ?? ''}|${item.name}|${item.unit}`
    const qty = num(item.stockQty) ?? 0
    const line = materials.get(key)
    if (!line) {
      materials.set(key, {
        ...blank,
        kind: 'MATERIAL',
        sku: item.sku,
        name: item.name,
        issuedQty: qty,
        extraQty: 0,
        qty,
        count: num(item.qty),
        gram: num(item.gramQty),
        unit: item.unit,
        issuedAmount: num(item.amount) ?? 0,
        amount: num(item.amount) ?? 0,
        date: item.issuedAt,
        source: item.warehouseName,
        note: null,
      })
      continue
    }
    const add = (a: number | null, b: number | null) => (b == null ? a : (a ?? 0) + b)
    line.issuedQty = (line.issuedQty ?? 0) + qty
    line.qty = (line.qty ?? 0) + qty
    line.count = add(line.count, num(item.qty))
    line.gram = add(line.gram, num(item.gramQty))
    line.issuedAmount = (line.issuedAmount ?? 0) + (num(item.amount) ?? 0)
    line.amount += num(item.amount) ?? 0
    line.date = item.issuedAt
  }
  const lines = Array.from(materials.values()).map((line) => ({
    ...line,
    unitPrice: line.qty ? Math.round(((line.issuedAmount ?? 0) / line.qty) * 100) / 100 : null,
  }))
  const recoveredGram = num(costing.recovered.grams) ?? 0
  if (recoveredGram > 0) {
    const recoveredAmount = num(costing.recovered.amount) ?? 0
    lines.push({
      ...blank,
      kind: 'RECOVERED',
      sku: null,
      name: 'Bạc / BTP thu hồi',
      recoveredGram,
      unit: 'g',
      unitPrice: num(costing.silver.unitPrice),
      recoveredAmount,
      amount: recoveredAmount ? -recoveredAmount : 0,
      date: null,
      source: null,
      note: costing.silver.unitPrice ? 'Tính theo giá bạc xuất của đơn' : 'Chưa có giá bạc xuất gắn đơn — chưa trừ tiền',
    })
  }
  const labor = new Map<string, FgCostLine>()
  for (const item of costing.labor) {
    const line = labor.get(item.stageLabel)
    const amount = num(item.amount) ?? 0
    if (line) {
      line.amount += amount
      if (item.craftsmanName && !line.source?.split(', ').includes(item.craftsmanName)) {
        line.source = line.source ? `${line.source}, ${item.craftsmanName}` : item.craftsmanName
      }
      continue
    }
    labor.set(item.stageLabel, {
      ...blank,
      kind: 'LABOR',
      sku: null,
      name: `Tiền công ${item.stageLabel}`,
      amount,
      date: null,
      source: item.craftsmanName || null,
      note: null,
    })
  }
  lines.push(...labor.values())
  for (const item of costing.others) {
    lines.push({
      ...blank,
      kind: 'OTHER',
      sku: null,
      name: item.name,
      amount: num(item.amount) ?? 0,
      date: vnDayOf(item.createdAt) || null,
      source: item.createdByName,
      note: item.note,
    })
  }
  return lines
}

export type FgCostColumnGroup = 'product' | 'cost' | 'order' | 'stock'

export const FG_COST_COLUMN_GROUPS: Array<{ key: FgCostColumnGroup; label: string }> = [
  { key: 'product', label: 'Thành phẩm' },
  { key: 'cost', label: 'Chi phí / NVL' },
  { key: 'order', label: 'Đơn hàng' },
  { key: 'stock', label: 'Kho & giá vốn' },
]

type Ctx = {
  row: FinishedGoodsStockRow
  order: FgCostReportOrder | null
  costing: OrderCosting | null
  line: FgCostLine | null
}

export type FgCostColumn = {
  key: string
  label: string
  group: FgCostColumnGroup
  width: number
  /** Tick sẵn lần đầu — đúng các cột kế toán yêu cầu. */
  defaultOn?: boolean
  value: (ctx: Ctx) => XlsxCell
}

const n = (value: string | number | null | undefined): XlsxCell => ({ value: num(value), style: 'gram' })
const text = (value: string | number | null | undefined): XlsxCell =>
  value == null || value === '' ? null : String(value)
/** YYYY-MM-DD / ISO → dd/mm/yyyy theo ngày Việt Nam. */
export function excelDay(value: string | null | undefined): string | null {
  const day = vnDayOf(value)
  if (!day) return null
  const [y, m, d] = day.split('-')
  return `${d}/${m}/${y}`
}

/** Mã thành phẩm như cột Mã sản xuất trên bảng Tồn; thiếu thì lấy mã lệnh. */
export function fgCodeOf(row: Pick<FinishedGoodsStockRow, 'sxCode' | 'model3dCode' | 'orderCode'>) {
  return row.sxCode ?? (row.model3dCode?.trim() || row.orderCode)
}

export const FG_COST_COLUMNS: FgCostColumn[] = [
  // Thành phẩm
  { key: 'fgCode', label: 'Mã thành phẩm', group: 'product', width: 14, defaultOn: true, value: ({ row }) => fgCodeOf(row) },
  {
    key: 'productCode',
    label: 'Mã sản phẩm',
    group: 'product',
    width: 14,
    defaultOn: true,
    value: ({ row, order }) => text(order?.productCode ?? row.productCode),
  },
  { key: 'fgName', label: 'Tên thành phẩm', group: 'product', width: 32, defaultOn: true, value: ({ row }) => row.description },
  { key: 'orderCode', label: 'Mã lệnh SX', group: 'product', width: 10, value: ({ row }) => row.orderCode },
  { key: 'intakeCode', label: 'Mã đơn hàng', group: 'product', width: 11, value: ({ row }) => text(row.intakeCode) },
  { key: 'model3dCode', label: 'Mã 3D', group: 'product', width: 12, value: ({ order }) => text(order?.model3dCode) },
  { key: 'fgUnit', label: 'ĐVT thành phẩm', group: 'product', width: 9, value: ({ row }) => text(row.qtyUnit) },

  // Chi phí / NVL — mỗi khoản một dòng
  { key: 'costKind', label: 'Loại chi phí', group: 'cost', width: 12, defaultOn: true, value: ({ line }) => (line ? KIND_LABEL[line.kind] : null) },
  { key: 'nvlSku', label: 'Mã NVL', group: 'cost', width: 12, defaultOn: true, value: ({ line }) => text(line?.sku) },
  { key: 'nvlName', label: 'Tên nguyên vật liệu / khoản chi phí', group: 'cost', width: 30, defaultOn: true, value: ({ line }) => text(line?.name) },
  { key: 'nvlUnit', label: 'ĐVT', group: 'cost', width: 7, defaultOn: true, value: ({ line }) => text(line?.unit) },
  { key: 'nvlIssued', label: 'SL xuất', group: 'cost', width: 11, defaultOn: true, value: ({ line }) => n(line?.issuedQty) },
  {
    key: 'nvlExtra',
    label: 'SL xuất bổ sung',
    group: 'cost',
    width: 11,
    defaultOn: true,
    value: ({ line }) => n(line?.extraQty),
  },
  {
    key: 'nvlQty',
    label: 'Số lượng dùng',
    group: 'cost',
    width: 11,
    defaultOn: true,
    value: ({ line }) => n(line?.qty),
  },
  {
    key: 'nvlRecovered',
    label: 'TL thu hồi (g)',
    group: 'cost',
    width: 11,
    defaultOn: true,
    value: ({ line }) => n(line?.recoveredGram),
  },
  {
    key: 'nvlRestock',
    label: 'BTP nhập lại rồi xuất lại (đã trừ)',
    group: 'cost',
    width: 14,
    value: ({ line }) => n(line?.restockQty),
  },
  { key: 'nvlCount', label: 'Số viên / chiếc dùng', group: 'cost', width: 10, value: ({ line }) => n(line?.count) },
  { key: 'nvlGram', label: 'TL dùng (g)', group: 'cost', width: 10, value: ({ line }) => n(line?.gram) },
  { key: 'nvlUnitPrice', label: 'Đơn giá', group: 'cost', width: 12, value: ({ line }) => n(line?.unitPrice) },
  {
    key: 'nvlIssuedAmount',
    label: 'Giá trị xuất',
    group: 'cost',
    width: 14,
    value: ({ line }) => n(line?.issuedAmount),
  },
  {
    key: 'nvlRecoveredAmount',
    label: 'Giá trị thu hồi',
    group: 'cost',
    width: 14,
    value: ({ line }) => n(line?.recoveredAmount),
  },
  {
    key: 'nvlAmount',
    label: 'Giá trị (xuất − thu hồi)',
    group: 'cost',
    width: 14,
    defaultOn: true,
    value: ({ line }) => (line ? n(line.amount) : null),
  },
  { key: 'lineDate', label: 'Ngày xuất gần nhất', group: 'cost', width: 11, value: ({ line }) => excelDay(line?.date) },
  { key: 'lineSource', label: 'Kho / thợ', group: 'cost', width: 20, value: ({ line }) => text(line?.source) },
  { key: 'lineNote', label: 'Diễn giải', group: 'cost', width: 24, value: ({ line }) => text(line?.note) },

  // Đơn hàng
  { key: 'sxCode', label: 'Mã SX', group: 'order', width: 10, value: ({ row }) => text(row.sxCode) },
  { key: 'customer', label: 'Khách hàng', group: 'order', width: 14, value: ({ row, order }) => text(row.customerSource ?? order?.customerName) },
  { key: 'customerName', label: 'Tên khách trên đơn', group: 'order', width: 18, value: ({ order }) => text(order?.customerName) },
  { key: 'customerCode', label: 'Mã của khách', group: 'order', width: 12, value: ({ row }) => text(row.customerCode) },
  { key: 'placedBy', label: 'Người đặt đơn', group: 'order', width: 16, value: ({ row }) => text(row.placedBy) },
  { key: 'requestType', label: 'Loại đơn', group: 'order', width: 13, value: ({ row }) => REQUEST_TYPE_META[row.requestType]?.label ?? row.requestType },
  { key: 'metalType', label: 'Loại vàng / bạc', group: 'order', width: 13, value: ({ order }) => text(order?.metalTypeName) },
  { key: 'mainMaterial', label: 'Chất liệu', group: 'order', width: 12, value: ({ row }) => text(row.mainMaterial) },
  { key: 'platingColor', label: 'Màu xi', group: 'order', width: 10, value: ({ row }) => text(row.platingColor) },
  { key: 'stoneColor', label: 'Màu đá', group: 'order', width: 10, value: ({ order }) => text(order?.stoneColor) },
  { key: 'sizeLabel', label: 'Size', group: 'order', width: 8, value: ({ row }) => text(row.sizeLabel) },
  { key: 'size', label: 'Kích thước', group: 'order', width: 12, value: ({ order }) => text(order?.size) },
  { key: 'orderQty', label: 'SL đơn', group: 'order', width: 8, value: ({ order }) => n(order?.qty) },
  { key: 'stoneCount', label: 'Số viên đá', group: 'order', width: 9, value: ({ order }) => n(order?.stoneCount) },
  { key: 'stoneWeight', label: 'TL đá (ct)', group: 'order', width: 9, value: ({ order }) => n(gramToCt(order?.stoneWeight)) },
  { key: 'weight', label: 'TL 1 sp (g)', group: 'order', width: 10, value: ({ row }) => n(fgWeightOf(row)?.gram) },
  { key: 'netWeight', label: 'TL tính tiền 1 sp (g)', group: 'order', width: 12, value: ({ row }) => n(row.netWeightPerUnit) },
  { key: 'laserEngraving', label: 'Khắc laser', group: 'order', width: 14, value: ({ order }) => text(order?.laserEngraving) },
  { key: 'otherRequirements', label: 'Yêu cầu khác', group: 'order', width: 20, value: ({ order }) => text(order?.otherRequirements) },
  { key: 'orderNote', label: 'Ghi chú lệnh', group: 'order', width: 20, value: ({ order }) => text(order?.note) },
  { key: 'receivedDate', label: 'Ngày đặt đơn', group: 'order', width: 11, value: ({ order }) => excelDay(order?.receivedDate) },
  { key: 'dueDate', label: 'Ngày hẹn giao', group: 'order', width: 11, value: ({ order }) => excelDay(order?.dueDate) },
  { key: 'cutAt', label: 'Ngày cắt cây', group: 'order', width: 11, value: ({ order }) => excelDay(order?.cutAt) },

  // Kho & giá vốn — số đầu kỳ / nhập / xuất / cuối kỳ theo kỳ chọn khi xuất
  { key: 'receivedAt', label: 'Ngày nhập kho', group: 'stock', width: 11, value: ({ row }) => excelDay(row.receivedAt) },
  { key: 'receivedByName', label: 'Người nhập kho', group: 'stock', width: 16, value: ({ row }) => text(row.receivedByName) },
  { key: 'openingQty', label: 'SL đầu kỳ', group: 'stock', width: 9, value: ({ row }) => n(row.openingQty) },
  { key: 'openingAmount', label: 'Thành tiền đầu kỳ', group: 'stock', width: 14, value: ({ row }) => n(row.openingAmount) },
  { key: 'inQty', label: 'SL nhập', group: 'stock', width: 9, value: ({ row }) => n(row.inQty) },
  { key: 'inAmount', label: 'Thành tiền nhập', group: 'stock', width: 14, value: ({ row }) => n(row.inAmount) },
  { key: 'outQty', label: 'SL xuất', group: 'stock', width: 9, value: ({ row }) => n(row.outQty) },
  { key: 'outAmount', label: 'Thành tiền xuất', group: 'stock', width: 14, value: ({ row }) => n(row.outAmount) },
  { key: 'qty', label: 'SL tồn cuối kỳ', group: 'stock', width: 10, value: ({ row }) => n(row.qty) },
  { key: 'amount', label: 'Thành tiền tồn cuối kỳ', group: 'stock', width: 14, value: ({ row }) => n(row.amount) },
  { key: 'unitCost', label: 'Giá vốn 1 sp', group: 'stock', width: 13, value: ({ row }) => n(row.unitCost) },
  { key: 'totalCost', label: 'Tổng chi phí đơn', group: 'stock', width: 14, value: ({ costing }) => n(costing?.total) },
  { key: 'flowStatus', label: 'Trạng thái kho', group: 'stock', width: 11, value: ({ row }) => FG_FLOW_STATUS[fgFlowStatus(row)].label },
  { key: 'availability', label: 'Trạng thái thành phẩm', group: 'stock', width: 13, value: ({ row }) => row.availabilityLabel },
]

export const FG_COST_DEFAULT_COLUMNS = FG_COST_COLUMNS.filter((column) => column.defaultOn).map((column) => column.key)
export const FG_COST_ALL_KINDS = FG_COST_KINDS.map((kind) => kind.value)

/** Có cột nhóm Chi phí → mỗi khoản chi phí một dòng. */
export function exportsPerLine(columnKeys: readonly string[]) {
  return FG_COST_COLUMNS.some((column) => column.group === 'cost' && columnKeys.includes(column.key))
}

/**
 * Sheet báo cáo chi phí: dòng 1 là tiêu đề cột (để nhập thẳng vào phần mềm kế toán), cột theo thứ tự
 * danh mục, giữ thứ tự thành phẩm như sheet kiểm kê thành phẩm. Thành phẩm không có khoản chi phí nào (hoặc không có
 * trong báo cáo) vẫn ra một dòng, cột chi phí để trống.
 */
export function buildFgCostSheet(input: {
  rows: FinishedGoodsStockRow[]
  report: FgCostReportItem[]
  columnKeys: readonly string[]
  kinds: readonly FgCostKind[]
}): XlsxSheet {
  const columns = FG_COST_COLUMNS.filter((column) => input.columnKeys.includes(column.key))
  const perLine = exportsPerLine(input.columnKeys)
  const byCode = new Map(input.report.map((item) => [item.orderCode, item]))
  const body: XlsxCell[][] = []
  for (const row of input.rows) {
    const item = byCode.get(row.orderCode)
    const base = { row, order: item?.order ?? null, costing: item?.costing ?? null }
    const lines = perLine && item ? fgCostLines(item).filter((line) => input.kinds.includes(line.kind)) : []
    for (const line of lines.length ? lines : [null]) {
      body.push(columns.map((column) => column.value({ ...base, line })))
    }
  }
  return {
    name: 'Chi phí thành phẩm',
    rows: [columns.map((column) => ({ value: column.label, style: 'bold' as const })), ...body],
    widths: columns.map((column) => column.width),
    freezeRows: 1,
  }
}
