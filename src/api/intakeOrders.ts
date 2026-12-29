import type { StoneSpecsPayload } from '../intake/StoneSpecsFields'
import type { Model3dVariant } from '../intake/model3dVariants'
import { apiFetch } from './auth'
import type { OrderImage, ProductionRequestType, ProductionStatus } from './productionOrders'

export type { ProductionRequestType }

export type IntakeOrderStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'READY_FOR_PRODUCTION'
  | 'WAX_PRINTED'
  | 'PENDING_WAREHOUSE_CONFIRMATION'
  | 'WAX_CONFIRMED'
  | 'WAIT_CASTING'
  | 'CASTING'
  | 'CAST_PENDING_CONFIRMATION'
  | 'CAST_DONE'
  | 'WAIT_COOLING'
  | 'REJECTED'
  | 'NEW'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'

/** Mã loại vàng/bạc của đơn (bảng metal_types — `api/metalTypes`). */
export type OrderMetalType = string

export type IntakeOrder = {
  reworkOfOrderId?: string | null
  parentId?: string | null
  id: string
  code: string
  /** Mã lệnh SX (random) — cột Mã SX trên Lệnh sản xuất. */
  sxCode: string
  status: IntakeOrderStatus
  /** Đã cắt cây: trạng thái thật trên lệnh sản xuất, đơn chia phiếu thì đếm theo phiếu con. */
  productionStatuses?: Array<{ status: ProductionStatus; count: number }> | null
  /** Đã cắt cây và nhập kho thành phẩm không qua Xi — U hiện "Chờ nhập kho TP". */
  platingSkipped?: boolean
  requestType: ProductionRequestType
  productName: string
  qty: number
  /** SX SLL: số đã tách ra in sáp / cấy cây / đi đúc. */
  waxReleasedQty?: number
  /** SX SLL: SL còn chưa in sáp / cấy cây. */
  remainingQty?: number
  trackingCode: string | null
  /** Mã khách tự đặt cho sản phẩm. */
  customerCode: string | null
  /** Luôn là VCB — form tạo đơn không cho chọn khách khác. */
  customerName: string
  /** Đơn cũ tạo trước khi có ô này thì để trống. */
  metalType: OrderMetalType | null
  placedBy: string
  description: string
  /** Thông số in lên phiếu sản xuất. */
  sizeLabel?: string | null
  size?: string | null
  platingColor?: string | null
  stoneTypes?: string[]
  laserEngraving?: string | null
  /** Ghi chú tự do ở cột Ghi chú của Lệnh sản xuất. */
  note?: string | null
  createdDate: string
  dueDate: string | null
  /** null = chưa duyệt; false = cần 3D; true = đã có khuôn. */
  hasMold: boolean | null
  /** Điểm quy đổi khâu Nguội của 1 sản phẩm; null = chưa có điểm. Tài khoản khách không nhận trường này. */
  filingPoints?: string | null
  model3dUrl: string | null
  /** Bước File 3D: mỗi size / kích thước một file 3D (đơn cũ: mảng rỗng). */
  model3dVariants?: Model3dVariant[]
  productWeightGram: string | null
  /** Đá theo file 3D (cả đơn); 0 viên = không có đá. */
  stoneCount3d?: number | null
  stoneWeight3dGram?: string | null
  /** Đá theo file 3D của 1 sản phẩm = cả đơn ÷ SL (form 3D nhập theo 1 sp). */
  stoneCount3dPerPiece?: number | null
  stoneWeight3dPerPieceGram?: string | null
  castingTreeWeightGram: string | null
  /** Bước 5–6: TL thủ kho cân kiểm (nếu nhập); không có thì dùng số thợ báo. */
  waxCheckedWeightGram: string | null
  waxCheckedByName: string | null
  /** Bước 2 từ chối đơn: lý do (tuỳ chọn), người và lúc từ chối. */
  rejectReason?: string | null
  rejectedByName?: string | null
  rejectedAt?: string | null
  /** Phiếu đúc đang giữ đơn (kể cả phiếu chưa cấp vật tư). */
  castingSlip?: { code: string; status: string } | null
  /** Mã A… của cùng phiếu; trả về khi đã cắt cây và chuyển sang Nguội. */
  productionOrderCode?: string | null
  createdAt: string
  images: OrderImage[]
}

export type IntakeOrderList = {
  items: IntakeOrder[]
  total: number
  page: number
  pageSize: number
}

