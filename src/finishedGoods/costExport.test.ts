import { describe, expect, it } from 'vitest'
import type { FgCostReportItem, FinishedGoodsStockRow } from '../api/finishedGoods'
import type { OrderCosting } from '../api/productionOrders'
import type { XlsxCell } from '../dashboard/xlsx'
import {
  buildFgCostSheet,
  exportsPerLine,
  FG_COST_ALL_KINDS,
  FG_COST_DEFAULT_COLUMNS,
  fgCodeOf,
  fgCostLines,
} from './costExport'

function row(patch: Partial<FinishedGoodsStockRow>): FinishedGoodsStockRow {
  return {
    id: 'r1',
    orderCode: 'A001',
    sxCode: 'SZR39',
    model3dCode: null,
    description: 'Nhẫn đá',
    requestType: 'RETAIL',
    receivedAt: '2026-11-05T18:00:00.000Z',
    qty: '2',
    amount: '1000',
    unitCost: '500',
    shippedQty: 0,
    remainingQty: 2,
    availabilityLabel: 'Còn',
    ...patch,
  } as FinishedGoodsStockRow
}

const costing: OrderCosting = {
  qty: 2,
  materials: [
    {
      id: 'm1',
      issuedAt: '2026-11-02',
      warehouseCode: 'nvl-chinh',
      warehouseName: 'Kho NVL chính',
      name: 'Bạc S925',
      sku: 'A00001',
      qty: null,
      stockQty: '10.5',
      gramQty: '10.5',
      unit: 'gram',
      unitPrice: '30000',
      amount: '315000',
      isSilver: true,
    },
    {
      id: 'm2',
      issuedAt: '2026-11-03',
      warehouseCode: 'nvl-chinh',
      warehouseName: 'Kho NVL chính',
      name: 'Đá CZ 2ly',
      sku: 'D00010',
      qty: '8',
      stockQty: '8',
      gramQty: '0.16',
      unit: 'viên',
      unitPrice: '2000',
      amount: '16000',
      isSilver: false,
    },
  ],
  materialTotal: '331000',
  silver: { grams: '10.5', amount: '315000', unitPrice: '30000' },
  recovered: { grams: '1.5', amount: '45000' },
  silverLoss: { grams: '0.2', amount: '6000' },
  labor: [
    {
      stageEntryId: 's1',
      stage: 'FILING',
      stageLabel: 'Nguội',
      attempt: 2,
      ticketCode: 'A001-1',
      craftsmanName: 'Thợ Minh',
      amount: '50000',
    },
  ],
  laborTotal: '50000',
  others: [
    {
      id: 'c1',
      name: 'Vận chuyển',
      amount: '20000',
      note: 'Ship mẫu',
      createdByName: 'Kế toán',
      createdAt: '2026-11-06T20:00:00.000Z',
    },
  ],
  otherTotal: '20000',
  total: '356000',
  unitCost: '178000',
  warnings: [],
}

const report: FgCostReportItem[] = [
  {
    orderCode: 'A001',
    order: { customerName: 'VCB', qty: 2, stoneWeight: '0.4' } as FgCostReportItem['order'],
    costing,
  },
]

const value = (cell: XlsxCell) => (cell != null && typeof cell === 'object' && 'value' in cell ? cell.value : cell)

