import { apiFetch } from './auth'
import type { AvailabilityCode, StockTotals } from './inventory'
import type { OrderCosting, ProductionRequestType, StageCode } from './productionOrders'

export type FinishedGoodsReceiptRow = {
  id: string
  orderCode: string
  description: string
  qtyUnit: string | null
  sizeLabel: string | null
  weight?: string | null
  mainMaterial: string | null
  imageUrl: string | null
  qty: string
  stockedQty: number
  pendingQty: number
  status: 'PENDING' | 'RECEIVED'
  unitPrice: string
  amount: string
  shippedQty: number
  remainingQty: number
  receivedAt: string
  receivedByName: string
  note: string | null
}

/** Khách hàng trên phiếu xuất thành phẩm chỉ chọn một trong ba nhóm. */
export const SHIPMENT_CUSTOMERS = ['VCB', 'VPC', 'Khách lẻ'] as const
export type ShipmentCustomer = (typeof SHIPMENT_CUSTOMERS)[number]

export type FinishedGoodsStockRow = {
  id: string
  orderCode: string
  /** Mã sản xuất trên lệnh / tồn đầu kỳ — hiển thị trên Tồn. */
  model3dCode: string | null
  /** Mã đơn hàng DH…; null = đơn tạo tay / tồn đầu kỳ. */
  intakeCode: string | null
  /** Mã SX (vd SZR39) — cột Mã SX bên Lệnh sản xuất; null = đơn tạo tay / tồn đầu kỳ. */
  sxCode: string | null
  /** Mã sản phẩm nhập lúc tạo đơn; null = chưa nhập / thành phẩm nhập tay. Server cũ chưa trả. */
  productCode?: string | null
  /** Mã của khách trên đơn — điền sẵn vào dòng phiếu xuất. */
  customerCode: string | null
  /** Khách gợi ý khi lập phiếu xuất; null = hàng nhập tay, không đoán được. */
  customerSource?: ShipmentCustomer | null
  /** Người đặt đơn — Người nhận hàng trên phiếu xuất; null = hàng nhập tay trên Tồn. */
  placedBy?: string | null
  description: string
  requestType: ProductionRequestType
  qtyUnit: string | null
  sizeLabel: string | null
  /** Trọng lượng một thành phẩm (g) — nhập tay trên Tồn (hàng nhập tay, hoặc thủ kho cân lại). */
  weight?: string | null
  /** TL QC cân gần nhất / 1 sp của đơn sản xuất: Xi, hoặc khâu cân sau cùng nếu bỏ qua Xi. */
  measuredWeight?: string | null
  /** Khâu QC đã cân ra `measuredWeight`. */
  measuredStage?: StageCode | null
  mainMaterial: string | null
  platingColor: string | null
  imageUrl: string | null
  /** Ảnh thành phẩm (ảnh sản phẩm của lệnh) — thành phẩm nhập tay sửa được ở form Tồn. */
  images?: Array<{ url: string; publicId: string; width: number | null; height: number | null }>
  /** NVL cấu thành thành phẩm — nhiều mã xếp chồng trên bảng Tồn. */
  bomLines: FinishedGoodsNvlOption[]
  openingQty: string
  openingAmount: string
  inQty: string
  inAmount: string
  outQty: string
  outAmount: string
  qty: string
  amount: string
  receivedQty: number
  shippedQty: number
  remainingQty: number
  receivedAt: string
  receivedByName: string
  unitCost: string
  /** TL bạc một chiếc sau Xi đã trừ đá (g); null = chưa tính được, phiếu xuất nhập TL tay. */
  netWeightPerUnit?: string | null
  stockValue: string
  costWarnings: number
  availability: AvailabilityCode
  availabilityLabel: string
  /** true = tạo trên Tồn (đầu kỳ). false = phiếu tab Nhập. */
  isOpening?: boolean
  /** Chỉ có khi gọi kèm kỳ: SL / thành tiền đầu kỳ, nhập, xuất, cuối kỳ trong khoảng ngày. */
  period?: FinishedGoodsPeriodFigures | null
  /**
   * Chỉ FE: trạng thái kho chốt từ số hiện tại trước khi bảng Tồn thay SL bằng số cuối kỳ — trạng thái
   * kho luôn là hiện tại, không theo kỳ đang xem.
   */
  flowStatus?: FgFlowStatus
}

