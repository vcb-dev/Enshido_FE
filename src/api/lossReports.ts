import { apiFetch } from './auth'
import type { OrderMetalType } from './intakeOrders'
import type { StageCode } from './productionOrders'

const BASE = '/loss-reports'

/** Khâu tính hao hụt: Đúc + 5 khâu thợ. */
export type LossStage = 'CASTING' | StageCode
export type LossMetal = 'SILVER' | 'GOLD' | 'COPPER'

export const LOSS_STAGE_LABEL: Record<LossStage, string> = {
  CASTING: 'Đúc',
  FILING: 'Nguội',
  STONE_SETTING: 'Vào đá',
  ENGRAVING: 'Khắc',
  POLISHING: 'Đánh bóng',
  PLATING: 'Xi',
}

export const LOSS_METAL_LABEL: Record<LossMetal, string> = { SILVER: 'Bạc', GOLD: 'Vàng', COPPER: 'Đồng' }

/** Tên cột TL giao theo kim loại — bạc và vàng tính riêng. */
export const lossInHeader = (metal: LossMetal) => `Tổng trọng lượng nguyên liệu ${LOSS_METAL_LABEL[metal].toLowerCase()} được giao`

/** Các vế theo cột tab BÁO CÁO: giao = hàng trả + BTP thu hồi + NVL thu hồi (+ mạt) + hao hụt. Số gram dạng chuỗi. */
export type LossSums = {
  tickets: number
  qty: number
  inGram: string
  productGram: string
  btpGram: string
  nvlGram: string
  returnedGram: string
  lossGram: string
  /** % hao trên TL hàng trả đạt (dòng tổng: đã trừ mạt). */
  lossPercent: string | null
  limitPercent: string | null
  /** Gram thợ được hao = TL hàng đạt × mức cho phép; chưa đặt mức thì null. */
  allowedGram: string | null
}

export type LossWorkerRow = LossSums & {
  /** Thứ Hai của tuần. */
  week: string
  workerKey: string
  workerUserId: string | null
  workerName: string
  /** Mạt vụn thợ trả cuối tuần — chỉ trừ ở dòng tổng của thợ. null khi đang lọc theo khâu (mạt không chia theo khâu). */
  scrapGram: string | null
  /** Mạt phải trả = TL thợ giữ − được hao (không âm). */
  dueGram: string | null
  /** Mạt đã trả − phải trả: âm = hao vượt mức, dương = trả dư. */
  balanceGram: string | null
  stages: (LossSums & { stage: LossStage })[]
}

export type LossItem = {
  week: string
  workerKey: string
  stage: LossStage
  ticketCode: string
  attempt: number
  confirmedAt: string
  qty: number
  inGram: string
  productGram: string
  btpGram: string
  nvlGram: string
  lossGram: string
  lossPercent: string | null
  allowedGram: string | null
}

export type ScrapReturn = {
  id: string
  week: string
  workerKey: string
  workerName: string
  weightGram: string
  note: string | null
  receivedAt: string
  receivedByName: string
}

export type WeeklyLossReport = {
  weeks: { start: string; end: string }[]
  metal: LossMetal
  /** QC đã nhận lại nhưng thủ kho chưa xác nhận — chưa tính vào tuần nào. */
  pendingCount: number
  limits: { stage: LossStage; percent: string | null }[]
  workers: LossWorkerRow[]
  items: LossItem[]
  scrapReturns: ScrapReturn[]
}

/** `from` / `to`: ngày bất kỳ trong tuần đầu / tuần cuối (YYYY-MM-DD). */
export function getWeeklyLossApi(params: { from: string; to: string; metal: LossMetal }) {
  const query = new URLSearchParams(params)
  return apiFetch<WeeklyLossReport>(`${BASE}/weekly?${query.toString()}`)
}

/** Sản lượng + hao hụt bạc của thợ trong tháng, mỗi thợ × khâu một dòng. Khâu không cân thì hao null. */
export type WorkerOutput = {
  month: string
  rows: {
    workerKey: string
    workerName: string
    stage: LossStage
    qty: number
    orderIds: string[]
    lossGram: string | null
    productGram: string
    lossPercent: string | null
    limitPercent: string | null
  }[]
}

