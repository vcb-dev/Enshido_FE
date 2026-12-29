import { apiFetch } from './auth'
import type { StockSnapshot } from './inventory'
import type { IntakeOrder, IntakeOrderStatus, OrderMetalType } from './intakeOrders'
import type { Model3dVariant } from '../intake/model3dVariants'

export type PreProductionStatus =
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'APPROVED'
  | 'READY_FOR_PRODUCTION'
  | 'WAX_PRINTED'
  | 'PENDING_WAREHOUSE_CONFIRMATION'
  | 'WAX_CONFIRMED'
  | 'WAIT_CASTING'
  | 'CAST_PENDING_CONFIRMATION'
  | 'CAST_DONE'

export type ProductionStatus =
  | PreProductionStatus
  | 'NEW'
  | 'REDO_3D'
  | 'CASTING'
  | 'WAIT_FILING'
  | 'FILING'
  | 'FILING_DEFECT'
  | 'WAIT_STONE'
  | 'STONE_SETTING'
  | 'STONE_DEFECT'
  | 'WAIT_ENGRAVING'
  | 'ENGRAVING'
  | 'WAIT_POLISHING'
  | 'POLISHING'
  | 'WAIT_PLATING'
  | 'PLATING'
  | 'PLATED'
  | 'DEFECT'
  | 'FINISHING'
  | 'DELIVERED'

/** Khâu giao thợ trên phiếu. Lỗi / Hoàn thiện là kết cục cuối phiếu, không phải khâu. */
export type StageCode = 'FILING' | 'STONE_SETTING' | 'ENGRAVING' | 'POLISHING' | 'PLATING'

export type ProductionRequestType = 'SAMPLE' | 'RETAIL' | 'BULK' | 'VIDEO' | 'MOLD'

/** Đơn NVL: làm từ đầu (3D → Đúc → khâu). Đơn BTP: lấy BTP có sẵn theo mã, bỏ 3D + Đúc. */
export type ProductionSource = 'NVL' | 'BTP'

export type ProductionImageKind = 'DETAIL' | 'PRODUCT' | 'CASTING_TREE' | 'CUT_BLANK' | 'MODEL_3D'

export type OrderImage = {
  id?: string
  kind: ProductionImageKind
  url: string
  publicId: string
  width?: number | null
  height?: number | null
}

export type ReworkChild = {
  intake: IntakeOrder
  orderCode: string
  productionStatus: ProductionStatus
  /** Lệnh được bù — khác đơn gốc khi bù tiếp cho một lệnh bù lại lỗi. */
  reworkOfCode?: string | null
}

export type ProductionOrderRow = {
  id: string
  code: string
  status: ProductionStatus
  /** Nhập kho thành phẩm không qua Xi — trạng thái U hiện "Chờ nhập kho TP". */
  platingSkipped?: boolean
  source: ProductionSource
  /** Mã BTP của Đơn BTP. */
  btpSku: string | null
  requestType: ProductionRequestType
  qty: number
  /** Đơn vị số lượng cần làm: chiếc | đôi. */
  qtyUnit: string | null
  finishedProductQty: number | null
  returnedQty: number
  model3dCode: string | null
  model3dUrl: string | null
  /** Bước File 3D: mỗi size / kích thước một file 3D (đơn cũ: mảng rỗng). */
  model3dVariants?: Model3dVariant[]
  leadTime: string | null
  trackingCode: string | null
  /** Mã SX ban đầu của phiếu đi qua luồng tạo đơn. */
  intakeSxCode?: string | null
  /** Mã đơn hàng DH… trên cùng phiếu sản xuất. */
  intakeOrderCode?: string | null
  /** Loại vàng/bạc chọn lúc tạo đơn; null = đơn cũ, tính là bạc. */
  metalType?: OrderMetalType | null
  closedBy: string
  customerName: string | null
  /** Mã khách tự đặt cho sản phẩm, nhập từ form tạo đơn. */
  customerCode: string | null
  description: string
  /** Ghi chú tự do ở cột Ghi chú — sửa là ghi đè cả đoạn. */
  note?: string | null
  stoneColor: string | null
  stoneTypes: string[]
  size: string | null
  sizeLabel: string | null
  mainMaterial: string | null
  platingColor: string | null
  btpCategory: string | null
  /** Tên sản phẩm — điền sẵn khi chọn mã BTP. */
  productName: string | null
  productKind: string | null
  askedUserName: string | null
  receivedDate: string
  dueDate: string | null
  debtStatus: string | null
  createdAt: string
  updatedAt: string
  /** Trạng thái thao tác của phiếu mẹ khi đơn không chia phiếu con. */
  workState: SubTicketState | null
  /** Khâu đang chạy hoặc vừa được QC nhận lại của phiếu mẹ. */
  workStage: StageCode | null
  workReceiptPrepared?: boolean
  images: Array<{ id: string; kind: ProductionImageKind; url: string }>
  /** Phiếu con của đơn — thành dòng con xổ ra dưới đơn ở danh sách. Đơn chưa chia thì rỗng. */
  subTickets: SubTicketSummary[]
  reworks?: ReworkChild[]
}

/** Một phiếu con ở danh sách đơn: đang ở khâu nào, trạng thái gì, ai đang giữ hàng. */
export type SubTicketSummary = {
  code: string
  no: number
  qty: number
  note: string | null
  createdAt: string
  state: SubTicketState
  /** Trạng thái thật của phiếu (Chờ nguội, Đang nguội, Chờ vào đá…) — nguồn xếp tab và chip. */
  status: ProductionStatus
  /** Khâu đang chạy, hoặc khâu vừa xong nếu đang rảnh / đã chốt. Chưa giao khâu nào thì null. */
  stage: StageCode | null
  /** Người đang giữ hàng (đã nhận hoặc đang làm). Đang chờ nhận / rảnh thì null. */
  workerName: string | null
}

export type ProductionOrderListResponse = {
  total: number
  statusCounts?: Record<ProductionStatus | 'ALL', number>
  items: ProductionOrderRow[]
}

export type StageEntry = {
  id: string
  /** Phiếu con của thợ; null = khâu giao cho cả đơn. */
  subTicketId: string | null
  subTicketNo: number | null
  stage: StageCode
  attempt: number
  handedByName: string
  handedAt: string
  /** Số lượng sản phẩm giao cho thợ (đơn cũ chưa ghi thì null). */
  handedQty: number | null
  handedSilverWeight: string | null
  /** Khâu Vào đá: số viên đá phát cho thợ lúc giao. */
  handedStoneCount: number | null
  /** Khâu Vào đá: TL đá phát cho thợ (g). */
  handedStoneWeight: string | null
  /** Bạc / kim loại xuất thêm trong khâu theo yêu cầu của thợ (g, đã xuất). */
  issuedMetalWeight: string | null
  /** Đá xuất thêm trong khâu (viên, đã xuất). */
  issuedStoneCount: number
  /** TL đá xuất thêm có cân (g). */
  issuedStoneWeight: string | null
  /** Túi đá thợ trả giữa khâu (đổi size): TL / viên — đã trừ khỏi đá phát cho thợ. */
  stoneReturnedEarlyWeight: string | null
  stoneReturnedEarlyCount: number | null
  /** Từng dòng NVL đã xuất vào khâu — lúc giao hoặc thợ xin thêm. */
  issuedLines: Array<{
    atHandover: boolean
    sku: string | null
    name: string
    unit: string
    kind: MaterialRequestKind
    /** Xuất từ kho BTP — phiếu in tách TL giao thành S925 / BTP. */
    btp?: boolean
    qty: string | null
    weight: string | null
    stoneCount: number | null
  }>
  /** Yêu cầu xuất NVL của khâu còn chờ kho xử lý — còn thì QC chưa nhận lại được. */
  pendingRequestCount: number
  /** Bạc vào khâu = TL giao + bạc xuất thêm. */
  silverIn: string | null
  craftsmanUserId: string | null
  craftsmanName: string
  /** Thợ bấm "Đã làm xong" lúc nào; null là chưa báo. */
  submittedAt: string | null
  submittedByName: string | null
  /** Người QC — nhân viên cân lại bạc khi thợ nộp lại. */
  returnedByName: string | null
  returnedAt: string | null
  /** Số lượng QC nhận lại — ít hơn số giao khi có hàng hỏng ở khâu. */
  returnedQty: number | null
  /** Khâu Vào đá cân cả cụm bạc + đá; khâu khác chỉ là bạc. */
  returnedSilverWeight: string | null
  /** Khâu Vào đá: số viên đá gắn lên, đá không tính hao hụt. */
  stoneCount: number | null
  /** Khâu Vào đá: TL đá gắn lên (g) — cộng vào TL giao khi tính hao hụt. */
  stoneWeight: string | null
  /** Khâu Vào đá: số viên đá thợ trả lại. */
  returnedStoneCount: number | null
  /** Khâu Vào đá của phiếu con: đá giữ chỗ theo mã (cấp lúc chỉ định + thợ xin thêm). */
  stoneLines: StoneLine[]
  btpRecoveredWeight: string | null
  silverRecoveredWeight: string | null
  /** Nguội / Vào đá: SL hàng lỗi, S999 thừa; thủ kho xác nhận (null = chưa) rồi mới nhập kho. */
  defectQty: number | null
  /** Lý do hàng lỗi QC ghi lúc nhận lại: "Tên loại — ghi chú". */
  defectReason?: string | null
  /** Loại lỗi trong Danh mục; null = lượt ghi trước 2026-12-23. */
  defectTypeId?: string | null
  scrapS999Weight: string | null
  /** Bạc thu hồi thừa (g) QC cân — nhập mã Bạc thu hồi A00189, không vào S925. */
  scrapRecoveredWeight: string | null
  /** Đồng thu hồi (g) ở đơn bạc / vàng — nhập mã Đồng vàng A00210. BE bản cũ chưa trả. */
  copperRecoveredWeight?: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  /** Số lần QC đã sửa lại kết quả (tối đa 3 trước khi thủ kho xác nhận). */
  kcsRevisionCount: number
  /** Ảnh làm chứng QC chụp lúc nhận lại. */
  images?: StageImage[]
  outputMaterialId: string | null
  /** Báo lỗi ngay ở khâu đang làm: lúc báo, người báo và lý do. */
  defectReportedAt: string | null
  defectReportedByName: string | null
  defectNote: string | null
  silverLoss: string | null
  silverLossPercent: string | null
  /** Đá vào khâu = đá phát lúc giao + đá xuất thêm (viên). */
  stonesIn: number | null
  /** Đá mất = vào − gắn − trả lại (viên), khi QC đã nhận lại. */
  stoneLoss: number | null
  stoneLossPercent: string | null
  laborCost: string | null
  note: string | null
}

