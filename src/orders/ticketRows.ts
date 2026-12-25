import type { ProductionOrderDetail, ProductionStatus, StageCode, StageEntry, SubTicket } from '../api/productionOrders'
import { formatCt, formatQty, gramToCt } from '../api/inventory'
import {
  formatDateShort,
  silverLossLevel,
  STAGE_LABEL,
  STAGES,
  STATUS_META,
  type SilverLossLevel,
} from './catalog'

/** Màu nền dòng giống mẫu Excel "Phiếu sản xuất". */
export type TicketRowTone = 'handover' | 'craftsman' | 'kcs'

export type TicketRow = {
  key: string
  /** Nhãn cột đầu. */
  label: string
  /** Chú thích nghiêng sau nhãn, vd "(t - chỉ)". */
  hint?: string
  tone?: TicketRowTone
  /** Ô số (trọng lượng) — canh phải. */
  numeric?: boolean
  value: (entry: StageEntry) => string
  /** Mức cảnh báo của ô, tô màu theo [SILVER_LOSS_TONE](./catalog.ts). */
  warnLevel?: (entry: StageEntry) => SilverLossLevel | null
  /** Chia đôi ô theo chiều dọc (vd S925 trên / BTP dưới) — có thì vẽ các phần thay cho `value`. */
  parts?: Array<{ label: string; value: (entry: StageEntry) => string }>
}

export const TICKET_TONE_BG: Record<TicketRowTone, string> = {
  handover: '#dcf0fb',
  craftsman: '#fbeed8',
  kcs: '#dcf0fb',
}

export const TICKET_HEADER_BG = '#fff34d'

const weight = (value: string | null) => (value != null ? formatQty(value) : '')
/** TL đá: lưu g, in theo ct. */
const carat = (value: string | null) => (value != null ? formatQty(gramToCt(value)) : '')

/** Các dòng NVL đã xuất vào khâu, vd "00001 2 chiếc (1.000 g)" — đá ghi TL theo ct. */
function issuedText(entry: StageEntry, atHandover: boolean) {
  return (entry.issuedLines ?? [])
    .filter((line) => line.atHandover === atHandover)
    .map(
      (line) =>
        `${line.sku || line.name} ${formatQty(line.qty ?? '0')} ${line.unit}` +
        (line.weight
          ? ` (${line.kind === 'STONE' ? formatCt(line.weight) : `${formatQty(line.weight)} g`})`
          : '') +
        (line.stoneCount && line.unit !== 'viên' ? ` · ${line.stoneCount} viên` : ''),
    )
    .join('; ')
}

/**
 * Các dòng của bảng "Quá trình sản xuất" — trang chi tiết và phiếu in cùng vẽ từ danh sách
 * này nên phiếu giấy và hệ thống luôn giống nhau từng ô.
 */