export type FinishedGoodsPeriodFigures = {
  openingQty: string
  openingAmount: string
  inQty: string
  inAmount: string
  outQty: string
  outAmount: string
  qty: string
  amount: string
}

/** Trạng thái kho (nhập/xuất) — khác trạng thái thành phẩm (còn / hết hàng). */
export type FgFlowStatus = 'WAITING_IN' | 'RECEIVED' | 'WAITING_OUT' | 'SHIPPED'

export const FG_FLOW_STATUS: Record<FgFlowStatus, { label: string; color: 'warning' | 'success' | 'info' | 'default' }> = {
  WAITING_IN: { label: 'Chờ nhập', color: 'warning' },
  RECEIVED: { label: 'Đã nhập', color: 'success' },
  WAITING_OUT: { label: 'Chờ xuất', color: 'info' },
  SHIPPED: { label: 'Đã xuất', color: 'default' },
}

export function fgFlowStatus(
  row: Pick<FinishedGoodsStockRow, 'qty' | 'shippedQty' | 'flowStatus'>,
): FgFlowStatus {
  if (row.flowStatus) return row.flowStatus
  const remaining = Number(row.qty) || 0
  const shipped = Number(row.shippedQty) || 0
  if (remaining <= 0 && shipped > 0) return 'SHIPPED'
  if (remaining > 0 && shipped === 0) return 'RECEIVED'
  if (remaining > 0 && shipped > 0) return 'WAITING_OUT'
  return 'WAITING_IN'
}

export type ShipmentListLine = {
  id: string
  orderCode: string
  intakeCode: string | null
  description: string
  sizeLabel: string | null
  mainMaterial: string | null
  qty: string
  unitPrice: string
  amount: string
  note: string | null
}

export type ShipmentListRow = {
  code: string
  shippedAt: string
  customerName: string
  /** Người đặt các đơn trên phiếu; null = phiếu tự tạo / hàng nhập tay. */
  receiverName?: string | null
  paymentMethod: string | null
  note: string | null
  orderCodes: string[]
  qty: number
  amount: string
  costAmount: string
  createdByName: string
  createdAt: string
  autoIssued?: boolean
  /** Thủ kho đã lập, chờ kế toán xác nhận — đơn chưa tính Đã giao. */
  pendingApproval: boolean
  approvedAt: string | null
  approvedByName: string | null
  lines: ShipmentListLine[]
}

export type ShipmentLine = {
  id: string
  orderCode: string
  /** Mã đơn hàng DH… lúc tạo đơn; null = đơn tạo tay / tồn đầu kỳ. */
  intakeCode: string | null
  description: string
  sizeLabel: string | null
  size: string | null
  mainMaterial: string | null
  requestType: ProductionRequestType
  /** Mã khách tự đặt cho sản phẩm (cột "Mã của khách" trên lệnh). */
  customerCode: string | null
  orderCustomerName: string | null
  /** Người đặt đơn của dòng này. */
  placedBy?: string | null
  imageUrl: string | null
  qty: number
  netWeightPerUnit: string | null
  /** TL tính tiền (g) = (TL sau Xi − TL đá) + (TL sau Xi − TL đá) × 0,095. */
  weightGram: string | null
  materialUnitPrice: string | null
  laborAmount: string | null
  stoneAmount: string | null
  otherAmount: string | null
  /** Thành tiền ÷ SL — giữ cho sổ xuất. */
  unitPrice: string
  amount: string
  /** Giá vốn chụp lúc lập / sửa phiếu. */
  unitCost: string
  costAmount: string
  note: string | null
}

export type ShipmentDetail = {
  code: string
  shippedAt: string
  /** VCB / VPC / Khách lẻ (phiếu tự tạo khi lên đơn là "—"). */
  customerName: string
  /** Người nhận hàng = người đặt các đơn trên phiếu. */
  receiverName?: string | null
  paymentMethod: string | null
  note: string | null
  autoIssued?: boolean
  /** Thủ kho đã lập, chờ kế toán xác nhận — đơn chưa tính Đã giao. */
  pendingApproval: boolean
  approvedAt: string | null
  approvedByName: string | null
  createdByName: string
  createdAt: string
  updatedAt: string
  lastPrintedAt: string | null
  dataChangedAt: string
  /** Mọi dòng đã đủ TL, đơn giá NL, tiền công, tiền đá (chi phí khác không bắt buộc). */
  printable: boolean
  lines: ShipmentLine[]
  totals: { qty: number; amount: string; costAmount: string }
}