/**
 * Đá giữ chỗ của khâu Vào đá, gộp theo mã. Chưa xuất kho: QC cân gói thừa, thủ kho xác nhận thì
 * xuất = SL cấp × (TL cấp − TL thừa) / TL cấp.
 */
export type StoneLine = {
  materialId: string
  sku: string | null
  name: string
  unit: string
  /** SL cấp theo đơn vị của mã. */
  qty: string
  /** Số viên theo nhãn gói (còn đang giữ); null = đá tính theo ct / g không đếm viên. */
  stoneCount: number | null
  /** TL gói đang giữ (g); null = có dòng cấp cũ không cân gói. */
  weight: string | null
  /** Túi thợ trả giữa khâu (đổi size) — đã nhả khỏi giữ chỗ. */
  earlyReturnedWeight: string | null
  earlyReturnedCount: number | null
  /** TL gói thừa QC cân (g). */
  returnedWeight: string | null
  /** Viên thừa quy theo tỷ lệ TL. */
  returnedCount: number | null
  /** Đá thợ làm vỡ / hỏng QC ghi (g, viên) — không về kho, xuất cùng phần đã dùng. */
  brokenWeight?: string | null
  brokenCount?: number | null
  /** Viên đã xuất kho — có khi thủ kho đã xác nhận. */
  usedCount: number | null
  /** Số lần thợ xin thêm mã này. */
  extraCount: number
  /** Ảnh gói đá thủ kho chụp lúc cấp (mọi lần cấp của mã này trong khâu). */
  images?: StageImage[]
}

export type MaterialRequestStatus = 'PENDING' | 'ISSUED' | 'REJECTED' | 'CANCELLED'
/** Bạc / kim loại tính gram, đá tính viên, loại khác chỉ hiển thị. */
export type MaterialRequestKind = 'METAL' | 'STONE' | 'OTHER'

/** Một lần thợ xin xuất NVL trong lúc làm khâu. */
export type MaterialRequest = {
  id: string
  /** Mã là phôi sau đúc của đơn: phần phôi chưa xuất — không xuất vượt (khớp BE). */
  blankLeft?: { qty: string | null; weight: string | null } | null
  orderCode: string
  subTicketNo: number | null
  /** Mã phiếu con, hoặc mã đơn nếu là phiếu mẹ. */
  ticketCode: string
  stageEntryId: string
  stage: StageCode | null
  status: MaterialRequestStatus
  kind: MaterialRequestKind
  /** Xuất ngay lúc giao khâu (không qua thợ xin). */
  atHandover: boolean
  material: {
    id: string
    sku: string | null
    name: string
    unit: string
    warehouseCode: string
    warehouseName: string
  }
  requestedQty: string
  /** Đá: TL thợ xin (g) — mã ct / g chỉ có số này, mã viên có cả số viên lẫn TL. */
  requestedWeight: string | null
  note: string | null
  requestedByUserId: string | null
  requestedByName: string
  requestedAt: string
  issuedQty: string | null
  issuedWeight: string | null
  issuedStoneCount: number | null
  /** Đá xin thêm ở Vào đá: HELD đang giữ chỗ (chưa xuất) · CONSUMED đã xuất · RELEASED thừa hết. */
  holdStatus: 'HELD' | 'CONSUMED' | 'RELEASED' | null
  handledByName: string | null
  handledAt: string | null
  rejectReason: string | null
}

/** Dòng ở hàng chờ xuất của kho. */
export type MaterialRequestQueueItem = MaterialRequest &
  StockSnapshot & {
    orderDescription: string
    craftsmanName: string
    suggestedKind: MaterialRequestKind
    /** Số ghi trên sổ tồn — so đủ / thiếu theo `availableQty`. */
    stockQty: string
  }

/** NVL đã xuất cho một phiếu và hao hụt cả phiếu (chỉ các khâu QC đã nhận lại). */
export type TicketMaterials = {
  lines: Array<{
    materialId: string
    sku: string | null
    name: string
    unit: string
    kind: MaterialRequestKind
    qty: string
    weight: string | null
    stoneCount: number | null
    times: number
  }>
  issuedMetalWeight: string
  /** Chỉ bạc S925 đã xuất (kho NVL), không tính BTP — ô "Bạc xuất thêm" trên phiếu in. */
  issuedSilverWeight?: string
  issuedStoneCount: number
  pendingCount: number
  silverIn: string | null
  silverLoss: string | null
  silverLossPercent: string | null
  stonesIn: number | null
  stoneLoss: number | null
  stoneLossPercent: string | null
}

export type StatusLog = {
  id: string
  fromStatus: ProductionStatus | null
  toStatus: ProductionStatus
  note: string | null
  changedBy: string | null
  changedAt: string
}

/**
 * Phiếu con đang ở đâu trong khâu hiện tại: chờ mở khâu · chờ thợ nhận ·
 * thợ đã nhận (chờ người giao xác nhận) · đang làm (chờ QC nhận lại).
 */
export type SubTicketState =
  | 'IDLE'
  | 'WAITING'
  | 'CLAIMED'
  | 'WORKING'
  /** Thợ đã báo làm xong, chờ QC cân lại. */
  | 'SUBMITTED'
  /** QC đã nhận lại Nguội / Vào đá, chờ thủ kho xác nhận để nhập kho. */
  | 'CONFIRMING'
  | 'DEFECT'
  | 'FINISH'

/** Hai nhánh kết thúc một phiếu con — cùng bộ với hai cột cuối phiếu thợ. */
export type SubTicketOutcome = 'DEFECT' | 'FINISH'

export type SubTicket = {
  id: string
  no: number
  /** Mã phiếu con, vd A012-1. */
  code: string
  qty: number
  note: string | null
  /** Phiếu thuộc size / kích thước nào — thủ kho ghi lúc chia. Bản BE cũ không trả. */
  sizeLabel?: string | null
  state: SubTicketState
  /** Đá thủ kho đã cấp (giữ chỗ) cho khâu Vào đá đang chờ thợ nhận. */
  heldStoneCount: number
  heldStoneWeight: string | null
  /** Trạng thái thật của phiếu (Chờ nguội, Đang nguội, Chờ vào đá…). */
  status: ProductionStatus
  /** Khâu đang chờ nhận hoặc đang làm. */
  activeStage: StageCode | null
  pendingStage: StageCode | null
  /** Khâu thủ kho / admin đã "Chuyển khâu" bỏ qua trên phiếu này. */
  skippedStages: StageCode[]
  pendingAt: string | null
  pendingByName: string | null
  /** Nguội: TL phôi thủ kho cân lúc chỉ định, chờ thợ nhận hàng. */
  pendingWeight: string | null
  claimedByUserId: string | null
  claimedByName: string | null
  claimedAt: string | null
  /** Khâu đang giao cho thợ, chờ QC nhận lại. */
  openEntryId: string | null
  entryCount: number
  /** Số lượng / gram đang có để giao khâu sau (theo lần QC nhận lại gần nhất). */
  availableQty: number
  /** Chưa giao khâu nào thì null — người giao cân lúc giao khâu đầu. */
  availableSilver: string | null
  /** TL tối đa được giao vào khâu kế (hàng đang có / phôi còn lại); null = không chặn. */
  handoverSilverLimit: string | null
  /** NVL thợ đã xin xuất và hao hụt cả phiếu. */
  materials: TicketMaterials
  /** Kết cục riêng của phiếu con; null là phiếu vẫn đang chạy. */
  outcome: SubTicketOutcome | null
  outcomeAt: string | null
  outcomeByName: string | null
  /** Khâu phiếu đang ở lúc chốt — cột Lỗi ghi khâu nào lỗi. */
  outcomeStage: StageCode | null
  /** Số lượng chốt hoàn thiện, chờ kho thành phẩm xác nhận nhập. */
  outcomeQty: number | null
  outcomeNote: string | null
  lastPrintedAt: string | null
  createdByName: string
  createdAt: string
}