export type UpsertIntakeOrderPayload = {
  requestType: ProductionRequestType
  productName: string
  qty: number
  trackingCode?: string | null
  customerCode?: string | null
  metalType?: OrderMetalType | null
  placedBy: string
  description: string
  sizeLabel?: string | null
  size?: string | null
  platingColor?: string | null
  stoneTypes?: string[]
  laserEngraving?: string | null
  createdDate: string
  /** Bắt buộc từ form tạo đơn — server chặn nếu trống. */
  dueDate: string
  status?: IntakeOrderStatus
  images: OrderImage[]
  editReason?: string
}

/** BE chỉ sắp được theo mã đơn hàng (DH…); bỏ trống = mới tạo lên trước. */
export type IntakeOrderSort = { key: 'code'; dir: 'asc' | 'desc' }

function setIntakeSort(query: URLSearchParams, sort: IntakeOrderSort | undefined) {
  if (!sort) return
  query.set('sort', sort.key)
  query.set('dir', sort.dir)
}

export function listIntakeOrdersApi(params: {
  status?: IntakeOrderStatus | ''
  unlinkedOnly?: boolean
  rootsOnly?: boolean
  includeChildren?: boolean
  requestType?: ProductionRequestType | ''
  search?: string
  /** Lọc riêng theo mã đơn hàng (DH…). */
  orderCode?: string
  /** Trạng thái lệnh SX thật, vd DELIVERED (Đã giao). */
  productionStatus?: ProductionStatus
  /** Tên sản phẩm chứa chuỗi nhập. */
  productName?: string
  /** Người đặt đơn — đúng tên. */
  placedBy?: string
  page: number
  pageSize: number
  sort?: IntakeOrderSort
}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.rootsOnly) query.set('rootsOnly', 'true')
  if (params.includeChildren) query.set('includeChildren', 'true')
  if (params.unlinkedOnly) query.set('unlinkedOnly', 'true')
  if (params.requestType) query.set('requestType', params.requestType)
  if (params.search?.trim()) query.set('search', params.search.trim())
  if (params.orderCode?.trim()) query.set('orderCode', params.orderCode.trim())
  if (params.productionStatus) query.set('productionStatus', params.productionStatus)
  if (params.productName?.trim()) query.set('productName', params.productName.trim())
  if (params.placedBy?.trim()) query.set('placedBy', params.placedBy.trim())
  query.set('page', String(params.page))
  query.set('pageSize', String(params.pageSize))
  setIntakeSort(query, params.sort)
  return apiFetch<IntakeOrderList>(`/intake-orders?${query.toString()}`)
}

/** Tên người đặt đơn đã từng nhập — cho bộ lọc màn Tạo đơn. */
export function getIntakePlacedByOptionsApi() {
  return apiFetch<string[]>('/intake-orders/placed-by-options')
}

export type IntakePipelineCounts = Partial<Record<IntakeOrderStatus, number>>

export type IntakePipelineLists = Partial<Record<IntakeOrderStatus, IntakeOrderList>>

export function getIntakePipelineListsApi(params: {
  rootsOnly?: boolean
  requestType?: ProductionRequestType | ''
  search?: string
  /** Lọc riêng theo mã đơn hàng (DH…). */
  orderCode?: string
  pageSize?: number
  sort?: IntakeOrderSort
}) {
  const query = new URLSearchParams()
  if (params.rootsOnly) query.set('rootsOnly', 'true')
  if (params.requestType) query.set('requestType', params.requestType)
  if (params.search?.trim()) query.set('search', params.search.trim())
  if (params.orderCode?.trim()) query.set('orderCode', params.orderCode.trim())
  if (params.pageSize != null) query.set('pageSize', String(params.pageSize))
  setIntakeSort(query, params.sort)
  return apiFetch<IntakePipelineLists>(`/intake-orders/pipeline-lists?${query.toString()}`)
}