export const TICKET_ROWS: TicketRow[] = [
  { key: 'handedBy', label: 'Người giao', tone: 'handover', value: (e) => e.handedByName },
  { key: 'handedAt', label: 'Thời gian giao', value: (e) => formatDateShort(e.handedAt, '') },
  {
    key: 'handedQty',
    label: 'Số lượng giao',
    numeric: true,
    value: (e) => (e.handedQty != null ? String(e.handedQty) : ''),
  },
  {
    key: 'handedSilver',
    label: 'Trọng lượng giao (bạc)',
    hint: '(gram)',
    numeric: true,
    value: (e) => weight(e.handedSilverWeight),
  },
  {
    key: 'issuedAtHandover',
    label: 'NVL xuất lúc giao',
    value: (e) => issuedText(e, true),
  },
  {
    key: 'issuedExtra',
    label: 'NVL thợ xin thêm',
    value: (e) => issuedText(e, false),
  },
  {
    key: 'silverIn',
    label: 'Bạc vào khâu',
    hint: '(giao + xuất thêm)',
    numeric: true,
    value: (e) => weight(e.silverIn),
  },
  {
    key: 'handedStoneCount',
    label: 'Số viên đá giao',
    numeric: true,
    value: (e) => (e.handedStoneCount != null ? String(e.handedStoneCount) : ''),
  },
  {
    key: 'handedStoneWeight',
    label: 'Trọng lượng đá giao',
    hint: '(ct)',
    numeric: true,
    value: (e) => carat(e.handedStoneWeight),
  },
  {
    key: 'issuedStones',
    label: 'Đá đã xuất',
    hint: '(viên)',
    numeric: true,
    value: (e) => (e.issuedStoneCount ? String(e.issuedStoneCount) : ''),
  },
  {
    key: 'stoneCount',
    label: 'Số viên đá gắn',
    numeric: true,
    value: (e) => (e.stoneCount != null ? String(e.stoneCount) : ''),
  },
  {
    key: 'stoneWeight',
    label: 'Trọng lượng đá gắn',
    hint: '(ct)',
    numeric: true,
    value: (e) => carat(e.stoneWeight),
  },
  {
    key: 'returnedStoneCount',
    label: 'Số viên đá trả lại',
    numeric: true,
    value: (e) => (e.returnedStoneCount != null ? String(e.returnedStoneCount) : ''),
  },
  { key: 'craftsman', label: 'Người chế tác (Thợ)', tone: 'craftsman', value: (e) => e.craftsmanName },
  { key: 'kcs', label: 'Người QC', tone: 'kcs', value: (e) => e.returnedByName ?? '' },
  { key: 'returnedAt', label: 'Thời gian nhận lại', value: (e) => formatDateShort(e.returnedAt, '') },
  {
    key: 'returnedQty',
    label: 'Số lượng sản phẩm đạt',
    numeric: true,
    value: (e) => (e.returnedAt && e.returnedQty != null ? String(e.returnedQty) : ''),
  },
  {
    key: 'returnedWeight',
    label: 'Trọng lượng sản phẩm đạt',
    hint: '(t - chỉ)',
    numeric: true,
    value: (e) => (e.returnedAt ? weight(e.returnedSilverWeight) : ''),
  },
  { key: 'btp', label: 'BTP Thu hồi sau nguội', numeric: true, value: (e) => weight(e.btpRecoveredWeight) },
  { key: 'silverRecovered', label: 'Bạc S925 Thu hồi sau nguội', numeric: true, value: (e) => weight(e.silverRecoveredWeight) },
  {
    key: 'qtyLoss',
    label: 'Hao hụt số lượng',
    numeric: true,
    value: (e) => {
      if (!e.returnedAt || e.handedQty == null || e.returnedQty == null) return ''
      const lost = e.handedQty - e.returnedQty
      const percent = e.handedQty > 0 ? ((lost / e.handedQty) * 100).toFixed(2) : null
      return `${lost}${percent != null ? ` (${formatQty(percent)}%)` : ''}`
    },
  },
  {
    key: 'silverLoss',
    label: 'Hao hụt bạc',
    numeric: true,
    warnLevel: (e) => (e.returnedAt ? silverLossLevel(e.silverLossPercent) : null),
    value: (e) =>
      e.silverLoss != null
        ? `${formatQty(e.silverLoss)}${e.silverLossPercent != null ? ` (${formatQty(e.silverLossPercent)}%)` : ''}`
        : '',
  },
  {
    key: 'stoneLoss',
    label: 'Hao hụt đá',
    hint: '(viên)',
    numeric: true,
    value: (e) =>
      e.stoneLoss != null
        ? `${e.stoneLoss}${e.stoneLossPercent != null ? ` (${formatQty(e.stoneLossPercent)}%)` : ''}`
        : '',
  },
]

/** Phiếu in bỏ dòng NVL xuất / bạc vào khâu / hao hụt số lượng, đá chỉ giữ hai dòng TL (giao, gắn). */
const PRINT_HIDDEN_ROWS = new Set([
  'issuedAtHandover',
  'issuedExtra',
  'silverIn',
  'handedStoneCount',
  'issuedStones',
  'stoneCount',
  'returnedStoneCount',
  'qtyLoss',
  'stoneLoss',
])

/** Tổng TL (g) các dòng bạc đã xuất vào khâu, tách theo kho: BTP hay bạc S925. */
function issuedMetal(entry: StageEntry, btp: boolean) {
  return (entry.issuedLines ?? [])
    .filter((line) => line.kind === 'METAL' && Boolean(line.btp) === btp && line.weight)
    .reduce((total, line) => total + Number(line.weight), 0)
}