/** Phiếu mẹ khi đơn không chia: dùng cùng luồng tự nhận như phiếu con. */
export type OrderWorkTicket = {
  code: string
  state: SubTicketState
  activeStage: StageCode | null
  pendingStage: StageCode | null
  /** Phiếu mẹ đã lưu đủ thông tin giao theo luồng thợ nhận hàng. */
  receiptPrepared?: boolean
  pendingAt: string | null
  pendingByName: string | null
  claimedByUserId: string | null
  claimedByName: string | null
  claimedAt: string | null
  openEntryId: string | null
  availableQty: number
  availableSilver: string | null
  handoverSilverLimit: string | null
  materials: TicketMaterials
}

// Bản chi tiết có `subTickets` đầy đủ của riêng nó — bỏ bản tóm tắt của dòng danh sách đi.
export type ProductionOrderDetail = Omit<
  ProductionOrderRow,
  'images' | 'subTickets' | 'workState' | 'workStage' | 'reworks'
> & {
  reworkOfOrderId?: string | null
  btp: { id: string; sku: string | null; name: string } | null
  nvl: { id: string; sku: string | null; name: string } | null
  sourceOrderCode: string | null
  askedUserId: string | null
  sizeLabel: string | null
  stoneCount: number | null
  /** Thủ kho đánh dấu đơn không có đá — nguội xong sang thẳng Chờ khắc. */
  stoneSkipped: boolean
  stoneSkippedAt: string | null
  stoneSkippedByName: string | null
  /** Thủ kho đánh dấu vào đá trên sáp: đơn bạc không nhập S925 — thừa + hàng lỗi vào Bạc thu hồi A00189. */
  stoneOnWax: boolean
  /** Khâu phiếu mẹ đã "Chuyển khâu" bỏ qua (đơn chưa chia phiếu con). */
  skippedStages: StageCode[]
  /** Nhập kho thành phẩm không qua Xi — trạng thái U hiện "Chờ nhập kho TP". */
  platingSkipped?: boolean
  stoneWeight: string | null
  weight: string | null
  hasMold?: boolean | null
  /** Điểm quy đổi khâu Nguội của 1 sản phẩm; null = chưa có điểm. */
  filingPoints?: string | null
  /** TL sáp người dùng nhập ở bước số liệu sáp / sản phẩm. */
  productWeightGram?: string | null
  /** TL cây thông lúc cấy cây. */
  castingTreeWeightGram?: string | null
  waxCheckedWeightGram?: string | null
  waxCheckedByName?: string | null
  laserEngraving: string | null
  otherRequirements: string | null
  nvlLines: ProductionNvlWorkLine[]
  castingSentDate: string | null
  castingReturnedDate: string | null
  /** Lúc thủ kho xác nhận đúc và cân phôi — có mốc này đơn NVL vào Nguội. */
  cutAt: string | null
  /** Phôi nhận lúc xác nhận phiếu đúc. */
  cut: {
    code: null
    cutAt: string
    qty: number
    weight: string
    /** Phần cây còn lại về NVL — cùng form cắt cây thông. */
    restWeightGram?: string | null
    /** Phần còn lại tách theo mã nhập kho: bạc nguyên liệu S925 / bạc thu hồi. */
    restS925Gram?: string | null
    restRecoveredGram?: string | null
    /** Cây vàng / đồng: tên mã thu hồi nhận cả phần còn lại. */
    restMetalName?: string | null
    restImages?: Array<Pick<OrderImage, 'url' | 'publicId' | 'width' | 'height'>>
    /** Mã phôi trên kho BTP và phần phôi của đơn chưa xuất cho thợ. */
    btpMaterialId: string | null
    leftQty: string | null
    leftWeight: string | null
  } | null
  parentCode: string | null
  split: { no: number; total: number }
  children: Array<{ code: string; status: ProductionStatus }>
  /** Số dòng phiếu xuất NVL đang gắn đơn. */
  linkedOutbounds: number
  finishedGoods: {
    /** Số lượng đã được kho xác nhận vào tồn. */
    qty: number
    /** Tổng số lượng sản xuất đã chốt hoàn thiện. */
    completedQty: number
    /** Số lượng đã hoàn thiện nhưng kho chưa xác nhận nhập. */
    pendingQty: number
    receivedAt: string
    receivedByName: string
    shippedQty: number
    remainingQty: number
    shipments: Array<{
      code: string
      shippedAt: string
      customerName: string
      qty: number
      /** Phiếu chờ kế toán xác nhận — chưa tính vào Đã giao. */
      pendingApproval: boolean
    }>
  } | null
  lastPrintedAt: string | null
  dataChangedAt: string
  createdBy: string | null
  /** Người lên đơn — cùng admin được chia phiếu con. Đơn cũ để trống. */
  createdByUserId: string | null
  images: Array<OrderImage & { id: string }>
  stages: StageEntry[]
  workTicket: OrderWorkTicket | null
  subTickets: SubTicket[]
  subTicketTotals: { qty: number }
  /** Mọi yêu cầu xuất NVL của đơn, cũ trước mới sau. */
  materialRequests: MaterialRequest[]
  /** NVL xuất thêm + hao hụt của cả đơn. */
  materials: TicketMaterials
  statusLogs: StatusLog[]
  /** Phiếu bù cho hàng lỗi Nguội / Vào đá: đơn tạo bù đang đi lại từ bước sáp. */
  reworks: Array<{ intake?: IntakeOrder; orderCode?: string; productionStatus?: ProductionStatus; code: string; status: IntakeOrderStatus; qty: number; entryId: string | null; ticketNo: number | null }>
  /** Cả chuỗi lệnh bù của đơn (bù trực tiếp + bù tiếp cho lệnh bù lại lỗi), theo thứ tự tạo. */
  reworkChain?: ReworkChainItem[]
}

/** Một lệnh bù trong chuỗi bù của đơn. */
export type ReworkChainItem = {
  intake?: IntakeOrder
  orderCode?: string
  productionStatus?: ProductionStatus
  code: string
  status: IntakeOrderStatus
  qty: number
  /** Lệnh được bù: đơn này, hoặc một lệnh bù trước đó lại lỗi. */
  reworkOfCode?: string
  /** Phiếu con của đơn này mà chuỗi bù bắt nguồn; null = phiếu mẹ. */
  rootTicketNo?: number | null
}

export type ProductionOrderLookups = {
  users: Array<{ id: string; username: string; fullName: string }>
  /** Tài khoản có quyền Thợ sản xuất. */
  workerIds: string[]
  /** Khâu từng thợ được làm (theo id); không có trong map = không nhận khâu nào, kể cả admin. */
  workerStages?: Record<string, StageCode[]>
  /** Admin chỉ được chọn làm thợ khi người giao là admin. */
  adminIds: string[]
  closers: string[]
  stoneTypes: string[]
  leadTimes: string[]
  debtStatuses: string[]
  customers?: string[]
}

export type ProductionOrderListParams = {
  groupReworks?: boolean
  status?: ProductionStatus | ''
  requestType?: ProductionRequestType | ''
  source?: ProductionSource | ''
  search?: string
  /** Lọc riêng theo mã đơn hàng (DH…). */
  orderCode?: string
  receivedDate?: string
  dueDate?: string
  page: number
  pageSize: number
  /** Ghép trang tab Tất cả — chỉ lấy một đoạn lệnh SX, không kéo từ đầu danh sách. */
  offset?: number
  sort?: string
  dir?: 'asc' | 'desc'
  includeCounts?: boolean
}

