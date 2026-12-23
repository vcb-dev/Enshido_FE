import { apiFetch } from './auth'
import type { OrderImage } from './productionOrders'

/** Hai mã của kho BTP (2026-11-16): BTP S925 cho mọi luồng, S999 khi chọn cho phôi cắt từ cây đúc. */
export type BtpMetal = 'S925' | 'S999' | 'CU'

/** Ba mã kho BTP — Đồng (CU) cho đơn nhóm Đồng (2026-12-03). */
export const BTP_METAL_OPTIONS: { value: BtpMetal; label: string }[] = [
  { value: 'S925', label: 'BTP S925' },
  { value: 'S999', label: 'BTP S999' },
  { value: 'CU', label: 'BTP Đồng' },
]

export type CastingSlipImage = Pick<OrderImage, 'url' | 'publicId' | 'width' | 'height'>

export type CastingSlipOrderLine = {
  intakeOrderId: string
  code: string
  sxCode: string
  productName: string
  trackingCode: string | null
  qty: number
  status: string
  /** Trạng thái lệnh SX thật (sau cắt: WAIT_FILING → …). */
  orderStatus?: string | null
  productionOrderCode: string | null
  /** Số liệu phôi đã cắt; có thể có trên phiếu cũ thiếu trọng lượng cây còn lại. */
  blankQty?: number | null
  blankWeightGram?: string | null
  /** Ảnh cân phôi lúc cắt cây thông. */
  blankImages?: CastingSlipImage[]
  /** Lỗi đúc một phần: số sp hỏng tách sang lệnh bù (đi lại từ bước sáp). */
  defectQty?: number | null
  defectNote?: string | null
  /** Lệnh bù cho số sp lỗi đúc (mã A… / mã SX). */
  reworkOrderCode?: string | null
  reworkSxCode?: string | null
  /** TL sáp (cây thông) của đơn lúc lên phiếu (g). */
  waxWeightGram: string
  /** Đúc dịch vụ: đơn giá dịch vụ (đ) của đúng đơn này. */
  serviceUnitPrice?: string | null
}

export type CastingSlip = {
  id: string
  code: string
  slipDate: string
  /** Tổng TL sáp giao = cộng các đơn trên phiếu. */
  waxWeightGram: string
  batchOrderCodes: string
  orders: CastingSlipOrderLine[]
  estimateS999Gram: string | null
  estimateMasterAlloyGram: string | null
  estimateS925Gram: string | null
  estimateGoldGram: string | null
  estimateTotalGram: string
  issueS999Gram: string | null
  issueMasterAlloyGram: string | null
  issueS925Gram: string | null
  issueGoldGram: string | null
  /** Đồng cấp (g) — đơn nhóm Đồng, không có ước tính. */
  issueCopperGram?: string | null
  issueTotalGram: string
  createdByName: string | null
  /** Bạc giao chưa dùng (trả kho) = giao − bạc đã dùng. */
  leftoverGram: string | null
  /** Tổng trả = cây thông sau đúc + bạc giao chưa dùng. */
  returnTotalGram: string | null
  /** Hao hụt đúc = bạc đã dùng − cây thông sau đúc. */
  castLossGram: string | null
  castLossPercent: string | null
  lastPrintedAt: string | null
  createdAt: string
  status: CastingSlipStatus
  startedAt: string | null
  startedByName: string | null
  /** Thợ đúc được giao phiếu. */
  startedByUserId?: string | null
  /** Mã NVL đã xuất lúc cấp vật tư — chỉ có khi lấy chi tiết một phiếu. */
  issueMaterialIds?: Partial<
    Record<
      'issueS999Gram' | 'issueMasterAlloyGram' | 'issueS925Gram' | 'issueGoldGram' | 'issueCopperGram',
      string | null
    >
  >
  /** Đúc gửi ngoài xưởng — không giao thợ đúc. */
  isServiceCast: boolean
  /** Bước 9: TL cây thông sau đúc, bạc và thạch cao đã dùng (g). */
  castTreeWeightGram: string | null
  /** Mã kho BTP nhận phôi lúc cắt cây; phiếu cũ để trống = BTP S925. */
  treeBtpMetal?: BtpMetal | null
  silverUsedGram: string | null
  plasterUsedGram: string | null
  serviceUnitPrice: string | null
  submittedAt: string | null
  submittedByName: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  /** Tổng phần cây còn lại = S925 + bạc thu hồi. */
  restWeightGram: string | null
  /** Phần còn lại nhập bạc nguyên liệu S925 / bạc thu hồi (phiếu cắt trước 16/11 tách theo mã đã chọn). */
  restS925Gram?: string | null
  restRecoveredGram?: string | null
  /** Cây vàng / đồng đã nhập: tên mã thu hồi nhận cả phần còn lại (hai ô bạc để trống). */
  restMetalName?: string | null
  /**
   * Mã sẽ nhận phần còn lại khi cắt cây / báo lỗi đúc, theo kim loại các đơn: `name` null = cây bạc
   * (hai ô S925 / bạc thu hồi), có tên = một ô ("Đồng vàng"…); `mixed` = lẫn kim loại, BE chặn.
   */
  restTarget?: { name: string | null; mixed: boolean }
  cutLossGram: string | null
  restImages: CastingSlipImage[]
  rejectedAt: string | null
  rejectedByName: string | null
  redoOfSlipId: string | null
  /** Ảnh phiếu + vật tư lúc cấp (bước 7). */
  images: CastingSlipImage[]
  /** Ảnh cân cây thông sau đúc (bước 9). */
  resultImages: CastingSlipImage[]
  /** Phiếu làm lại sau lỗi đúc — hiển thị dưới phiếu cha trên bảng. */
  redos?: CastingSlip[]
}

