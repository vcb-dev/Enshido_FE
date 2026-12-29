import { LOSS_METAL_LABEL, LOSS_STAGE_LABEL, type LossMetal, type WorkerOrders } from '../api/lossReports'
import type { StageCode } from '../api/productionOrders'
import { isOver } from './lossReport'
import type { XlsxCell, XlsxSheet } from './xlsx'

export type WorkerOrderRow = WorkerOrders['rows'][number]

/** Các khâu lọc được, theo luồng. Đúc cân cả cây thông nên không chia được hao cho từng đơn. */
export const ORDER_STAGES: StageCode[] = ['FILING', 'STONE_SETTING', 'ENGRAVING', 'POLISHING', 'PLATING']

export type WorkerOrderFilter = { stage: string; worker: string; search: string }

/** Bỏ dấu + chữ thường để tìm "nhan" ra "Nhẫn". */
const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()

export function filterWorkerOrders(rows: readonly WorkerOrderRow[], { stage, worker, search }: WorkerOrderFilter) {
  const keyword = fold(search.trim())
  return rows.filter((row) => {
    if (stage && row.stage !== stage) return false
    if (worker && row.workerKey !== worker) return false
    if (!keyword) return true
    return fold(
      [row.orderCode, row.workerName, ...row.productNames, ...row.tickets.map((ticket) => ticket.code)].join(' '),
    ).includes(keyword)
  })
}

/**
 * Dòng tổng của các dòng đang hiện. Không cộng lẫn gram bạc với vàng / đồng: có nhiều kim loại thì gram
 * chỉ cộng đơn bạc (`mixed`), SL vẫn cộng hết. Chưa dòng nào chốt cân thì gram null.
 */
export function summarizeWorkerOrders(rows: readonly WorkerOrderRow[]) {
  const metals = new Set(rows.map((row) => row.metal))
  const mixed = metals.size > 1
  const metal: LossMetal = metals.size === 1 ? [...metals][0] : 'SILVER'
  const weighed = rows.filter((row) => row.metal === metal && row.lossGram != null)
  const gram = (pick: (row: WorkerOrderRow) => string | null) =>
    weighed.length ? Math.round(weighed.reduce((sum, row) => sum + Number(pick(row) ?? 0), 0) * 10_000) / 10_000 : null
  const productGram = gram((row) => row.productGram)
  const lossGram = gram((row) => row.lossGram)
  return {
    orders: new Set(rows.map((row) => row.orderCode)).size,
    workers: new Set(rows.map((row) => row.workerKey)).size,
    qty: rows.reduce((sum, row) => sum + row.qty, 0),
    waiting: rows.some((row) => row.waiting),
    metal,
    mixed,
    inGram: gram((row) => row.inGram),
    productGram,
    returnedGram: gram((row) => row.returnedGram),
    lossGram,
    lossPercent: lossGram != null && productGram ? Math.round((lossGram / productGram) * 10_000) / 100 : null,
  }
}

/** "05/12/2026, 09/12/2026" — đủ năm vì file có thể gộp nhiều tháng. */
const daysText = (days: readonly string[]) => days.map((day) => day.split('-').reverse().join('/')).join(', ')

const num = (value: string | null) => (value == null ? null : Number(value))
const bold = (value: string | number | null): XlsxCell => ({ value, style: 'bold' })

/** Hai sheet: mỗi đơn một dòng (kèm dòng tổng) và từng phiếu. */
export function workerOrderSheets(month: string, rows: readonly WorkerOrderRow[]): XlsxSheet[] {
  const label = `${month.slice(5)}/${month.slice(0, 4)}`
  const total = summarizeWorkerOrders(rows)
  const gramHeaders = ['TL giao (g)', 'TL trả (g)', 'Trong đó hàng đạt (g)', 'Hao hụt (g)', 'Hao hụt (% trên hàng đạt)']
  const weights = (row: WorkerOrderRow | WorkerOrderRow['tickets'][number], over: boolean): XlsxCell[] => [
    { value: num(row.inGram), style: 'gram' },
    { value: num(row.returnedGram), style: 'gram' },
    { value: num(row.productGram), style: 'gram' },
    { value: num(row.lossGram), style: 'gram' },
    { value: num(row.lossPercent), style: over ? 'warn' : 'percent' },
  ]
  const boldGram = (value: number | null): XlsxCell => ({ value, style: 'boldGram' })
  const note = (row: { waiting: boolean }) => (row.waiting ? 'Có hàng chờ thủ kho xác nhận' : '')
  return [
    {
      name: 'Đơn theo thợ',
      widths: [10, 16, 24, 12, 10, 16, 34, 10, 13, 13, 14, 13, 14, 14, 28],
      rows: [
        ['Tháng', 'Ngày QC nhận', 'Thợ', 'Khâu', 'Kim loại', 'Mã đơn hàng', 'Sản phẩm', 'SL đạt', ...gramHeaders, 'Mức cho phép (%)', 'Ghi chú'].map(bold),
        ...rows.map((row): XlsxCell[] => [
          label,
          daysText(row.days),
          row.workerName,
          LOSS_STAGE_LABEL[row.stage],
          LOSS_METAL_LABEL[row.metal],
          row.orderCode,
          row.productNames.join(', '),
          row.qty,
          ...weights(row, isOver(row)),
          { value: num(row.limitPercent), style: 'percent' },
          note(row),
        ]),
        [
          bold('Tổng'),
          bold(null),
          bold(`${total.workers} thợ`),
          bold(null),
          bold(null),
          bold(`${total.orders} đơn`),
          bold(total.mixed ? 'Gram chỉ cộng đơn bạc' : null),
          boldGram(total.qty),
          boldGram(total.inGram),
          boldGram(total.returnedGram),
          boldGram(total.productGram),
          boldGram(total.lossGram),
          { value: total.lossPercent, style: 'boldPercent' },
        ],
      ],
    },
    {
      name: 'Từng phiếu',
      widths: [10, 16, 24, 12, 10, 16, 16, 10, 13, 13, 14, 13, 14, 28],
      rows: [
        ['Tháng', 'Ngày QC nhận', 'Thợ', 'Khâu', 'Kim loại', 'Mã đơn hàng', 'Phiếu', 'SL đạt', ...gramHeaders, 'Ghi chú'].map(bold),
        ...rows.flatMap((row) =>
          row.tickets.map((ticket): XlsxCell[] => [
            label,
            daysText(ticket.days),
            row.workerName,
            LOSS_STAGE_LABEL[row.stage],
            LOSS_METAL_LABEL[row.metal],
            row.orderCode,
            ticket.code,
            ticket.qty,
            ...weights(ticket, isOver({ ...ticket, limitPercent: row.limitPercent })),
            note(ticket),
          ]),
        ),
      ],
    },
  ]
}