/** S925: bạc xuất vào khâu (lúc giao + thợ xin thêm). */
const handedS925 = (entry: StageEntry) => issuedMetal(entry, false)
/** BTP: hàng nhận từ khâu trước + BTP xuất từ kho. */
const handedBtp = (entry: StageEntry) => Number(entry.handedSilverWeight ?? 0) + issuedMetal(entry, true)

const grams = (value: number) => (value ? formatQty(String(round4(value))) : '')

/** Trọng lượng giao trên phiếu in: một dòng, mỗi ô chia đôi — S925 trên, BTP dưới. */
const PRINT_HANDED_ROW: TicketRow = {
  key: 'handedSilver',
  label: 'Trọng lượng giao',
  hint: '(gram)',
  numeric: true,
  value: (e) => grams(handedS925(e) + handedBtp(e)),
  parts: [
    { label: 'S925', value: (e) => grams(handedS925(e)) },
    { label: 'BTP', value: (e) => grams(handedBtp(e)) },
  ],
}

export const PRINT_TICKET_ROWS = TICKET_ROWS.filter((row) => !PRINT_HIDDEN_ROWS.has(row.key)).map((row) =>
  row.key === 'handedSilver' ? PRINT_HANDED_ROW : row,
)

export type StageColumn = {
  /** Thứ bảng khâu vẽ: lần gần nhất, hoặc số cộng của các phiếu con. */
  entry: StageEntry | undefined
  /** Các lần giao đang hiện trong cột — phần còn lại là lịch sử làm lại. */
  entries: StageEntry[]
  /** Cột cộng từ phiếu con: bao nhiêu phiếu đã được QC nhận lại. */
  tickets: { done: number; total: number } | null
}

/**
 * Cột khâu trên phiếu. Có `subTicketId` thì chỉ lấy khâu của phiếu con đó. Không có thì là phiếu
 * mẹ: khâu đã giao theo phiếu con được cộng lại thành một cột; khâu giao cho cả đơn (trước khi
 * chia phiếu) giữ nguyên.
 */
export function stageColumns(stages: StageEntry[], subTicketId?: string): Record<StageCode, StageColumn> {
  const scoped = subTicketId ? stages.filter((entry) => entry.subTicketId === subTicketId) : stages
  const result = {} as Record<StageCode, StageColumn>
  for (const stage of STAGES) {
    const own = scoped.filter((entry) => entry.stage === stage)
    const orderLevel = latest(own.filter((entry) => !entry.subTicketId))
    const perTicket = new Map<string, StageEntry>()
    for (const entry of own) {
      if (!entry.subTicketId) continue
      const current = perTicket.get(entry.subTicketId)
      if (!current || entry.attempt > current.attempt) perTicket.set(entry.subTicketId, entry)
    }
    const ticketEntries = Array.from(perTicket.values()).sort(
      (a, b) => (a.subTicketNo ?? 0) - (b.subTicketNo ?? 0),
    )
    const newest = ticketEntries.reduce<string>((max, entry) => (entry.handedAt > max ? entry.handedAt : max), '')
    if (ticketEntries.length === 0 || (orderLevel && orderLevel.handedAt > newest)) {
      result[stage] = { entry: orderLevel, entries: orderLevel ? [orderLevel] : [], tickets: null }
    } else if (subTicketId) {
      result[stage] = { entry: ticketEntries[0], entries: ticketEntries, tickets: null }
    } else {
      result[stage] = {
        entry: aggregateEntries(stage, ticketEntries),
        entries: ticketEntries,
        tickets: {
          done: ticketEntries.filter((entry) => entry.returnedAt).length,
          total: ticketEntries.length,
        },
      }
    }
  }
  return result
}

function latest(entries: StageEntry[]) {
  return entries.reduce<StageEntry | undefined>(
    (best, entry) => (!best || entry.attempt > best.attempt ? entry : best),
    undefined,
  )
}

/**
 * Cộng các phiếu con của một khâu thành một cột cho phiếu mẹ. Số nhận lại / thu hồi / hao hụt
 * chỉ hiện khi mọi phiếu con đã được QC nhận lại, tránh đọc nhầm số dở dang là số cả đơn.
 */