export type CastingSlipStatus =
  | 'PENDING_ISSUE'
  | 'WAIT_CASTING'
  | 'CASTING'
  | 'PENDING_CONFIRMATION'
  | 'DONE'
  | 'CAST_FAILED'

/**
 * Phiếu đúc chỉ in sau khi thủ kho đã nhập trọng lượng thực xuất ở bước Cấp vật tư — số trên giấy
 * khớp số trong hệ thống. Phiếu còn Chờ cấp vật tư thì chưa in.
 */
export function canPrintCastingSlip(slip: { status: CastingSlipStatus }) {
  return slip.status !== 'PENDING_ISSUE'
}

export type CastingSlipResultPayload = {
  castTreeWeightGram: number
  /**
   * Phôi cắt từ cây nhập kho BTP vào BTP S925 hay BTP S999 (nhập lúc cắt cây). Form không còn hỏi
   * (2026-11-17, chưa từng dùng S999) — bỏ trống thì BE lấy BTP S925.
   */
  treeBtpMetal?: BtpMetal
  silverUsedGram: number
  plasterUsedGram?: number
  serviceUnitPrice?: number
  servicePrices?: Array<{ intakeOrderId: string; serviceUnitPrice: number }>
  images: CastingSlipImage[]
}

export type ConfirmCastingSlipPayload = {
  blanks: Array<{
    intakeOrderId: string
    qty: number
    weightGram: number
    /** Số sp đúc hỏng — BE tạo lệnh bù đi lại từ bước sáp, SL đơn gốc giảm tương ứng. */
    defectQty?: number
    defectTypeId?: string
    defectNote?: string
    images: CastingSlipImage[]
  }>
  /** Phần cây còn lại nhập bạc nguyên liệu S925 (A00001), g. */
  restS925Gram: number
  /** Phần cây còn lại nhập bạc thu hồi (A00189), g. */
  restRecoveredGram: number
  restImages: CastingSlipImage[]
}

export type CastingSlipList = {
  items: CastingSlip[]
  total: number
  page: number
  pageSize: number
}

/** Đơn đã có sáp (E), chưa lên phiếu — thủ kho chọn để gom vào một lần đúc. */
export type CastingSlipCandidate = {
  id: string
  /** Các lệnh chờ đúc cùng mã DH (lô SX SLL chưa lên phiếu) — gửi hết khi lập phiếu. */
  orderIds?: string[]
  code: string
  sxCode: string
  productName: string
  trackingCode: string | null
  qty: number
  dueDate: string | null
  hasMold: boolean | null
  waxWeightGram: string | null
  /** Cối (cây thông) đơn đã cấy vào — gom theo ảnh cây chung. Đơn không có ảnh cây thì null. */
  castingTree: CastingTreeInfo | null
}

export type CastingTreeInfo = {
  /** Số cối trong danh sách chờ đúc, theo thứ tự cấy: Cối 1, Cối 2… */
  no: number
  imageUrl: string
  graftedAt: string
}