describe('fgCostLines', () => {
  it('đủ khoản chi phí, thu hồi ghi số âm, tổng khớp giá vốn đơn', () => {
    const lines = fgCostLines(costing)

    expect(lines.map((line) => [line.kind, line.sku, line.name, line.qty, line.unit, line.amount])).toEqual([
      ['MATERIAL', 'A00001', 'Bạc S925', 10.5, 'gram', 315000],
      ['MATERIAL', 'D00010', 'Đá CZ 2ly', 8, 'viên', 16000],
      ['RECOVERED', null, 'Bạc / BTP thu hồi', -1.5, 'g', -45000],
      ['LABOR', null, 'Tiền công Nguội (lần 2)', null, null, 50000],
      ['OTHER', null, 'Vận chuyển', null, null, 20000],
    ])
    expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(Number(costing.total))
    expect(lines[3].source).toBe('A001-1 – Thợ Minh')
    // Ngày ghi chi phí theo giờ Việt Nam (20h UTC = sáng hôm sau).
    expect(lines[4].date).toBe('2026-11-07')
  })

  it('không có thu hồi thì không thêm dòng thu hồi', () => {
    const lines = fgCostLines({ ...costing, recovered: { grams: '0', amount: '0' } })
    expect(lines.some((line) => line.kind === 'RECOVERED')).toBe(false)
  })
})

describe('buildFgCostSheet', () => {
  it('cột mặc định: mỗi khoản chi phí một dòng, thông tin thành phẩm lặp lại', () => {
    const sheet = buildFgCostSheet({
      rows: [row({})],
      report,
      columnKeys: FG_COST_DEFAULT_COLUMNS,
      kinds: FG_COST_ALL_KINDS,
    })

    expect(sheet.rows[0].map(value)).toEqual([
      'Mã thành phẩm',
      'Tên thành phẩm',
      'Loại chi phí',
      'Mã NVL',
      'Tên nguyên vật liệu / khoản chi phí',
      'Số lượng',
      'ĐVT',
      'Giá trị',
    ])
    expect(sheet.rows).toHaveLength(1 + 5)
    expect(sheet.rows[1].map(value)).toEqual(['SZR39', 'Nhẫn đá', 'NVL', 'A00001', 'Bạc S925', 10.5, 'gram', 315000])
    expect(sheet.rows[3].map(value)).toEqual(['SZR39', 'Nhẫn đá', 'Thu hồi', null, 'Bạc / BTP thu hồi', -1.5, 'g', -45000])
  })

  it('lọc theo khoản chi phí, thành phẩm thiếu báo cáo vẫn ra một dòng', () => {
    const sheet = buildFgCostSheet({
      rows: [row({}), row({ id: 'r2', orderCode: 'A002', sxCode: null, model3dCode: ' SZ500 ' })],
      report,
      columnKeys: ['fgCode', 'nvlSku', 'nvlAmount'],
      kinds: ['MATERIAL'],
    })

    expect(sheet.rows.slice(1).map((cells) => cells.map(value))).toEqual([
      ['SZR39', 'A00001', 315000],
      ['SZR39', 'D00010', 16000],
      ['SZ500', null, null],
    ])
  })

  it('không tick cột chi phí: mỗi thành phẩm một dòng, kèm cột đơn hàng / kho', () => {
    const keys = ['totalCost', 'stoneWeight', 'fgCode', 'customerName', 'receivedAt', 'unitCost']
    expect(exportsPerLine(keys)).toBe(false)

    const sheet = buildFgCostSheet({ rows: [row({})], report, columnKeys: keys, kinds: FG_COST_ALL_KINDS })

    // Cột theo thứ tự danh mục, không theo thứ tự tick; TL đá đổi g → ct; ngày nhập theo giờ Việt Nam.
    expect(sheet.rows.map((cells) => cells.map(value))).toEqual([
      ['Mã thành phẩm', 'Tên khách trên đơn', 'TL đá (ct)', 'Ngày nhập kho', 'Giá vốn 1 sp', 'Tổng chi phí đơn'],
      ['SZR39', 'VCB', 2, '06/11/2026', 500, 356000],
    ])
  })
})

describe('fgCodeOf', () => {
  it('như cột Mã sản xuất trên Tồn, thiếu thì lấy mã lệnh', () => {
    expect(fgCodeOf({ sxCode: 'SZR39', model3dCode: 'X', orderCode: 'A1' })).toBe('SZR39')
    expect(fgCodeOf({ sxCode: null, model3dCode: '  ', orderCode: 'A1' })).toBe('A1')
  })
})