export type ShipmentPayload = {
  shippedAt: string
  customerName: string
  paymentMethod?: string
  note?: string
  lines: Array<{
    orderCode: string
    qty: number
    weightGram?: string
    materialUnitPrice?: string
    laborAmount?: string
    stoneAmount?: string
    otherAmount?: string
    note?: string
    /** Mã của khách in trên phiếu; bỏ trống thì lấy mã trên đơn. */
    customerCode?: string
  }>
  editReason?: string
}

const BASE = '/finished-goods'

function shipmentPath(code: string, suffix = '') {
  return `${BASE}/shipments/${encodeURIComponent(code)}${suffix}`
}

export function getFinishedGoodsStockApi(search = '', period?: { from: string; to: string }) {
  const params = new URLSearchParams()
  if (search) params.set('search', search)
  if (period) {
    params.set('from', period.from)
    params.set('to', period.to)
  }
  const query = params.toString() ? `?${params.toString()}` : ''
  return apiFetch<{ totals: StockTotals; items: FinishedGoodsStockRow[] }>(`${BASE}/stock${query}`)
}

/** Thông tin đơn hàng kèm báo cáo chi phí — các trường bảng Tồn không có sẵn. */
export type FgCostReportOrder = {
  intakeCode: string | null
  sxCode: string | null
  /** Mã sản phẩm lúc tạo đơn (không gồm mã nội bộ KHO-…). */
  productCode?: string | null
  model3dCode: string | null
  description: string
  productName: string | null
  requestType: ProductionRequestType
  customerName: string | null
  customerCode: string | null
  closedBy: string
  metalTypeName: string | null
  mainMaterial: string | null
  platingColor: string | null
  stoneColor: string | null
  size: string | null
  sizeLabel: string | null
  qty: number
  qtyUnit: string | null
  stoneCount: number | null
  /** TL đá cả đơn (g) — hiện / xuất theo ct. */
  stoneWeight: string | null
  laserEngraving: string | null
  otherRequirements: string | null
  note: string | null
  receivedDate: string | null
  dueDate: string | null
  cutAt: string | null
}

/**
 * Cấu thành chi phí gộp sẵn ở server: mỗi vật tư một dòng. Số theo đơn vị tính kho của mã
 * (mã gram / ct là TL); chuỗi số thập phân.
 */
export type FgCostReportLine = {
  kind: 'MATERIAL' | 'RECOVERED' | 'LABOR' | 'OTHER'
  sku: string | null
  name: string
  unit: string | null
  /** SL xuất cho đơn, đã trừ BTP hàng đạt nhập lại rồi xuất lại. */
  issuedQty: string | null
  /** SL xuất bổ sung (thợ xin thêm). */
  extraQty: string | null
  /** BTP hàng đạt nhập lại kho rồi khâu sau xuất lại — đã trừ khỏi SL xuất. */
  restockQty: string | null
  /** SL dùng = SL xuất + SL xuất bổ sung. */
  qty: string | null
  count: string | null
  gram: string | null
  /** TL nguyên liệu thu hồi nhập lại kho (g). */
  recoveredGram: string | null
  unitPrice: string | null
  issuedAmount: string | null
  recoveredAmount: string | null
  /** Giá trị vào giá vốn = xuất − thu hồi; tiền công / chi phí khác là số tiền. */
  amount: string
  /** YYYY-MM-DD */
  date: string | null
  source: string | null
  note: string | null
}

export type FgCostReportItem = {
  orderCode: string
  order: FgCostReportOrder
  /** Cùng bảng giá vốn với màn chi phí của đơn — số dùng tính Giá trị trên Tồn. */
  costing: OrderCosting
  /** Mỗi vật tư một dòng; server cũ chưa có thì FE tự dựng từ `costing`. */
  lines?: FgCostReportLine[]
}

/** Báo cáo chi phí các thành phẩm (thủ kho / kế toán) — gửi mã lệnh các thành phẩm có trong kỳ xuất. */
export function getFinishedGoodsCostReportApi(orderCodes: string[]) {
  return apiFetch<{ items: FgCostReportItem[] }>(`${BASE}/cost-report`, {
    method: 'POST',
    body: JSON.stringify({ orderCodes }),
  })
}

export function listFinishedGoodsReceiptsApi(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return apiFetch<{ items: FinishedGoodsReceiptRow[] }>(`${BASE}/receipts${query}`)
}