function aggregateEntries(stage: StageCode, entries: StageEntry[]): StageEntry {
  const done = entries.every((entry) => entry.returnedAt)
  const names = (pick: (entry: StageEntry) => string | null) =>
    Array.from(new Set(entries.map(pick).filter((name): name is string => Boolean(name)))).join(', ')
  const handedSilver = sumWeights(entries.map((entry) => entry.handedSilverWeight))
  const issuedMetal = sumWeights(entries.map((entry) => entry.issuedMetalWeight))
  const silverIn = sumWeights(entries.map((entry) => entry.silverIn))
  const stone = sumWeights(entries.map((entry) => entry.stoneWeight))
  // Khắc (và Đánh bóng trước 2026-10-23) QC chỉ chụp ảnh, không cân — thiếu một phiếu là không có tổng đúng.
  const weighed = entries.every((entry) => entry.returnedSilverWeight != null)
  const returnedSilver = weighed ? sumWeights(entries.map((entry) => entry.returnedSilverWeight)) : null
  const btp = sumWeights(entries.map((entry) => entry.btpRecoveredWeight))
  const silverRecovered = sumWeights(entries.map((entry) => entry.silverRecoveredWeight))
  const handedQty = sumCounts(entries.map((entry) => entry.handedQty))
  // Hao hụt cột cộng = tổng hao hụt từng phiếu (BE đã tính đủ đá gắn, BTP / bạc / S999 thu hồi).
  // Thiếu hao hụt ở một phiếu (chưa cân) thì để trống, tránh lấy TL giao cả đơn trừ TL đạt một phần.
  const loss =
    done && entries.every((entry) => entry.silverLoss != null)
      ? round4(entries.reduce((total, entry) => total + Number(entry.silverLoss), 0))
      : null
  const lossPercent =
    loss != null && silverIn != null && Number(silverIn) > 0 ? ((loss / Number(silverIn)) * 100).toFixed(2) : null
  const stonesIn = sumCounts(entries.map((entry) => entry.stonesIn))
  const stoneLoss = done ? sumCounts(entries.map((entry) => entry.stoneLoss)) : null
  const handedAt = entries.reduce((min, entry) => (entry.handedAt < min ? entry.handedAt : min), entries[0].handedAt)
  const returnedAt = done
    ? entries.reduce((max, entry) => ((entry.returnedAt ?? '') > max ? (entry.returnedAt ?? '') : max), '')
    : null

  return {
    id: `sum-${stage}`,
    subTicketId: null,
    subTicketNo: null,
    stage,
    attempt: Math.max(...entries.map((entry) => entry.attempt)),
    handedByName: names((entry) => entry.handedByName),
    handedAt,
    handedQty,
    handedSilverWeight: handedSilver,
    handedStoneCount: sumCounts(entries.map((entry) => entry.handedStoneCount)),
    handedStoneWeight: sumWeights(entries.map((entry) => entry.handedStoneWeight)),
    issuedMetalWeight: issuedMetal,
    issuedStoneCount: entries.reduce((total, entry) => total + entry.issuedStoneCount, 0),
    issuedStoneWeight: sumWeights(entries.map((entry) => entry.issuedStoneWeight)),
    issuedLines: entries.flatMap((entry) => entry.issuedLines ?? []),
    pendingRequestCount: entries.reduce((total, entry) => total + entry.pendingRequestCount, 0),
    silverIn,
    stoneCount: sumCounts(entries.map((entry) => entry.stoneCount)),
    stoneWeight: stone,
    craftsmanUserId: null,
    craftsmanName: names((entry) => entry.craftsmanName),
    // Cột cộng không phải một lần nộp thật của ai — để trống thay vì gộp mốc thời gian.
    submittedAt: null,
    submittedByName: null,
    returnedByName: names((entry) => entry.returnedByName) || null,
    returnedAt,
    returnedQty: done ? sumCounts(entries.map((entry) => entry.returnedQty)) : null,
    returnedSilverWeight: done ? returnedSilver : null,
    btpRecoveredWeight: done ? btp : null,
    silverRecoveredWeight: done ? silverRecovered : null,
    defectQty: done ? sumCounts(entries.map((entry) => entry.defectQty)) : null,
    scrapS999Weight: done ? sumWeights(entries.map((entry) => entry.scrapS999Weight)) : null,
    scrapRecoveredWeight: done ? sumWeights(entries.map((entry) => entry.scrapRecoveredWeight)) : null,
    copperRecoveredWeight: done ? sumWeights(entries.map((entry) => entry.copperRecoveredWeight ?? null)) : null,
    confirmedAt: null,
    confirmedByName: null,
    kcsRevisionCount: 0,
    outputMaterialId: null,
    defectReportedAt: null,
    defectReportedByName: null,
    defectNote: null,
    returnedStoneCount: done ? sumCounts(entries.map((entry) => entry.returnedStoneCount)) : null,
    stoneLines: [],
    stoneReturnedEarlyWeight: null,
    stoneReturnedEarlyCount: null,
    silverLoss: loss != null ? String(loss) : null,
    silverLossPercent: lossPercent,
    stonesIn,
    stoneLoss,
    stoneLossPercent:
      stoneLoss != null && stonesIn ? ((stoneLoss / stonesIn) * 100).toFixed(2) : null,
    laborCost: sumWeights(entries.map((entry) => entry.laborCost)),
    note: null,
  }
}