/** `month` dạng YYYY-MM. */
export function getWorkerOutputApi(month: string) {
  return apiFetch<WorkerOutput>(`${BASE}/worker-output?${new URLSearchParams({ month }).toString()}`)
}

/**
 * Từng lượt của tháng: `outputs` cộng ra sản lượng (lúc QC nhận lại), `losses` cộng ra hao hụt (lúc thủ
 * kho xác nhận) — hai mốc khác nhau nên không ghép dòng.
 */
export type WorkerOutputDetail = {
  month: string
  outputs: {
    workerKey: string
    workerName: string
    stage: LossStage
    orderId: string
    code: string
    isTicket: boolean
    orderCode: string | null
    productName: string
    qty: number
    day: string
  }[]
  losses: {
    workerKey: string
    workerName: string
    stage: LossStage
    /** Mã phiếu thợ, khâu Đúc thì mã phiếu đúc. */
    code: string
    day: string
    qty: number
    inGram: string
    productGram: string
    lossGram: string
  }[]
}

export function getWorkerOutputDetailApi(month: string) {
  return apiFetch<WorkerOutputDetail>(`${BASE}/worker-output/detail?${new URLSearchParams({ month }).toString()}`)
}

type OrderWeights = {
  /** SL đạt QC nhận lại trong tháng. */
  qty: number
  /** Các số gram null khi trong tháng chưa có lượt nào thủ kho chốt cân. */
  inGram: string | null
  productGram: string | null
  returnedGram: string | null
  lossGram: string | null
  /** % hao trên TL hàng đạt. */
  lossPercent: string | null
  /** Có lượt QC đã nhận lại mà thủ kho chưa xác nhận. */
  waiting: boolean
}

/** Đơn từng thợ làm trong tháng: mỗi thợ × khâu × đơn hàng (× kim loại) một dòng, không có khâu Đúc. */
export type WorkerOrders = {
  month: string
  rows: (OrderWeights & {
    workerKey: string
    workerName: string
    stage: StageCode
    metal: LossMetal
    /** Mã DH…, đơn không có thì mã lệnh. */
    orderCode: string
    productNames: string[]
    limitPercent: string | null
    /** Các ngày QC nhận lại (YYYY-MM-DD); trống khi QC nhận từ tháng trước, tháng này mới chốt hao. */
    days: string[]
    tickets: (OrderWeights & { code: string; days: string[] })[]
  })[]
}

/** `month` dạng YYYY-MM. */
export function getWorkerOrdersApi(month: string) {
  return apiFetch<WorkerOrders>(`${BASE}/worker-orders?${new URLSearchParams({ month }).toString()}`)
}

export type LossLimit = {
  stage: LossStage
  metal: LossMetal
  percent: string | null
  updatedByName: string | null
  updatedAt: string | null
}

export function getLossLimitsApi() {
  return apiFetch<LossLimit[]>(`${BASE}/limits`)
}

export function updateLossLimitsApi(limits: { stage: LossStage; metal: LossMetal; percent: number | null }[]) {
  return apiFetch<LossLimit[]>(`${BASE}/limits`, { method: 'PUT', body: JSON.stringify({ limits }) })
}

export type ScrapWorker = { id: string; fullName: string; username: string; workerStages: StageCode[] }

export function getScrapWorkersApi() {
  return apiFetch<ScrapWorker[]>(`${BASE}/workers`)
}

export function createScrapReturnApi(payload: {
  craftsmanUserId: string
  week: string
  metal: LossMetal
  /** Bắt buộc với mạt vàng — mỗi tuổi một mã NVL thu hồi. */
  goldType?: OrderMetalType
  weightGram: number
  note?: string
}) {
  return apiFetch<{ id: string }>(`${BASE}/scrap-returns`, { method: 'POST', body: JSON.stringify(payload) })
}

export function deleteScrapReturnApi(id: string) {
  return apiFetch<{ ok: true }>(`${BASE}/scrap-returns/${id}`, { method: 'DELETE' })
}
