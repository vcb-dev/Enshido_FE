import type { OverviewTicket } from '../api/productionOrders'
import { OVERDUE_BANDS, daysLate, matchTicket } from './overviewMetrics'

/** Con số / biểu đồ trên màn Tổng quan bấm vào thì mở ngăn chi tiết loại nào. */
export const OVERVIEW_DRILL_KINDS = [
  'tickets',
  'debts',
  'shipments',
  'qc',
  'defects',
  'finished',
  'repairs',
  'silver',
  'stones',
  'keeper',
  'performance',
  'output',
  'broken',
] as const
export type OverviewDrillKind = (typeof OVERVIEW_DRILL_KINDS)[number]

/** Ngăn chi tiết của màn Kế toán. */
export const ACCOUNTING_DRILL_KINDS = ['income', 'expense', 'sales', 'stock', 'moves', 'scrap'] as const
export type AccountingDrillKind = (typeof ACCOUNTING_DRILL_KINDS)[number]

const DRILL_KINDS = [...OVERVIEW_DRILL_KINDS, ...ACCOUNTING_DRILL_KINDS] as const
export type DrillKind = (typeof DRILL_KINDS)[number]

const DRILL_KEYS = [
  /** Khoảng ngày của số vừa bấm; `pfrom` / `pto` là khoảng tương ứng ở kỳ trước. */
  'from',
  'to',
  'pfrom',
  'pto',
  /** '1' = đang xem kỳ trước. */
  'prev',
  /** Nút lọc đang chọn trong ngăn. */
  'show',
  'stage',
  'status',
  'type',
  'worker',
  'month',
  /** Phiếu trễ hạn: 'overdue' | 'overdue7'. */
  'late',
  /** Bộ lọc mang theo từ tab Đơn hàng xuất. */
  'customer',
  'q',
] as const
type DrillKey = (typeof DRILL_KEYS)[number]

export type DrillSpec = { kind: DrillKind } & Partial<Record<DrillKey, string>>

/** Tên tham số URL giữ ngăn đang mở — tải lại trang hay bấm Back vẫn về đúng danh sách. */
export const DRILL_PARAM = 'drill'

export function encodeDrill(spec: DrillSpec) {
  return new URLSearchParams(
    Object.entries(spec).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString()
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const KEY_FORMAT: Partial<Record<DrillKey, RegExp>> = {
  from: DAY,
  to: DAY,
  pfrom: DAY,
  pto: DAY,
  month: /^\d{4}-\d{2}$/,
}

/** Đọc lại từ URL; loại lạ hoặc chuỗi hỏng thì coi như không mở ngăn nào. */
export function parseDrill(value: string | null): DrillSpec | null {
  if (!value) return null
  const params = new URLSearchParams(value)
  const kind = DRILL_KINDS.find((item) => item === params.get('kind'))
  if (!kind) return null
  const spec: DrillSpec = { kind }
  for (const key of DRILL_KEYS) {
    const item = params.get(key)
    if (!item) continue
    const format = KEY_FORMAT[key]
    if (format && !format.test(item)) return null
    spec[key] = item
  }
  return spec
}

/** Khoảng ngày một mốc biểu đồ kèm mốc cùng vị trí của kỳ trước. */
export function bucketRange(bucket: {
  start: string
  end: string
  previousStart: string | null
  previousEnd: string | null
}) {
  return {
    from: bucket.start,
    to: bucket.end,
    pfrom: bucket.previousStart ?? undefined,
    pto: bucket.previousEnd ?? undefined,
  }
}

/** Khoảng ngày đang xem trong ngăn: kỳ này hoặc kỳ trước. */
export function activeRange(spec: DrillSpec) {
  const previous = spec.prev === '1' && spec.pfrom && spec.pto
  return previous ? { from: spec.pfrom!, to: spec.pto! } : { from: spec.from ?? '', to: spec.to ?? '' }
}

/** Khâu trên dòng chảy: ô Đúc gồm cả Cắt cây (như `flowStages`). */
const inFlowStage = (ticket: OverviewTicket, stage: string) =>
  ticket.stage === stage || (stage === 'CASTING' && ticket.stage === 'CUT')

/** Phiếu đứng sau một số trên Tổng quan, chưa áp nút lọc trong ngăn. */
export function drillTickets(tickets: readonly OverviewTicket[], spec: DrillSpec, today: string) {
  return tickets.filter((ticket) => {
    if (spec.stage && !inFlowStage(ticket, spec.stage)) return false
    if (spec.late === 'overdue') return ticket.overdue
    if (spec.late === 'overdue7') return matchTicket(ticket, 'overdue7', today, 0)
    return true
  })
}

/** Phiếu nằm ở khâu thợ (Nguội → Xi) — số "phiếu công đoạn đang mở". */
const WORKER_STAGES = ['FILING', 'STONE_SETTING', 'ENGRAVING', 'POLISHING', 'PLATING']

/** Nút lọc trong ngăn phiếu: phiếu trễ chia theo số ngày, còn lại chia chờ / đang làm. */
export function ticketFilters(spec: DrillSpec, today: string) {
  type Filter = { value: string; label: string; match: (ticket: OverviewTicket) => boolean }
  const all: Filter = { value: 'all', label: 'Tất cả', match: () => true }
  if (spec.late === 'overdue7') return [all]
  if (spec.late === 'overdue') {
    return [
      all,
      ...OVERDUE_BANDS.map((band): Filter => ({
        value: band.key,
        label: band.label,
        match: (ticket) => {
          const late = ticket.dueDate ? daysLate(ticket.dueDate, today) : 0
          return late >= band.min && late <= band.max
        },
      })),
    ]
  }
  return [
    all,
    ...(spec.stage
      ? []
      : [
          {
            value: 'worker',
            label: 'Phiếu công đoạn',
            match: (ticket: OverviewTicket) => WORKER_STAGES.includes(ticket.stage),
          },
        ]),
    { value: 'waiting', label: 'Chờ xử lý', match: (ticket: OverviewTicket) => !ticket.working },
    { value: 'working', label: 'Đang làm', match: (ticket: OverviewTicket) => ticket.working },
  ]
}

/** Bỏ dấu + chữ thường để gõ "nhan" ra "Nhẫn". */
export function foldText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
}
