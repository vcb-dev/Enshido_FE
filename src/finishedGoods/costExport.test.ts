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

/** Dòng server gộp sẵn: mỗi vật tư một dòng. */
const lines: NonNullable<FgCostReportItem['lines']> = [
  {
    kind: 'MATERIAL',
    sku: 'BTPS925',
    name: 'BTP S925',
    unit: 'g',
    issuedQty: '15',
    extraQty: '0.5',
    restockQty: '14.6',
    qty: '15.5',
    count: '1',
    gram: '15.5',
    recoveredGram: '0.4',
    unitPrice: '0',
    issuedAmount: '0',
    recoveredAmount: '0',
    amount: '0',
    date: '2026-10-29',
    source: 'BTP',
    note: null,
  },
  {
    kind: 'MATERIAL',
    sku: 'D00010',
    name: 'Đá CZ 2ly',
    unit: 'viên',
    issuedQty: '8',
    extraQty: '0',
    restockQty: null,
    qty: '8',
    count: '8',
    gram: '0.16',
    recoveredGram: null,
    unitPrice: '2000',
    issuedAmount: '16000',
    recoveredAmount: null,
    amount: '16000',
    date: '2026-11-03',
    source: 'Kho NVL chính',
    note: null,
  },
  {
    kind: 'RECOVERED',
    sku: 'A00189',
    name: 'Bạc thu hồi',
    unit: 'g',
    issuedQty: null,
    extraQty: null,
    restockQty: null,
    qty: null,
    count: null,
    gram: null,
    recoveredGram: '1.5',
    unitPrice: '30000',
    issuedAmount: null,
    recoveredAmount: '45000',
    amount: '-45000',
    date: '2026-11-04',
    source: 'Kho NVL chính',
    note: null,
  },
  {
    kind: 'LABOR',
    sku: null,
    name: 'Tiền công Nguội',
    unit: null,
    issuedQty: null,
    extraQty: null,
    restockQty: null,
    qty: null,
    count: null,
    gram: null,
    recoveredGram: null,
    unitPrice: null,
    issuedAmount: null,
    recoveredAmount: null,
    amount: '50000',
    date: null,
    source: 'Thợ Minh',
    note: 'A001-1',
  },
]

const report: FgCostReportItem[] = [
  {
    orderCode: 'A001',
    order: { customerName: 'VCB', qty: 2, stoneWeight: '0.4', productCode: 'NH-12' } as FgCostReportItem['order'],
    costing,
    lines,
  },
]

const value = (cell: XlsxCell) => (cell != null && typeof cell === 'object' && 'value' in cell ? cell.value : cell)

describe('fgCostLines', () => {
  it('lấy dòng server đã gộp (mỗi vật tư một dòng), số chuỗi đổi sang số', () => {
    const result = fgCostLines(report[0])

    expect(result).toHaveLength(4)
    expect(result[0]).toMatchObject({
      sku: 'BTPS925',
      issuedQty: 15,
      extraQty: 0.5,
      qty: 15.5,
      recoveredGram: 0.4,
      amount: 0,
    })
    expect(result[2]).toMatchObject({ kind: 'RECOVERED', recoveredGram: 1.5, recoveredAmount: 45000, amount: -45000 })
  })

  it('server cũ chưa có dòng gộp: gộp theo mã NVL, tiền công theo khâu, tổng khớp giá vốn', () => {
    const result = fgCostLines({
      costing: {
        ...costing,
        materials: [
          ...costing.materials,
          // Bạc xuất lần hai cho cùng đơn — gộp vào dòng A00001.
          { ...costing.materials[0], id: 'm3', issuedAt: '2026-11-04', stockQty: '1.5', gramQty: '1.5', amount: '45000' },
        ],
        materialTotal: '376000',
        total: '401000',
      },
    })

    expect(result.map((line) => [line.kind, line.sku, line.name, line.qty, line.recoveredGram, line.amount])).toEqual([
      ['MATERIAL', 'A00001', 'Bạc S925', 12, null, 360000],
      ['MATERIAL', 'D00010', 'Đá CZ 2ly', 8, null, 16000],
      ['RECOVERED', null, 'Bạc / BTP thu hồi', null, 1.5, -45000],
      ['LABOR', null, 'Tiền công Nguội', null, null, 50000],
      ['OTHER', null, 'Vận chuyển', null, null, 20000],
    ])
    expect(result.reduce((sum, line) => sum + line.amount, 0)).toBe(401000)
    expect(result[0]).toMatchObject({ issuedQty: 12, extraQty: 0, unitPrice: 30000, date: '2026-11-04' })
    expect(result[3].source).toBe('Thợ Minh')
    // Ngày ghi chi phí theo giờ Việt Nam (20h UTC = sáng hôm sau).
    expect(result[4].date).toBe('2026-11-07')
  })

  it('không có thu hồi thì không thêm dòng thu hồi', () => {
    const result = fgCostLines({ costing: { ...costing, recovered: { grams: '0', amount: '0' } } })
    expect(result.some((line) => line.kind === 'RECOVERED')).toBe(false)
  })
})

describe('buildFgCostSheet', () => {
  it('cột mặc định: mỗi vật tư một dòng — SL xuất, xuất bổ sung, SL dùng, TL thu hồi; thông tin thành phẩm lặp lại', () => {
    const sheet = buildFgCostSheet({
      rows: [row({})],
      report,
      columnKeys: FG_COST_DEFAULT_COLUMNS,
      kinds: FG_COST_ALL_KINDS,
    })

    expect(sheet.rows[0].map(value)).toEqual([
      'Mã thành phẩm',
      'Mã sản phẩm',
      'Tên thành phẩm',
      'Loại chi phí',
      'Mã NVL',
      'Tên nguyên vật liệu / khoản chi phí',
      'ĐVT',
      'SL xuất',
      'SL xuất bổ sung',
      'Số lượng dùng',
      'TL thu hồi (g)',
      'Giá trị (xuất − thu hồi)',
    ])
    expect(sheet.rows).toHaveLength(1 + 4)
    expect(sheet.rows[1].map(value)).toEqual([
      'SZR39',
      'NH-12',
      'Nhẫn đá',
      'NVL',
      'BTPS925',
      'BTP S925',
      'g',
      15,
      0.5,
      15.5,
      0.4,
      0,
    ])
    expect(sheet.rows[3].map(value)).toEqual([
      'SZR39',
      'NH-12',
      'Nhẫn đá',
      'Thu hồi',
      'A00189',
      'Bạc thu hồi',
      'g',
      null,
      null,
      null,
      1.5,
      -45000,
    ])
  })

  it('lọc theo khoản chi phí, thành phẩm thiếu báo cáo vẫn ra một dòng', () => {
    const sheet = buildFgCostSheet({
      rows: [row({}), row({ id: 'r2', orderCode: 'A002', sxCode: null, model3dCode: ' SZ500 ' })],
      report,
      columnKeys: ['fgCode', 'nvlSku', 'nvlAmount'],
      kinds: ['MATERIAL'],
    })

    expect(sheet.rows.slice(1).map((cells) => cells.map(value))).toEqual([
      ['SZR39', 'BTPS925', 0],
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