export type FinishedGoodsOrderOption = {
  code: string
  description: string
  qty: number
  qtyUnit: string | null
  sizeLabel: string | null
  weight?: string | null
  mainMaterial: string | null
  /** Đã có trên tab Tồn — nhập thêm cộng vào dòng đó. */
  inStock?: boolean
  remainingQty?: number
}

export type FinishedGoodsNvlOption = {
  id: string
  sku: string | null
  name: string
  unit: string
  qty: string
  locationCode: string | null
  shape: string | null
  color: string | null
  materialType: string | null
  bodyMetal: string | null
  metalKind: string | null
  sizeLabel: string | null
  stoneWeight?: string | null
  weight?: string | null
  note: string | null
  imageUrl: string | null
}

export function listFinishedGoodsOrderOptionsApi(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return apiFetch<{ items: FinishedGoodsOrderOption[] }>(`${BASE}/order-options${query}`)
}

export type UpsertReceiptPayload = {
  orderCode?: string
  description?: string
  mainMaterial?: string
  platingColor?: string
  stockUnitPrice?: string
  qty: number
  receivedAt: string
  sizeLabel?: string
  qtyUnit?: string
  model3dCode?: string
  /** Trọng lượng một thành phẩm (g) — chỉ thành phẩm nhập tay trên Tồn. */
  weightGram?: string
  /** Ảnh thành phẩm — chỉ thành phẩm nhập tay trên Tồn; gửi là thay cả bộ. */
  images?: Array<{ url: string; publicId: string; width?: number | null; height?: number | null }>
  editReason?: string
}

export function createFinishedGoodsReceiptApi(payload: UpsertReceiptPayload) {
  return apiFetch<{ success: boolean }>(`${BASE}/receipts`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateFinishedGoodsReceiptApi(id: string, payload: UpsertReceiptPayload) {
  return apiFetch<{ success: boolean }>(`${BASE}/receipts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

/** Kho xác nhận nhận hàng vào tồn. Bỏ trống `qty` là nhận hết phần đang chờ. */
export function receiveFinishedGoodsReceiptApi(id: string, qty?: number) {
  return apiFetch<{ success: boolean }>(`${BASE}/receipts/${encodeURIComponent(id)}/receive`, {
    method: 'POST',
    body: JSON.stringify(qty != null ? { qty } : {}),
  })
}

export function getFinishedGoodsLookupsApi() {
  return apiFetch<{ customers: string[]; paymentMethods: string[] }>(`${BASE}/lookups`)
}

export function listShipmentsApi(params: { search?: string; page: number; pageSize: number }) {
  const query = new URLSearchParams()
  if (params.search) query.set('search', params.search)
  query.set('page', String(params.page))
  query.set('pageSize', String(params.pageSize))
  return apiFetch<{ total: number; items: ShipmentListRow[] }>(`${BASE}/shipments?${query.toString()}`)
}

const SHIPMENT_PAGE_SIZE = 200

export async function listAllShipmentsApi(search = '') {
  const first = await listShipmentsApi({ search, page: 1, pageSize: SHIPMENT_PAGE_SIZE })
  if (first.total <= first.items.length) return first
  const pages = Math.ceil(first.total / SHIPMENT_PAGE_SIZE)
  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, index) =>
      listShipmentsApi({ search, page: index + 2, pageSize: SHIPMENT_PAGE_SIZE }),
    ),
  )
  return {
    total: first.total,
    items: first.items.concat(...rest.map((page) => page.items)),
  }
}

export function getShipmentApi(code: string) {
  return apiFetch<ShipmentDetail>(shipmentPath(code))
}

export function createShipmentApi(payload: ShipmentPayload) {
  return apiFetch<ShipmentDetail>(`${BASE}/shipments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateShipmentApi(code: string, payload: ShipmentPayload) {
  return apiFetch<ShipmentDetail>(shipmentPath(code), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteShipmentApi(code: string) {
  return apiFetch<{ success: boolean }>(shipmentPath(code), { method: 'DELETE' })
}

/** Bước 23: kế toán xác nhận phiếu xuất — đơn mới tính Đã giao. */
export function approveShipmentApi(code: string) {
  return apiFetch<ShipmentDetail>(shipmentPath(code, '/approve'), { method: 'POST', body: '{}' })
}

export function markShipmentPrintedApi(code: string) {
  return apiFetch<{ lastPrintedAt: string | null }>(shipmentPath(code, '/printed'), {
    method: 'POST',
    body: '{}',
  })
}