export type CastCastWorkerOption = {
  id: string
  fullName: string
  username: string
}

export type CreateCastingSlipPayload = {
  intakeOrderIds: string[]
  assignedUserId?: string
  isServiceCast?: boolean
  estimateS999Gram?: number
  estimateMasterAlloyGram?: number
  estimateS925Gram?: number
  issueS999Gram?: number
  issueMasterAlloyGram?: number
  issueS925Gram?: number
}

export type ListCastingSlipsParams = {
  status?: CastingSlipStatus | ''
  search?: string
  slipDate?: string
  intakeCode?: string
  batchOrderCodes?: string
  waxWeight?: string
  issueTotal?: string
  awaitingCut?: boolean
  page: number
  pageSize: number
}

export function listCastingSlipsApi(params: ListCastingSlipsParams) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.search?.trim()) query.set('search', params.search.trim())
  if (params.slipDate?.trim()) query.set('slipDate', params.slipDate.trim())
  if (params.intakeCode?.trim()) query.set('intakeCode', params.intakeCode.trim())
  if (params.batchOrderCodes?.trim()) query.set('batchOrderCodes', params.batchOrderCodes.trim())
  if (params.waxWeight?.trim()) query.set('waxWeight', params.waxWeight.trim())
  if (params.issueTotal?.trim()) query.set('issueTotal', params.issueTotal.trim())
  if (params.awaitingCut) query.set('awaitingCut', 'true')
  query.set('page', String(params.page))
  query.set('pageSize', String(params.pageSize))
  return apiFetch<CastingSlipList>(`/casting-slips?${query.toString()}`)
}

export function getCastingSlipApi(id: string) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}`)
}

export function getCastingSlipByCodeApi(code: string) {
  return apiFetch<CastingSlip>(`/casting-slips/by-code/${encodeURIComponent(code)}`)
}

export function listCastingSlipCandidatesApi(search: string) {
  const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''
  return apiFetch<CastingSlipCandidate[]>(`/casting-slips/candidates${query}`)
}

export function listCastWorkersApi() {
  return apiFetch<CastCastWorkerOption[]>('/casting-slips/cast-workers')
}

export function createCastingSlipApi(payload: CreateCastingSlipPayload) {
  return apiFetch<CastingSlip>('/casting-slips', { method: 'POST', body: JSON.stringify(payload) })
}

/** Bước 7b: thực xuất (trống = ước tính) + ảnh phiếu. Trong xưởng → Chờ đúc; đúc dịch vụ → Đang đúc. */
export function issueCastingSlipApi(
  id: string,
  payload: {
    images: CastingSlipImage[]
    issueS999Gram?: number
    issueMasterAlloyGram?: number
    issueS925Gram?: number
    issueGoldGram?: number
    issueCopperGram?: number
    /** Mã NVL xuất cho từng dòng — bắt buộc khi dòng đó có số gram (kể cả lấy theo ước tính). */
    issueS999MaterialId?: string
    issueMasterAlloyMaterialId?: string
    issueS925MaterialId?: string
    issueGoldMaterialId?: string
    issueCopperMaterialId?: string
  },
) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}/issue`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Chỉ gửi nhóm đã đổi; phiếu Đúc xong / Lỗi đúc BE chặn. */
export type UpdateCastingSlipPayload = {
  editReason: string
  assignedUserId?: string
  issueS999Gram?: number
  issueMasterAlloyGram?: number
  issueS925Gram?: number
  issueGoldGram?: number
  issueCopperGram?: number
  issueS999MaterialId?: string
  issueMasterAlloyMaterialId?: string
  issueS925MaterialId?: string
  issueGoldMaterialId?: string
  issueCopperMaterialId?: string
  castTreeWeightGram?: number
  /** Đổi mã kho BTP nhận cây — chỉ trước khi cắt cây. */
  treeBtpMetal?: BtpMetal
  silverUsedGram?: number
  plasterUsedGram?: number
  servicePrices?: Array<{ intakeOrderId: string; serviceUnitPrice: number }>
}

export function updateCastingSlipApi(id: string, payload: UpdateCastingSlipPayload) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function markCastingSlipPrintedApi(id: string) {
  return apiFetch<{ success: true }>(`/casting-slips/${id}/printed`, { method: 'POST', body: '{}' })
}