export function createIntakeOrderApi(payload: UpsertIntakeOrderPayload) {
  return apiFetch<IntakeOrder>('/intake-orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateIntakeOrderApi(id: string, payload: UpsertIntakeOrderPayload) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteIntakeOrderApi(id: string) {
  return apiFetch<{ success: boolean }>(`/intake-orders/${id}`, { method: 'DELETE' })
}

export type ApproveIntakePayload = {
  hasMold: boolean
  /** Điểm khâu Nguội cho 1 sản phẩm — trống thì đơn "chưa có điểm". */
  filingPoints?: number | null
}

export function approveIntakeOrderApi(id: string, payload: ApproveIntakePayload) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/**
 * Khâu đích khi duyệt kèm "Chuyển khâu" (2026-11-26): `WAX` = bỏ dựng 3D; khâu sản xuất /
 * `FINISHED` = bỏ cả 3D → sáp → đúc → cắt cây, hàng lấy từ kho BTP. Khớp `APPROVE_SKIP_TARGETS` ở BE.
 * Đơn đã duyệt chưa lên phiếu đúc cũng chuyển qua API này (không còn `WAX` khi đã qua 3D).
 */
export type ApproveSkipTarget = 'WAX' | 'FILING' | 'STONE_SETTING' | 'ENGRAVING' | 'POLISHING' | 'PLATING' | 'FINISHED'

export type ApproveSkipPayload = {
  hasMold: boolean
  target: ApproveSkipTarget
  note: string
  /** Bỏ đúc: mã BTP lấy hàng + TL (g) cả đơn. */
  btpMetal?: 'S925' | 'S999' | 'CU'
  btpWeightGram?: number
  stoneCount3dPerPiece?: number | null
  stoneWeight3dPerPieceGram?: number | null
  /** Chỉ gửi lúc duyệt; đơn đã duyệt sửa qua `setFilingPointsApi`. */
  filingPoints?: number | null
}

export function approveSkipIntakeOrderApi(id: string, payload: ApproveSkipPayload) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/approve-skip`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Nhập / sửa điểm khâu Nguội sau khi duyệt; null = xoá điểm. */
export function setFilingPointsApi(id: string, filingPoints: number | null) {
  return apiFetch<{ filingPoints: string | null }>(`/intake-orders/${id}/filing-points`, {
    method: 'PATCH',
    body: JSON.stringify({ filingPoints }),
  })
}

/** Huỷ đơn đã duyệt khi chưa đúc (đơn và lô SX SLL còn ở bước 3D / sáp) — BE chặn nếu đã lên phiếu đúc. */
export function cancelIntakeOrderApi(id: string, payload: { reason?: string }) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Trạng thái đơn đã duyệt còn huỷ được: bước 3D / sáp, chưa lên phiếu đúc (khớp BE). */
const CANCELLABLE_STATUSES: IntakeOrderStatus[] = [
  'APPROVED',
  'READY_FOR_PRODUCTION',
  'WAX_PRINTED',
  'PENDING_WAREHOUSE_CONFIRMATION',
  'WAX_CONFIRMED',
]

export function intakeCanCancel(order: Pick<IntakeOrder, 'status' | 'castingSlip'>) {
  return CANCELLABLE_STATUSES.includes(order.status) && !order.castingSlip
}

/**
 * Đơn đã duyệt còn "Chuyển khâu" ở danh sách được: chưa lên phiếu đúc, chưa tách lô sáp (khớp
 * `assertSkippableAfterApproval` ở BE). Đã cắt cây thì chuyển khâu ở chi tiết lệnh.
 */
export function intakeCanSkipStages(
  order: Pick<IntakeOrder, 'status' | 'castingSlip' | 'parentId' | 'waxReleasedQty'>,
) {
  return intakeCanCancel(order) && !order.parentId && !((order.waxReleasedQty ?? 0) > 0)
}

export function rejectIntakeOrderApi(id: string, payload: { reason?: string }) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function attachIntakeModel3dApi(
  id: string,
  payload: {
    model3dUrl: string
    images: OrderImage[]
    variants: Model3dVariant[]
  },
) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/model-3d`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function submitIntakeProductSpecsApi(
  id: string,
  payload: {
    productWeightGram: number
    produceQty?: number
    images: OrderImage[]
  } & StoneSpecsPayload,
) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/product-specs`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Ảnh sáp đang có (đơn đã tách lô thì gộp ảnh các lô) — mở form Sửa TL / ảnh sáp. */
export function getIntakeWaxImagesApi(id: string) {
  return apiFetch<{ items: OrderImage[] }>(`/intake-orders/${id}/wax-images`)
}

/** Sửa TL sáp + ảnh sáp các lô đã tách / đã lên đúc — ghi đè cả phiếu đúc nếu có. */
export function updateIntakeWaxWeightApi(
  id: string,
  payload: { productWeightGram: number; images?: OrderImage[] },
) {
  return apiFetch<IntakeOrder>(`/intake-orders/${id}/wax-weight`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

/** Bước 5: cấy nhiều đơn cùng một cây thông. */
export function submitIntakeCastingTreeBatchApi(payload: {
  orderIds: string[]
  lines?: Array<{ orderId: string; produceQty?: number }>
  castingTreeWeightGram: number
  images: OrderImage[]
}) {
  return apiFetch<{ items: IntakeOrder[] }>('/intake-orders/casting-tree-batch', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