function round4(value: number) {
  return Math.round(value * 10000) / 10000
}

function sumWeights(values: Array<string | null>) {
  const present = values.filter((value): value is string => value != null)
  if (present.length === 0) return null
  return String(round4(present.reduce((total, value) => total + Number(value), 0)))
}

function sumCounts(values: Array<number | null>) {
  const present = values.filter((value): value is number => value != null)
  return present.length ? present.reduce((total, value) => total + value, 0) : null
}

/**
 * Hai cột cuối phiếu — phiếu kết thúc ở một trong hai: hàng lỗi (kèm lý do) hoặc hàng đạt
 * và vào kho thành phẩm. Không phải khâu giao thợ nên mỗi cột chỉ là một ô gộp hết các dòng.
 */
export type TicketOutcome = 'DEFECT' | 'FINISH'

export const TICKET_OUTCOMES: TicketOutcome[] = ['DEFECT', 'FINISH']

export const TICKET_OUTCOME_LABEL: Record<TicketOutcome, string> = {
  DEFECT: 'Lỗi',
  FINISH: 'Hoàn thiện',
}

/**
 * Nội dung ô kết cục, mỗi phần tử một dòng. Rỗng = chưa xảy ra.
 * Có `ticket` thì đọc kết cục của riêng phiếu con đó; không thì đọc kết cục cả đơn.
 */
export function outcomeLines(
  order: ProductionOrderDetail,
  outcome: TicketOutcome,
  ticket?: SubTicket,
): string[] {
  if (ticket) {
    const partial = outcome === 'DEFECT' ? partialDefectLines(order, ticket.id) : []
    if (ticket.outcome !== outcome) return partial
    const closed = [
      outcome === 'DEFECT' && ticket.outcomeStage ? `Khâu ${STAGE_LABEL[ticket.outcomeStage]}` : '',
      formatDateShort(ticket.outcomeAt, ''),
      ticket.outcomeByName ?? '',
      outcome === 'FINISH' && ticket.outcomeQty != null ? finishedStockLine(order, ticket.outcomeQty) : '',
      ticket.outcomeNote && !coversStage(partial, ticket.outcomeStage) ? `Lý do: ${ticket.outcomeNote}` : '',
    ].filter(Boolean)
    return partial.length ? [...partial, '', ...closed] : closed
  }

  if (outcome === 'FINISH') {
    const goods = order.finishedGoods
    if (!goods) return []
    return [
      formatDateShort(goods.receivedAt),
      goods.receivedByName,
      goods.pendingQty > 0 ? `Chờ vào kho thành phẩm: ${goods.pendingQty}` : `Đã vào kho thành phẩm: ${goods.qty}`,
    ]
  }

  // Tổng hợp hàng lỗi QC đã tách trên phiếu mẹ và mọi phiếu con.
  const partial = [
    ...partialDefectLines(order, null),
    ...order.subTickets.flatMap((item) =>
      partialDefectLines(order, item.id).map((line) => (line.startsWith('Lý do:') ? line : `${item.code} · ${line}`)),
    ),
  ]
  // Lần ghi lỗi gần nhất — giữ lại cả khi đơn đã được làm lại, để phiếu còn dấu vết lỗi.
  const log = order.statusLogs.find((item) => ['DEFECT', 'FILING_DEFECT', 'STONE_DEFECT'].includes(item.toStatus))
  if (!log) return partial
  const logStage = log.fromStatus ? STATUS_STAGE[log.fromStatus] : undefined
  return [
    ...partial,
    ...(partial.length ? [''] : []),
    log.fromStatus ? `Khâu ${logStage ? STAGE_LABEL[logStage] : STATUS_META[log.fromStatus].label}` : '',
    formatDateShort(log.changedAt),
    log.changedBy ?? '',
    log.note && !coversStage(partial, logStage) ? `Lý do: ${log.note}` : '',
  ].filter(Boolean)
}