export function startCastingSlipApi(id: string) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}/start`, { method: 'POST', body: '{}' })
}

export function submitCastingSlipResultApi(id: string, payload: CastingSlipResultPayload) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}/result`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Thủ kho xác nhận Đúc xong; `plasterMaterialId` = mã thạch cao kho NVL tiêu hao để xuất phần đã dùng. */
export function confirmCastingSlipApi(id: string, payload: { plasterMaterialId?: string } = {}) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}/confirm`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Mã thạch cao (kho NVL tiêu hao, gram / kg) kèm tồn — thủ kho chọn lúc xác nhận Đúc xong. */
export type PlasterMaterialOptions = {
  /** Mã "Thạch cao" (D00208) nếu có. */
  defaultId: string | null
  items: {
    id: string
    sku: string | null
    name: string
    unit: string
    /** Thợ nhập gram — mã kg thì 1 đơn vị = 1000 g. */
    gramsPerUnit: number
    onHandQty?: string
    heldQty?: string
    availableQty?: string
  }[]
}

export function listPlasterMaterialOptionsApi() {
  return apiFetch<PlasterMaterialOptions>('/casting-slips/plaster-material-options')
}

/** Cắt cây thông sau Đúc xong — chia phôi, sinh lệnh SX Chờ nguội. */
export function cutCastingSlipApi(id: string, payload: ConfirmCastingSlipPayload) {
  return apiFetch<CastingSlip>(`/casting-slips/${id}/cut`, {
    method: 'POST',
    body: JSON.stringify({
      blanks: payload.blanks,
      restS925Gram: payload.restS925Gram,
      restRecoveredGram: payload.restRecoveredGram,
      restImages: payload.restImages,
    }),
  })
}

/** Mã NVL (gram, kho NVL chính): nhận phần cây còn lại khi cắt cây, xuất bạc / hội / vàng khi cấp vật tư đúc. */
export type RestMaterialOptions = {
  defaultName: string
  /** Hai mã kho NVL nhận phần cây còn lại, mỗi mã một ô nhập (null = mã chưa có trong kho). */
  choices?: {
    key: 'S925' | 'RECOVERED'
    label: string
    sku: string
    material: { id: string; sku: string | null; name: string } | null
  }[]
  items: {
    id: string
    sku: string | null
    name: string
    goldKarat?: '10' | '14' | '18' | '24' | null
    onHandQty?: string
    heldQty?: string
    availableQty?: string
  }[]
}

export function listRestMaterialOptionsApi() {
  return apiFetch<RestMaterialOptions>('/casting-slips/rest-material-options')
}

/**
 * Báo lỗi đúc. Cả phiếu: cây hỏng cân nhập về kho NVL — hai mã như phần cây còn lại lúc cắt cây.
 * Lỗi theo đơn (`failedOrderIds` không gồm hết đơn): không cân, phiếu vẫn chờ xác nhận.
 */
export type RejectCastingSlipPayload = {
  failedOrderIds?: string[]
  restS925Gram?: number
  restRecoveredGram?: number
  restImages?: CastingSlipImage[]
  /** Loại lỗi chung cho các đơn hỏng. */
  defectTypeId?: string
  note?: string
}

/** Đơn trên phiếu đúc lỗi đã đi lại từ bước sáp — `reworkCode` có khi tách sang lệnh bù. */
export type CastFailBackToWax = {
  orderCode: string
  intakeCode: string | null
  qty: number
  reworkCode: string | null
}

/**
 * Thủ kho báo lỗi đúc — cây hỏng về NVL, phiếu đóng, đơn đi lại từ bước sáp (2026-11-27): lô con
 * SX SLL tách sang lệnh bù, đơn thường về Chờ SX · Đã có 3D. Trả về chính phiếu lỗi.
 */
export function rejectCastingSlipApi(id: string, payload: RejectCastingSlipPayload) {
  return apiFetch<CastingSlip & { backToWax?: CastFailBackToWax[]; partial?: boolean }>(`/casting-slips/${id}/reject-cast`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export type CutCastingSlipItem = ConfirmCastingSlipPayload & { slipId: string }

export function cutCastingSlipsApi(items: CutCastingSlipItem[]) {
  return apiFetch<CastingSlip[]>('/casting-slips/cut-many', {
    method: 'POST',
    body: JSON.stringify({ items }),
  })
}