export type UpsertProductionOrderPayload = {
  source: ProductionSource
  btpMaterialId?: string | null
  nvlMaterialId?: string | null
  finishedProductCode?: string | null
  requestType: ProductionRequestType
  receivedDate: string
  closedBy: string
  customerName?: string | null
  description: string
  qty: number
  qtyUnit?: string | null
  finishedProductQty?: number | null
  /** Số lượng BTP xuất kho khi lên đơn BTP. */
  btpQty?: number | null
  model3dCode?: string
  model3dUrl?: string | null
  leadTime: string
  trackingCode: string
  stoneColor?: string
  stoneTypes?: string[]
  dueDate: string
  size?: string
  sizeLabel?: string
  stoneCount?: number | null
  stoneWeight?: string | null
  weight?: string | null
  laserEngraving?: string
  otherRequirements?: string
  mainMaterial?: string
  platingColor?: string
  btpCategory?: string
  productName?: string
  productKind?: string
  askedUserId?: string | null
  debtStatus?: string
  parentCode?: string
  images: OrderImage[]
  nvlLines?: ProductionNvlWorkLine[]
  editReason?: string
}

export type HandoverPayload = {
  craftsmanUserId: string
  /** Máy chủ tự ghi thời điểm hiện tại khi xác nhận giao. */
  handedAt?: string
  handedQty?: number | null
  /** TL hàng từ khâu trước; khâu đầu được bỏ trống nếu hàng lấy từ NVL xuất. */
  handedSilverWeight?: string | null
  /** Khâu Vào đá: số viên đá và TL đá (g) phát cho thợ. Khâu khác không gửi. */
  handedStoneCount?: number | null
  handedStoneWeight?: string | null
  note?: string
  /** NVL xuất kho cho thợ lúc xác nhận giao. */
  materials?: Array<{
    materialId: string
    kind: MaterialRequestKind
    qty: string
    weight?: string | null
    stoneCount?: number | null
    /** Dòng đá: ảnh gói đá trên cân — bắt buộc. */
    images?: StageImage[]
  }>
}

export type ReturnPayload = {
  returnedQty?: number | null
  laborCost?: string | null
  /** Khắc QC chỉ chụp ảnh — gửi null. */
  returnedSilverWeight: string | null
  /** Khâu Vào đá: số viên đá gắn lên. Khâu khác không gửi. */
  stoneCount?: number | null
  /** Khâu Vào đá: TL đá gắn lên (g). */
  stoneWeight?: string | null
  /** Khâu Vào đá: số viên đá thợ trả lại — chỉ cho dòng cấp cũ không cân gói. */
  returnedStoneCount?: number | null
  /** Khâu Vào đá của phiếu con: TL gói đá thừa theo mã (g); mã không gửi = không thừa. */
  returnedStones?: Array<{
    materialId: string
    weight: string
    count?: number
    /** Đá vỡ / hỏng (g) — bỏ luôn, không về kho, không tính là đá gắn. */
    brokenWeight?: string
    brokenCount?: number
  }>
  /** Nguội / Vào đá của phiếu con: SL hàng lỗi QC tách ra. */
  defectQty?: number | null
  /** Loại lỗi — bắt buộc khi có hàng lỗi. */
  defectTypeId?: string | null
  /** Ghi chú thêm về lỗi (tuỳ chọn). */
  defectReason?: string | null
  /** Nguội / Vào đá: TL nguyên liệu thừa S999 (g). */
  scrapS999Weight?: string | null
  /** Nguội → Xi: TL bạc thu hồi thừa (g) — mã Bạc thu hồi A00189. */
  scrapRecoveredWeight?: string | null
  /** Nguội → Xi, đơn bạc / vàng: TL đồng thu hồi (g) — mã Đồng vàng A00210. */
  copperRecoveredWeight?: string | null
  btpRecoveredWeight?: string | null
  silverRecoveredWeight?: string | null
  note?: string
  /** Ảnh làm chứng QC — bắt buộc ít nhất một ảnh; sửa lại thì gửi cả bộ mới. */
  images: StageImage[]
}

/** Ảnh QC chụp lúc nhận lại khâu. */
export type StageImage = {
  url: string
  publicId: string
  width?: number | null
  height?: number | null
}

export type CastingPayload = {
  sentDate: string
  returnedDate?: string | null
}

export type SubTicketPayload = { qty: number; note?: string; sizeLabel?: string | null }


/** Một dòng ở màn "Phiếu của tôi". */
export type MyTicketItem = {
  scope: 'ORDER' | 'SUB_TICKET'
  ticketCode: string
  orderCode: string
  no: number | null
  orderStatus: ProductionStatus
  description: string
  dueDate: string | null
  imageUrl: string | null
  /** null = đã được QC nhận lại. */
  state: SubTicketState | null
  stage: StageCode | null
  receiptPrepared?: boolean
  qty: number
  /** Chờ nhận: bạc hàng từ khâu trước. Đang làm / đã nộp: bạc vào khâu (giao + NVL xuất). */
  silverWeight: string | null
  pendingAt: string | null
  claimedAt: string | null
  submittedAt: string | null
  handedAt: string | null
  handedByName: string | null
  returnedAt: string | null
  returnedByName: string | null
  returnedSilverWeight: string | null
  silverLoss: string | null
  silverLossPercent: string | null
  /** NVL thợ đã nhận ở khâu: lúc giao hoặc xin thêm. */
  issuedLines: Array<{
    atHandover: boolean
    sku: string | null
    name: string
    unit: string
    /** Đá hiện TL theo ct, bạc theo g. Bản BE cũ không trả. */
    kind?: MaterialRequestKind
    qty: string | null
    weight: string | null
  }>
  /** Yêu cầu xin thêm còn chờ kho xử lý. */
  pendingRequests: number
}

/** Phiếu đúc đã giao cho thợ (bước 7 — màn Phiếu của tôi). */
export type MyCastingSlipItem = {
  id: string
  code: string
  status: 'PENDING_ISSUE' | 'WAIT_CASTING' | 'CASTING' | 'PENDING_CONFIRMATION' | 'DONE'
  slipDate: string
  batchOrderCodes: string
  waxWeightGram: string
  issueTotalGram: string
  orderCount: number
  startedAt: string | null
  confirmedAt: string | null
}

/** Một lần giao khâu chờ QC / đã QC — thẻ phiếu của thợ kèm phần QC cần để cân. */
export type QcTicketItem = MyTicketItem & {
  entryId: string
  attempt: number
  craftsmanName: string
  defectReportedAt: string | null
  defectReportedByName: string | null
  defectNote: string | null
  returnedQty: number | null
  defectQty: number | null
  kcsRevisionCount: number
  confirmedAt: string | null
}

/** Phiếu đã qua Xi, chờ QC xác nhận hoàn thiện. */
export type QcFinishItem = {
  scope: 'ORDER' | 'SUB_TICKET'
  ticketCode: string
  orderCode: string
  no: number | null
  description: string
  dueDate: string | null
  imageUrl: string | null
  stage: StageCode
  /** Số vào kho thành phẩm = số QC nhận lại ở khâu cuối. */
  qty: number
  doneAt: string | null
}

export type QcTickets = {
  /** Thợ còn đang làm (phiếu con) — QC thấy hỏng thì báo lỗi. */
  working: QcTicketItem[]
  /** Thợ đã báo xong / đã báo lỗi — chờ QC cân lại. */
  pending: QcTicketItem[]
  /** Nguội / Vào đá QC đã cân, chờ thủ kho xác nhận — QC còn sửa lại được. */
  confirming: QcTicketItem[]
  finishable: QcFinishItem[]
  recent: QcTicketItem[]
}

export type MyTickets = {
  /** Khâu tài khoản được nhận (admin: mọi khâu). */
  stages?: StageCode[]
  /** Khâu đang mở, chưa ai nhận. */
  available: MyTicketItem[]
  /** Mình đã nhận (chờ giao) hoặc đang làm. */
  mine: MyTicketItem[]
  /** QC vừa nhận lại. */
  recent: MyTicketItem[]
  /** Phiếu đúc giao cho mình, chờ bấm Nhận phiếu (Chờ đúc). */
  castingAvailable?: MyCastingSlipItem[]
  /** Phiếu đúc đã nhận / đang làm / chờ thủ kho. */
  castingMine?: MyCastingSlipItem[]
  /** Phiếu đúc đã hoàn tất (thủ kho xác nhận). */
  castingRecent?: MyCastingSlipItem[]
}

export type OrderOption = { code: string; description: string; status: ProductionStatus }

/** BTP còn tồn, kèm thông tin điền sẵn vào Đơn BTP. */
export type BtpOption = {
  id: string
  sku: string | null
  name: string
  unit: string
  qty: string
  bodyMetal: string | null
  productKind: string | null
  category: string | null
  categoryCode?: string | null
  platingColor: string | null
  stoneColor: string | null
  sizeLabel: string | null
  stoneWeight?: string | null
  images: Array<{ url: string; publicId: string; width: number | null; height: number | null }>
}