/** Trạng thái đơn → khâu, để ô Lỗi ghi "Khâu Nguội" thay vì "Khâu Đang nguội". */
const STATUS_STAGE: Partial<Record<ProductionStatus, StageCode>> = {
  WAIT_FILING: 'FILING',
  FILING: 'FILING',
  FILING_DEFECT: 'FILING',
  WAIT_STONE: 'STONE_SETTING',
  STONE_SETTING: 'STONE_SETTING',
  STONE_DEFECT: 'STONE_SETTING',
  WAIT_ENGRAVING: 'ENGRAVING',
  ENGRAVING: 'ENGRAVING',
  WAIT_POLISHING: 'POLISHING',
  POLISHING: 'POLISHING',
  WAIT_PLATING: 'PLATING',
  PLATING: 'PLATING',
  PLATED: 'PLATING',
}

/**
 * Dòng QC tách lỗi đã ghi số lỗi + lý do của khâu này chưa — có rồi thì lý do lúc chốt / nhật ký
 * (hệ thống tự viết lại cùng nội dung) không cần lặp.
 */
function coversStage(partial: string[], stage: StageCode | null | undefined) {
  if (!stage) return false
  const label = STAGE_LABEL[stage]
  return partial.some((line) => line.startsWith(`${label}: `) || line.includes(` · ${label}: `))
}

/**
 * Phiếu con hoàn thiện: kho thành phẩm nhận theo cả đơn chứ không theo từng phiếu, nên chỉ ghi
 * "Đã vào kho" khi kho đã nhận hết phần hoàn thiện của đơn.
 */
function finishedStockLine(order: ProductionOrderDetail, qty: number) {
  const goods = order.finishedGoods
  return goods && goods.pendingQty === 0 ? `Đã vào kho thành phẩm: ${qty}` : `Chờ vào kho thành phẩm: ${qty}`
}

/**
 * Hàng lỗi một phần QC tách ra ở Nguội / Vào đá: phiếu vẫn đi tiếp với hàng đạt, phần lỗi
 * về kho NVL (sau khi thủ kho xác nhận) và có thể làm phiếu bù — ghi lại ở cột Lỗi.
 */
function partialDefectLines(order: ProductionOrderDetail, ticketId: string | null): string[] {
  return order.stages
    .filter((entry) => entry.subTicketId === ticketId && entry.returnedAt && (entry.defectQty ?? 0) > 0)
    .flatMap((entry) => {
      const rework = order.reworks?.find((item) => item.entryId === entry.id)
      const head = [
        `${STAGE_LABEL[entry.stage]}: ${entry.defectQty} sp lỗi`,
        entry.btpRecoveredWeight ? `${formatQty(entry.btpRecoveredWeight)} g` : '',
        entry.confirmedAt ? '' : 'chờ thủ kho',
        rework ? `phiếu bù ${rework.orderCode ?? rework.code}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      // Lý do QC ghi lúc nhận lại; không có thì lấy lý do lúc báo lỗi khâu.
      const reason = entry.defectReason?.trim() || entry.defectNote?.trim()
      return reason ? [head, `Lý do: ${reason}`] : [head]
    })
}