export type OrderCosting = {
  qty: number
  materials: Array<{
    id: string
    issuedAt: string
    warehouseCode: string
    warehouseName: string
    name: string
    sku: string | null
    /** Số lượng — null với mã gram / ct (chỉ ghi TL). */
    qty: string | null
    /** Lượng tính kho theo đơn vị mã (gram → g, ct → ct). */
    stockQty: string
    gramQty: string | null
    unit: string
    unitPrice: string
    amount: string
    isSilver: boolean
  }>
  materialTotal: string
  silver: { grams: string; amount: string; unitPrice: string | null }
  /** Tổng thu hồi gồm cả đồng; copper* là phần đồng ở đơn bạc / vàng (BE bản cũ chưa trả). */
  recovered: { grams: string; amount: string; copperGrams?: string; copperAmount?: string }
  silverLoss: { grams: string; amount: string | null }
  labor: Array<{
    stageEntryId: string
    stage: StageCode
    stageLabel: string
    attempt: number
    /** Mã phiếu con, null = khâu của cả đơn. */
    ticketCode: string | null
    craftsmanName: string
    amount: string
  }>
  laborTotal: string
  others: Array<{
    id: string
    name: string
    amount: string
    note: string | null
    createdByName: string | null
    createdAt: string
  }>
  otherTotal: string
  total: string
  unitCost: string
  warnings: string[]
}

const BASE = '/production-orders'

function orderPath(code: string, suffix = '') {
  return `${BASE}/${encodeURIComponent(code)}${suffix}`
}

/**
 * Máy chủ cũ hơn bản FE đang chạy — ảnh docker chưa deploy lại — thì đơn về thiếu hẳn
 * `subTickets`. Các màn đọc thẳng `.length` / `.map` nên thiếu một mảng là trắng cả trang
 * chứ không chỉ hỏng một ô, vì lỗi ném ra từ lúc render. Bù mặc định ngay ở tầng API để
 * component không phải phòng thủ từng chỗ.
 */
type Sparse<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

type SparseOrderRow = Sparse<ProductionOrderRow, 'subTickets' | 'workState' | 'workStage'>
type SparseOrderDetail = Sparse<
  ProductionOrderDetail,
  'subTickets' | 'subTicketTotals' | 'materialRequests' | 'materials'
>

const EMPTY_MATERIALS: TicketMaterials = {
  lines: [],
  issuedMetalWeight: '0',
  issuedSilverWeight: '0',
  issuedStoneCount: 0,
  pendingCount: 0,
  silverIn: null,
  silverLoss: null,
  silverLossPercent: null,
  stonesIn: null,
  stoneLoss: null,
  stoneLossPercent: null,
}

function fillOrderRow(row: SparseOrderRow): ProductionOrderRow {
  return {
    ...row,
    workState: row.workState ?? null,
    workStage: row.workStage ?? null,
    subTickets: row.subTickets ?? [],
    productName: row.productName ?? null,
    customerName: row.customerName ?? null,
    customerCode: row.customerCode ?? null,
  }
}

function fillOrderDetail(order: SparseOrderDetail): ProductionOrderDetail {
  return {
    ...order,
    productName: order.productName ?? order.btp?.name ?? null,
    customerName: order.customerName ?? null,
    customerCode: order.customerCode ?? null,
    subTickets: order.subTickets ?? [],
    // Máy chủ chưa biết phiếu con thì cũng chưa chia được gì.
    subTicketTotals: order.subTicketTotals ?? { qty: 0 },
    materialRequests: order.materialRequests ?? [],
    materials: order.materials ?? EMPTY_MATERIALS,
  }
}

async function orderFetch(path: string, options?: RequestInit): Promise<ProductionOrderDetail> {
  return fillOrderDetail(await apiFetch<SparseOrderDetail>(path, options))
}

export async function listProductionOrdersApi(params: ProductionOrderListParams) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue
    if (key === 'includeCounts' && value === false) {
      query.set('includeCounts', 'false')
      continue
    }
    if (key === 'includeCounts') continue
    query.set(key, String(value))
  }
  const res = await apiFetch<Omit<ProductionOrderListResponse, 'items'> & { items: SparseOrderRow[] }>(
    `${BASE}?${query.toString()}`,
  )
  return { ...res, items: res.items.map(fillOrderRow) }
}

export function getProductionOrderLookupsApi() {
  return apiFetch<ProductionOrderLookups>(`${BASE}/lookups`)
}

/** Thông tin đơn chỉ-đọc cho thợ quét QR trên phiếu giấy — không có chi phí / kho / khách. */
export type OrderReference = {
  code: string
  status: ProductionStatus
  qty: number
  description: string
  dueDate: string | null
  size: string | null
  sizeLabel: string | null
  mainMaterial: string | null
  platingColor: string | null
  stoneColor: string | null
  stoneTypes: string[]
  stoneCount: number | null
  laserEngraving: string | null
  otherRequirements: string | null
  images: Array<{ id: string; kind: OrderImage['kind']; url: string }>
  subTickets: Array<{
    code: string
    no: number
    qty: number
    state: SubTicketState
    activeStage: StageCode | null
    claimedByName: string | null
  }>
}

export async function getOrderReferenceApi(code: string) {
  const order = await apiFetch<Sparse<OrderReference, 'subTickets'>>(orderPath(code, '/reference'))
  return { ...order, subTickets: order.subTickets ?? [] }
}

/**
 * Chi tiết đơn xem từ mã phiếu con. Trang phiếu con dùng đường này thay vì endpoint đơn mẹ,
 * nhờ vậy màn quản lý đơn chặn được tài khoản thợ.
 */
export function getSubTicketOrderApi(ticketCode: string) {
  return orderFetch(`${BASE}/tickets/${encodeURIComponent(ticketCode)}`)
}

export function getProductionOrderApi(code: string) {
  return orderFetch(orderPath(code))
}

export function updateProductionOrderApi(code: string, payload: UpsertProductionOrderPayload) {
  return orderFetch(orderPath(code), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteProductionOrderApi(code: string) {
  return apiFetch<{ success: boolean }>(orderPath(code), { method: 'DELETE' })
}

export function changeProductionStatusApi(
  code: string,
  payload: { status: ProductionStatus; note?: string },
) {
  return orderFetch(orderPath(code, '/status'), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function updateCastingApi(code: string, payload: CastingPayload) {
  return orderFetch(orderPath(code, '/casting'), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

/** QC nhận lại và cân bạc — người QC là tài khoản đăng nhập. */
export function returnStageApi(code: string, stageId: string, payload: ReturnPayload) {
  return orderFetch(orderPath(code, `/stages/${stageId}/return`), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Báo lỗi ở khâu đang làm (thợ giữ khâu, QC hoặc admin) — lý do bắt buộc. */
export function reportStageDefectApi(code: string, no: number | null, note: string) {
  return orderFetch(no == null ? orderPath(code, '/work/stage-defect') : ticketPath(code, no, '/stage-defect'), {
    method: 'POST',
    body: JSON.stringify({ note }),
  })
}

export function clearStageDefectApi(code: string, no: number | null) {
  return orderFetch(no == null ? orderPath(code, '/work/stage-defect') : ticketPath(code, no, '/stage-defect'), { method: 'DELETE' })
}

/** Thủ kho tạo phiếu bù cho hàng lỗi đã xác nhận — đi lại từ bước sáp. */
export function createReworkApi(code: string, stageId: string) {
  return orderFetch(orderPath(code, `/stages/${stageId}/rework`), { method: 'POST', body: '{}' })
}

/** Thủ kho xác nhận sau QC (Nguội / Vào đá): nhập kho BTP hàng đạt, NVL hàng lỗi + thừa. */
export function confirmStageApi(code: string, stageId: string) {
  return orderFetch(orderPath(code, `/stages/${stageId}/confirm`), { method: 'POST', body: '{}' })
}

/** Thủ kho nhận lại túi đá thợ trả giữa khâu Vào đá (đổi size) — cân cả túi, nhả giữ chỗ phần trả. */
export type EarlyStoneReturnPayload = { materialId: string; weight: string; note?: string }

export function returnStoneEarlyApi(code: string, stageId: string, payload: EarlyStoneReturnPayload) {
  return orderFetch(orderPath(code, `/stages/${stageId}/stone-returns`), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** QC sửa lại kết quả đã nhận ở Nguội / Vào đá (tối đa 3 lần, trước khi thủ kho xác nhận). */
export function reviseReturnApi(code: string, stageId: string, payload: ReturnPayload) {
  return orderFetch(orderPath(code, `/stages/${stageId}/return`), {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function undoReturnApi(code: string, stageId: string) {
  return orderFetch(orderPath(code, `/stages/${stageId}/return`), {
    method: 'DELETE',
  })
}

/** Chốt hàng đạt: đơn sang Hoàn thiện và vào kho thành phẩm. */
export function finishOrderApi(code: string, payload: { finishedAt?: string; note?: string } = {}) {
  return orderFetch(orderPath(code, '/finish'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Admin gỡ hoàn thiện: đơn ra khỏi kho thành phẩm, về lại khâu cuối. */
export function undoFinishOrderApi(code: string) {
  return orderFetch(orderPath(code, '/finish'), { method: 'DELETE' })
}

export function markTicketPrintedApi(code: string) {
  return apiFetch<{ lastPrintedAt: string | null }>(orderPath(code, '/printed'), {
    method: 'POST',
    body: '{}',
  })
}

/** Ghi đè ghi chú của lệnh (theo id — dòng đơn tạo chưa có mã lệnh riêng). Chuỗi rỗng = xoá. */
export function updateProductionOrderNoteApi(id: string, note: string) {
  return apiFetch<{ note: string | null }>(`${BASE}/notes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ note }),
  })
}

/** Đơn chưa giao cho ô chọn "Mã đơn SX" ở phiếu xuất NVL. */
export function listOrderOptionsApi(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return apiFetch<OrderOption[]>(`${BASE}/options${query}`)
}

export function listBtpOptionsApi(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return apiFetch<BtpOption[]>(`${BASE}/btp-options${query}`)
}

export type FinishedProductOption = {
  code: string
  description: string
  productName?: string | null
  requestType: ProductionRequestType
  qty: number
  size: string | null
  sizeLabel: string | null
  mainMaterial: string | null
  platingColor: string | null
  stoneColor: string | null
  stoneTypes: string[]
  stoneCount: number | null
  stoneWeight: string | null
  weight: string | null
  laserEngraving: string | null
  otherRequirements: string | null
  remainingQty: number
  qtyUnit: string | null
  images: Array<{
    kind: ProductionImageKind
    url: string
    publicId: string
    width: number | null
    height: number | null
  }>
  bomLines: FinishedProductBomLine[]
}

export type ProductionNvlWorkLine = {
  materialId: string
  /** Mã / tên NVL — BE trả khi đọc đơn, không gửi lên lúc lưu. */
  sku?: string | null
  name?: string
  platingColor: string | null
  qty: number | null
  stoneWeight: string | null
  laserEngraving: string | null
  otherRequirements: string | null
}

export type FinishedProductBomLine = {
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

export type NvlOption = Partial<StockSnapshot> & {
  id: string
  sku: string | null
  name: string
  unit: string
  /** Số ghi trên sổ tồn — tồn thực / khả dụng xem `onHandQty` / `availableQty`. */
  qty: string
  shape: string | null
  color: string | null
  materialType: string | null
  bodyMetal: string | null
  metalKind: string | null
  sizeLabel: string | null
  stoneWeight?: string | null
  weight?: string | null
  note: string | null
  images: Array<{ url: string; publicId: string; width: number | null; height: number | null }>
}

export function listFinishedProductOptionsApi(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return apiFetch<FinishedProductOption[]>(`${BASE}/finished-product-options${query}`)
}

export function listNvlOptionsApi(search = '') {
  const query = search ? `?search=${encodeURIComponent(search)}` : ''
  return apiFetch<NvlOption[]>(`${BASE}/nvl-options${query}`)
}

export function getOrderCostingApi(code: string) {
  return apiFetch<OrderCosting>(orderPath(code, '/costing'))
}

function ticketPath(code: string, no: number, suffix = '') {
  return orderPath(code, `/sub-tickets/${no}${suffix}`)
}

export function createSubTicketApi(code: string, payload: SubTicketPayload) {
  return orderFetch(orderPath(code, '/sub-tickets'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Lần chia đầu tiên tạo tối thiểu hai phiếu trong cùng một transaction. */
export function splitSubTicketsApi(code: string, tickets: SubTicketPayload[]) {
  return orderFetch(orderPath(code, '/sub-tickets/split'), {
    method: 'POST',
    body: JSON.stringify({ tickets }),
  })
}

export function clearSubTicketsApi(code: string) {
  return orderFetch(orderPath(code, '/sub-tickets'), { method: 'DELETE' })
}

export function updateSubTicketApi(code: string, no: number, payload: SubTicketPayload) {
  return orderFetch(ticketPath(code, no), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteSubTicketApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no), { method: 'DELETE' })
}

export function openOrderStageApi(code: string, stage: StageCode) {
  return orderFetch(orderPath(code, '/work/open-stage'), {
    method: 'POST',
    body: JSON.stringify({ stage }),
  })
}

/** Thủ kho chỉ định thợ và ghi thông tin giao (Nguội / Vào đá / Khắc); thợ nhận hàng sau đó mới xuất kho. */
export function assignOrderApi(
  code: string,
  payload: HandoverPayload & { stage: StageCode },
) {
  return orderFetch(orderPath(code, '/work/assign'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/**
 * Thủ kho / admin "Chuyển khâu": bỏ qua khâu đang chờ, phiếu sang chờ `stage`; `FINISHED` = bỏ
 * hết khâu còn lại kể cả Xi, nhập thẳng kho thành phẩm.
 */
export type SkipStagesPayload = {
  stage: StageCode | 'FINISHED'
  note: string
  /** Chờ Nguội → nhập thẳng thành phẩm: TL bạc sau Nguội (g) — kho thành phẩm ghi TL theo số này. */
  filingWeight?: string
  /** TL bạc hao hụt ở Nguội (g). Phôi xuất kho BTP = TL sau Nguội + hao hụt. */
  filingLossWeight?: string
}

/** Thủ kho đánh dấu / bỏ đánh dấu đơn vào đá trên sáp. */
export function setStoneOnWaxApi(code: string, value: boolean) {
  return orderFetch(orderPath(code, '/stone-on-wax'), {
    method: 'POST',
    body: JSON.stringify({ value }),
  })
}

export function skipOrderStagesApi(code: string, payload: SkipStagesPayload) {
  return orderFetch(orderPath(code, '/work/skip-stages'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function skipSubTicketStagesApi(code: string, no: number, payload: SkipStagesPayload) {
  return orderFetch(ticketPath(code, no, '/skip-stages'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Thủ kho / admin đổi thợ khâu đang làm (thợ nghỉ đột xuất) — hao hụt cả khâu tính cho thợ mới. */
export type ReassignWorkerPayload = { craftsmanUserId: string; note: string }

export function reassignOrderWorkerApi(code: string, payload: ReassignWorkerPayload) {
  return orderFetch(orderPath(code, '/work/reassign'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function reassignSubTicketWorkerApi(code: string, no: number, payload: ReassignWorkerPayload) {
  return orderFetch(ticketPath(code, no, '/reassign'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function cancelOrderPendingApi(code: string) {
  return orderFetch(orderPath(code, '/work/pending'), { method: 'DELETE' })
}

export function cancelSubTicketPendingApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/pending'), { method: 'DELETE' })
}

/** Thủ kho chỉ định thợ cho khâu của phiếu con (bỏ trống `stage` = khâu kế tiếp). */
export function assignSubTicketApi(
  code: string,
  no: number,
  payload: {
    stage?: StageCode
    craftsmanUserId: string
    /** Khâu Nguội: TL phôi thủ kho cân (g); bỏ trống = chia đều theo phôi còn lại. */
    handedWeight?: string | null
    /** Khâu Vào đá: đá thủ kho cấp (giữ chỗ, xuất kho khi xác nhận sau QC). */
    stones?: Array<{ materialId: string; stoneCount?: number | null; weight: string; images: StageImage[] }>
  },
) {
  return orderFetch(ticketPath(code, no, '/assign'), {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** Thợ được chỉ định quét QR nhận hàng — khâu Nguội tự ghi giao và xuất phôi khỏi kho BTP. */
export function acceptSubTicketApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/accept'), { method: 'POST', body: '{}' })
}

/** Thợ được chỉ định nhận hàng trên phiếu mẹ. */
export function acceptOrderApi(code: string) {
  return orderFetch(orderPath(code, '/work/accept'), { method: 'POST', body: '{}' })
}

/** Thợ tự nhận phiếu mẹ đang chờ Khắc / Đánh bóng / Xi — nhận là vào làm ngay. */
export function claimOrderApi(code: string) {
  return orderFetch(orderPath(code, '/work/claim'), { method: 'POST', body: '{}' })
}

/** Thợ tự nhận phiếu con đang chờ Khắc / Đánh bóng / Xi — nhận là vào làm ngay. */
export function claimSubTicketApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/claim'), { method: 'POST', body: '{}' })
}

export function unclaimSubTicketApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/claim'), { method: 'DELETE' })
}

export function unclaimOrderApi(code: string) {
  return orderFetch(orderPath(code, '/work/claim'), { method: 'DELETE' })
}

/**
 * QC chốt phiếu con ở nhánh Hoàn thiện. Nhánh Lỗi không chốt tay — phiếu tự chốt Lỗi khi
 * QC nhận lại 0 sản phẩm ở một khâu.
 */
export function finishSubTicketApi(code: string, no: number, note?: string) {
  return orderFetch(ticketPath(code, no, '/finish'), {
    method: 'POST',
    body: JSON.stringify({ note }),
  })
}

/** Admin gỡ kết cục phiếu con: phiếu về lại luồng làm, đơn tính lại trạng thái và kho. */
export function clearSubTicketOutcomeApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/outcome'), { method: 'DELETE' })
}

/** Thợ báo đã làm xong khâu đang giữ, nộp hàng cho QC. */
export function submitSubTicketApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/submit'), {
    method: 'POST',
    body: '{}',
  })
}

export function submitOrderApi(code: string) {
  return orderFetch(orderPath(code, '/work/submit'), { method: 'POST', body: '{}' })
}

export function unsubmitSubTicketApi(code: string, no: number) {
  return orderFetch(ticketPath(code, no, '/submit'), { method: 'DELETE' })
}

export function unsubmitOrderApi(code: string) {
  return orderFetch(orderPath(code, '/work/submit'), { method: 'DELETE' })
}

export type MaterialRequestPayload = {
  /** Mã trong kho NVL chính hoặc kho BTP. */
  materialId: string
  /** Số xin xuất, theo đơn vị của mã. Đá tính theo ct / g không gửi — chỉ gửi `weight`. */
  qty?: string
  /** Đá: TL xin (g) — bắt buộc với mọi mã đá. */
  weight?: string
  note?: string
}

/** Thợ xin xuất NVL cho khâu đang làm. `no` null = phiếu mẹ. */
export function requestMaterialApi(code: string, no: number | null, payload: MaterialRequestPayload) {
  return orderFetch(
    no == null ? orderPath(code, '/work/material-requests') : ticketPath(code, no, '/material-requests'),
    { method: 'POST', body: JSON.stringify(payload) },
  )
}

export function cancelMaterialRequestApi(id: string) {
  return orderFetch(`${BASE}/material-requests/${id}`, { method: 'DELETE' })
}

export type IssueMaterialPayload = {
  kind: MaterialRequestKind
  qty: string
  /** TL cân lúc xuất (g) — bạc bắt buộc. */
  weight?: string | null
  /** Đá: số viên — đơn vị không phải viên thì bắt buộc. */
  stoneCount?: number | null
  /** Đá khâu Vào đá: ảnh gói đá trên cân — bắt buộc. */
  images?: StageImage[]
}

/** Kho / người giao cân rồi xuất theo yêu cầu — tạo phiếu xuất gắn mã đơn. */
export function issueMaterialRequestApi(id: string, payload: IssueMaterialPayload) {
  return orderFetch(`${BASE}/material-requests/${id}/issue`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function rejectMaterialRequestApi(id: string, reason: string) {
  return orderFetch(`${BASE}/material-requests/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function listMaterialRequestsApi(status: MaterialRequestStatus = 'PENDING') {
  return apiFetch<MaterialRequestQueueItem[]>(`${BASE}/material-requests?status=${status}`)
}

export function markSubTicketPrintedApi(code: string, no: number) {
  return apiFetch<{ lastPrintedAt: string | null }>(ticketPath(code, no, '/printed'), {
    method: 'POST',
    body: '{}',
  })
}

export function getMyTicketsApi() {
  return apiFetch<MyTickets>(`${BASE}/my-tickets`)
}

export function getQcTicketsApi() {
  return apiFetch<QcTickets>(`${BASE}/qc-tickets`)
}

/** Tách mã phiếu con "A012-2" → đơn A012, phiếu số 2. */
export function parseSubTicketCode(value: string): { orderCode: string; no: number } | null {
  const match = /^(.+)-(\d+)$/.exec(value.trim().toUpperCase())
  if (!match) return null
  return { orderCode: match[1], no: Number(match[2]) }
}

export type OverviewStageKey =
  | 'MODEL'
  | 'CASTING'
  | 'CUT'
  | 'FILING'
  | 'STONE_SETTING'
  | 'ENGRAVING'
  | 'POLISHING'
  | 'PLATING'
  | 'STOCK'

/** Một chỗ hàng đang trong xưởng: cả đơn (chưa chia) hoặc một phiếu con. */
export type OverviewTicket = {
  orderId: string
  /** null = cả đơn; có số = phiếu con. */
  subTicketNo: number | null
  code: string
  /** Mã đơn hàng DH… */
  orderCode: string | null
  productName: string
  stage: OverviewStageKey
  working: boolean
  qty: number
  assignee: string | null
  /** Hạn giao của đơn, YYYY-MM-DD. */
  dueDate: string | null
  overdue: boolean
}

/** Màn Tổng quan sản xuất. SL tính theo sản phẩm; mỗi sản phẩm chỉ ở một công đoạn. */
/** Màn Tổng quan gom số theo ngày / tuần (thứ Hai → Chủ nhật) / tháng. */
export type OverviewGroup = 'day' | 'week' | 'month'

export type ProductionOverview = {
  generatedAt: string
  /** Hôm nay theo giờ Việt Nam, YYYY-MM-DD. */
  today: string
  /** Kỳ đang xem và kỳ trước để so sánh (lùi đúng số mốc theo đơn vị đang chọn). */
  period: { from: string; to: string; groupBy: OverviewGroup; previousFrom: string; previousTo: string }
  kpis: {
    /** Số hiện tại. */
    /** Số hiện tại; `trend` theo số lưu hằng ngày (null = mốc chưa lưu), `since` là ngày đầu có lưu. */
    inShop: { qty: number; openTickets: number; trend: (number | null)[]; since: string | null }
    /** Trong kỳ. Kế hoạch = tổng SL các lệnh có hạn giao trong kỳ. */
    finished: { qty: number; planQty: number; previousQty: number; previousPlanQty: number }
    /** Số hiện tại — hạn giao trước hôm nay. */
    overdue: { count: number; byStage: { stage: OverviewStageKey; label: string; count: number }[] }
    /** Trong kỳ. */
    qcFirstPass: { passed: number; total: number; previousPassed: number; previousTotal: number }
  }
  stages: { key: OverviewStageKey; label: string; waiting: number; working: number }[]
  /** Mỗi mốc trong kỳ; `key` là đầu mốc đầy đủ, `start` / `end` là phần nằm trong kỳ. */
  trend: {
    key: string
    start: string
    end: string
    actual: number
    plan: number
    qcPassed: number
    qcTotal: number
    /** Thành phẩm của mốc cùng vị trí ở kỳ trước. */
    previousActual: number
    previousStart: string | null
    previousEnd: string | null
  }[]
  /** Lượt QC hôm nay có hàng lỗi hoặc phải làm lại. */
  qcFailedToday: number
  /** Đơn quá hạn giao mà chưa xuất đủ — số hiện tại; `trend` là số đơn nợ cuối mỗi mốc của kỳ. */
  debts: {
    count: number
    lateCount: number
    lateDays: number
    /** Đơn đến hạn trong `dueSoonDays` ngày tới, chưa xuất đủ. */
    dueSoon: number
    dueSoonDays: number
    /** Các đơn của `dueSoon`; `daysLate` âm = số ngày còn lại. */
    dueSoonItems: OverviewDebt[]
    trend: number[]
    items: OverviewDebt[]
  }
  /** Phiếu xuất trong kỳ (theo ngày xuất, kể cả phiếu chờ kế toán) và kỳ trước. */
  shipments: {
    orders: number
    qty: number
    previousOrders: number
    previousQty: number
    trend: {
      key: string
      start: string
      end: string
      qty: number
      orders: number
      previousQty: number
      previousStart: string | null
      previousEnd: string | null
    }[]
    recent: ShippedOrdersReport['items']
  }
  /** Phiếu sửa chữa chưa trả đủ — số hiện tại; `trend` theo mốc của kỳ. */
  repairs: { openSlips: number; openQty: number; trend: number[] }
  /** Hàng lỗi trong kỳ; `checked` = SL đạt + SL lỗi, khâu lỗi nhiều nhất lên đầu. */
  defects: {
    defect: number
    checked: number
    stages: { stage: 'CASTING' | StageCode; label: string; defect: number; checked: number }[]
    /** SL lỗi theo loại, nhiều nhất lên đầu; `id` null = chưa phân loại, luôn nằm cuối. */
    types: { id: string | null; name: string; qty: number }[]
    recent: {
      id: string
      day: string
      stageLabel: string
      code: string
      isTicket: boolean
      qty: number
      reason: string | null
    }[]
  }
  materials: {
    silverAtWorkersG: string
    stonesHeldG: string
    pendingKeeperConfirm: number
  }
  tickets: OverviewTicket[]
}

export type OverviewDebt = {
  key: string
  code: string
  /** Lệnh đang giữ hàng ở khâu chậm nhất — để mở chi tiết. */
  orderCode: string
  productName: string
  stageLabel: string
  orderedQty: number
  owedQty: number
  dueDate: string
  daysLate: number
}

/** `from` / `to` YYYY-MM-DD tính cả hai đầu; bỏ trống = 7 ngày gần nhất theo ngày. */
export function getProductionOverviewApi(params: { from?: string; to?: string; groupBy?: OverviewGroup } = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])),
  )
  const search = query.toString()
  const suffix = search ? `?${search}` : ''
  return apiFetch<ProductionOverview>(`${BASE}/overview${suffix}`)
}

/** Chỗ đứng của một dòng chi tiết: mã phiếu / lệnh để mở, mã DH và tên sản phẩm. */
export type DrillPlace = { code: string; isTicket: boolean; orderCode: string | null; productName: string }

export type QcCheckRow = DrillPlace & {
  id: string
  day: string
  stage: 'CASTING' | StageCode
  stageLabel: string
  worker: string | null
  checkedBy: string | null
  attempt: number
  good: number
  defect: number
  firstPass: boolean
  typeId: string | null
  typeName: string | null
  reason: string | null
}

/** `summary` tính trên mọi lượt (trước khi lọc `result`); `rows` tối đa 1.000 dòng mới nhất của `total`. */
export type QcCheckDrill = {
  summary: { checks: number; passed: number; good: number; defect: number }
  total: number
  rows: QcCheckRow[]
}

export type QcResult = 'all' | 'pass' | 'fail'

const drillPath = (name: string, params: Record<string, string | undefined> = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString()
  return `${BASE}/${name}${query ? `?${query}` : ''}`
}

/** `view=qc`: lượt QC, đạt lần đầu hay không · `view=defect`: theo SL hàng lỗi, có cả khâu Đúc. */
export function getQcCheckDrillApi(params: {
  view: 'qc' | 'defect'
  from: string
  to: string
  stage?: string
  type?: string
  result?: QcResult
}) {
  return apiFetch<QcCheckDrill>(drillPath('overview/qc-checks', params))
}

export type FinishedDrillRow = DrillPlace & { id: string; qty: number; day: string }
export function getFinishedDrillApi(params: { from: string; to: string }) {
  return apiFetch<{ rows: FinishedDrillRow[] }>(drillPath('overview/finished', params))
}

export type PlannedDrillRow = FinishedDrillRow & { stockedQty: number; status: ProductionStatus }
export function getPlannedDrillApi(params: { from: string; to: string }) {
  return apiFetch<{ rows: PlannedDrillRow[] }>(drillPath('overview/planned', params))
}

export type RepairDrillRow = {
  id: string
  source: 'VCB' | 'VPC'
  ticketCode: string | null
  receivedAt: string
  productCode: string | null
  productName: string | null
  content: string
  senderName: string | null
  qty: number
  returnedQty: number
  openQty: number
}
export const getRepairDrillApi = () => apiFetch<{ rows: RepairDrillRow[] }>(drillPath('overview/repairs'))

export type SilverDrillRow = DrillPlace & {
  id: string
  stageLabel: string
  worker: string
  day: string
  qty: number
  /** Phần bạc xuất thêm trong khâu, đã nằm trong `weightGram`. */
  extraGram: string
  weightGram: string
}
export const getSilverDrillApi = () => apiFetch<{ rows: SilverDrillRow[] }>(drillPath('overview/silver'))

export type StoneDrillRow = DrillPlace & {
  id: string
  materialSku: string | null
  materialName: string
  stoneCount: number | null
  weightGram: string | null
  day: string
  issuedBy: string
}
export const getStoneDrillApi = () => apiFetch<{ rows: StoneDrillRow[] }>(drillPath('overview/stones'))

export type KeeperPendingDrillRow = DrillPlace & {
  id: string
  stageLabel: string
  worker: string
  checkedBy: string | null
  good: number
  defect: number
  day: string
}
export const getKeeperPendingDrillApi = () =>
  apiFetch<{ rows: KeeperPendingDrillRow[] }>(drillPath('overview/keeper-pending'))

export type PerformanceDrillRow = {
  workerKey: string
  workerName: string
  code: string
  orderCode: string | null
  productName: string
  qty: number
}
/** Các đơn của một ô bảng Hiệu suất thợ; bỏ trống `worker` = mọi thợ. */
export function getPerformanceDrillApi(params: {
  from: string
  to: string
  stage: string
  status: string
  worker?: string
}) {
  return apiFetch<{ rows: PerformanceDrillRow[] }>(drillPath('worker-performance/detail', params))
}

/** Chưa làm (đã nhận, chờ giao) · Đang làm (QC chưa nhận lại) · Hoàn thiện (SL đạt) · Lỗi (SL lỗi). */
export type PerformanceStatus = 'PENDING' | 'WORKING' | 'DONE' | 'DEFECT'

export type PerformanceCount = { orders: number; qty: number }
export type PerformanceCell = Record<PerformanceStatus, PerformanceCount>

/** Khâu trên bảng hiệu suất: 3D, Sáp, Đúc rồi 5 khâu thợ. */
export type PerformanceStageKey = 'MODEL3D' | 'WAX' | 'CASTING' | StageCode

/**
 * Hiệu suất thợ: mọi tài khoản thợ (thợ khâu, 3D, sáp, đúc) một dòng, kể cả chưa có việc. Hoàn thiện /
 * lỗi theo khoảng ngày; chưa làm / đang làm là việc đang ở thợ lúc xem. Đơn = số đơn khác nhau.
 */
export type WorkerPerformance = {
  from: string
  to: string
  /** `statuses` = các trạng thái có nghĩa ở khâu đó (3D / Sáp chỉ có Hoàn thiện). */
  stages: { key: PerformanceStageKey; label: string; statuses: PerformanceStatus[] }[]
  rows: {
    workerKey: string
    workerName: string
    /** Khâu tài khoản được làm; trống = không có tài khoản thợ. */
    workerStages: PerformanceStageKey[]
    cells: Partial<Record<PerformanceStageKey, PerformanceCell>>
  }[]
  totals: Record<PerformanceStageKey, PerformanceCell>
}

/** `from` / `to` dạng YYYY-MM-DD, tính cả hai đầu. */
/** Đá vỡ (TL g, số viên — null khi mã chỉ tính ct). */
export type BrokenStoneCell = { count: number; weight: string }

/** Tab Đá vỡ: đá thợ làm vỡ ở Vào đá theo thợ / tháng (tháng = YYYY-MM). */
export type BrokenStoneReport = {
  from: string
  to: string
  months: string[]
  workers: Array<{
    workerKey: string
    workerName: string
    months: Record<string, BrokenStoneCell>
    total: BrokenStoneCell
  }>
  monthTotals: Record<string, BrokenStoneCell>
  total: BrokenStoneCell
  items: Array<{
    day: string
    workerKey: string
    workerName: string
    ticketCode: string
    materialLabel: string
    count: number | null
    weight: string
    qcName: string | null
  }>
}

export function getBrokenStonesApi(params: { from: string; to: string }) {
  const query = new URLSearchParams(params)
  return apiFetch<BrokenStoneReport>(`${BASE}/broken-stones?${query.toString()}`)
}

export function getWorkerPerformanceApi(params: { from: string; to: string }) {
  const query = new URLSearchParams(params)
  return apiFetch<WorkerPerformance>(`${BASE}/worker-performance?${query.toString()}`)
}

/** Tab Đơn hàng xuất: đơn xưởng đã xuất trong kỳ — mỗi phiếu xuất một dòng mỗi đơn hàng DH…. */
export type ShippedOrdersReport = {
  from: string
  to: string
  items: Array<{
    key: string
    shipmentCode: string
    shippedAt: string
    customerName: string
    pendingApproval: boolean
    intakeCode: string | null
    orderCodes: string[]
    sxCodes: string[]
    productNames: string[]
    sizeLabels: string[]
    placedBy: string | null
    qty: number
    weightGram: string | null
    weightMissing: boolean
  }>
}

export function getShippedOrdersApi(params: { from: string; to: string }) {
  const query = new URLSearchParams(params)
  return apiFetch<ShippedOrdersReport>(`${BASE}/shipped-orders?${query.toString()}`)
}
