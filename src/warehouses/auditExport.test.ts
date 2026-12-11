import { describe, expect, it } from 'vitest'
import type { StockRow } from '../api/inventory'
import type { RepairItem } from '../api/repairs'
import { buildXlsx } from '../dashboard/xlsx'
import { readXlsxRows } from '../dashboard/xlsxRead'
import { stockProfile } from './catalog'
import type { FinishedGoodsStockRow } from '../api/finishedGoods'
import {
  activeAuditColumns,
  auditColumnsFor,
  defaultAuditKeys,
  finishedGoodsAuditSheet,
  repairInPeriod,
  restorePickedKeys,
  stockAuditColumns,
  stockAuditSheet,
} from './auditExport'
import { weekPeriod } from './warehousePeriod'

const period = { from: '2026-11-01', to: '2026-11-30' }

function stockRow(patch: Partial<StockRow>): StockRow {
  return {
    id: 'x',
    stt: 1,
    locationCode: null,
    sku: 'A00001',
    name: 'Bạc S925',
    unit: 'g',
    openingQty: '0',
    openingAmount: '0',
    inQty: '0',
    inAmount: '0',
    outQty: '0',
    outAmount: '0',
    qty: '0',
    amount: '0',
    metalKind: 'SILVER',
    ...patch,
  } as StockRow
}

describe('weekPeriod', () => {
  it('tuần từ thứ Hai đến Chủ nhật', () => {
    expect(weekPeriod('2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-12-06' }) // thứ Hai
    expect(weekPeriod('2026-11-29')).toEqual({ from: '2026-11-23', to: '2026-11-29' }) // Chủ nhật
  })
})

describe('stockAuditSheet', () => {
  it('lấy số theo kỳ, bỏ mã không phát sinh, có công thức chênh lệch', () => {
    const sheet = stockAuditSheet({
      name: 'NVL chính',
      title: 'KIỂM KÊ',
      period,
      profile: stockProfile('nvl-chinh'),
      items: [
        stockRow({
          id: 'a',
          qty: '999',
          period: {
            openingQty: '10',
            openingAmount: '2000000',
            inQty: '5',
            inAmount: '1000000',
            outQty: '3',
            outAmount: '600000',
            qty: '12',
            amount: '2400000',
            openingGram: '10',
            inGram: '5',
            outGram: '3',
            closingGram: '12',
          },
        }),
        stockRow({ id: 'b', sku: 'A00002', name: 'Không phát sinh', period: null }),
      ],
    })
    // 3 dòng tiêu đề + 2 dòng cột + 1 mã + dòng tổng.
    expect(sheet.rows).toHaveLength(7)
    const data = sheet.rows[5]
    expect(data).toContain('Bạc S925')
    // Mã gram: ô SL trống, TL cuối kỳ là 12 g.
    expect(data).toContainEqual({ value: 12, style: 'gram' })
    expect(data.some((cell) => cell && typeof cell === 'object' && 'formula' in cell)).toBe(true)
  })

  it('file mở lại đọc được', async () => {
    const sheet = stockAuditSheet({
      name: 'BTP',
      title: 'KIỂM KÊ KHO BTP',
      period,
      profile: stockProfile('btp-cho-vao-da'),
      items: [stockRow({ name: 'BTP S925', qty: '50', closingGram: '50', amount: '1000' })],
    })
    const rows = await readXlsxRows(buildXlsx([sheet]))
    expect(rows[0][0]).toBe('KIỂM KÊ KHO BTP')
    expect(rows.some((row) => row.includes('BTP S925'))).toBe(true)
  })
})

describe('chọn cột xuất', () => {
  const nvl = stockRow({ qty: '5', amount: '500', closingGram: '5', period: null })
  const value = (cell: unknown) => (cell && typeof cell === 'object' && 'value' in cell ? cell.value : cell)

  it('công thức chênh lệch trỏ đúng cột sau khi bỏ bớt cột', () => {
    const sheet = stockAuditSheet({
      name: 'BTP',
      title: 'KIỂM KÊ',
      period,
      profile: stockProfile('btp-cho-vao-da'),
      items: [nvl],
      picked: ['sku', 'closingGram', 'actualGram', 'diffGram'],
    })
    // 3 dòng tiêu đề + 2 dòng cột + 1 mã (không có cột thành tiền nên không có dòng tổng).
    expect(sheet.rows).toHaveLength(6)
    expect(sheet.rows[3].map(value)).toEqual(['Mã sản phẩm', 'Tồn cuối kỳ (sổ)', 'Thực tế kiểm kê', 'Chênh lệch'])
    expect(sheet.rows[5][3]).toEqual({ formula: 'IF(C6="","",C6-B6)', style: 'gram' })
    expect(sheet.widths).toHaveLength(4)
  })

  it('bỏ Thực tế hoặc Tồn cuối kỳ thì tự bỏ cột Chênh lệch', () => {
    const columns = stockAuditColumns(stockProfile('btp-cho-vao-da'))
    const keys = activeAuditColumns(columns, ['sku', 'actualGram', 'diffGram']).map((column) => column.key)
    expect(keys).toEqual(['sku', 'actualGram'])
  })

  it('mặc định giữ đúng cột cũ, trường thêm phải tick mới có', () => {
    const columns = auditColumnsFor('thanh-pham', period)
    const keys = defaultAuditKeys(columns)
    expect(keys).toContain('unitCost')
    expect(keys).toContain('productCode')
    expect(keys).not.toContain('customer')

    const row = {
      id: 'f',
      orderCode: 'A001',
      sxCode: 'SZR39',
      productCode: 'NH-12',
      description: 'Nhẫn',
      customerSource: 'VCB',
      receivedAt: '2026-11-05T18:00:00.000Z',
      openingQty: '0',
      openingAmount: '0',
      inQty: '2',
      inAmount: '200',
      outQty: '0',
      outAmount: '0',
      qty: '2',
      amount: '200',
      shippedQty: 0,
    } as FinishedGoodsStockRow
    const sheet = finishedGoodsAuditSheet({
      name: 'TP',
      title: 'KIỂM KÊ',
      period,
      items: [row],
      picked: ['sxCode', 'productCode', 'customer', 'receivedAt', 'inQty', 'closingQty'],
    })
    expect(sheet.rows[3][1]).toEqual(expect.objectContaining({ value: 'Mã sản phẩm' }))
    expect(sheet.rows[5].map(value)).toEqual(['SZR39', 'NH-12', 'VCB', '06/11/2026', 2, 2])
    // Dòng tổng: nhãn ở cột đầu, cộng các cột số.
    expect(sheet.rows[6].map(value)).toEqual(['Tổng', null, null, null, 2, 2])
  })

  it('lựa chọn đã lưu: giữ cột đã tick, cột mới thêm sau lần lưu (mặc định bật) tự tick', () => {
    const columns = auditColumnsFor('thanh-pham', period)
    // Lưu trước khi nhớ danh sách cột đã thấy: Mã sản phẩm là cột mới.
    expect(restorePickedKeys(columns, ['sxCode', 'customer'], undefined)).toEqual(['sxCode', 'productCode', 'customer'])
    // Đã thấy Mã sản phẩm lúc lưu mà bỏ tick thì giữ nguyên lựa chọn.
    const seen = columns.map((column) => column.key)
    expect(restorePickedKeys(columns, ['sxCode', 'customer'], seen)).toEqual(['sxCode', 'customer'])
    // Chưa lưu gì / cột đã lưu không còn: về mặc định.
    expect(restorePickedKeys(columns, ['khongCo'], seen)).toEqual(defaultAuditKeys(columns))
  })
})

describe('repairInPeriod', () => {
  const item = (patch: Partial<RepairItem>) =>
    ({ qty: 2, receivedAt: '2026-10-10', returnedAt: null, returnedQty: null, ...patch }) as RepairItem

  it('còn giữ trong kỳ thì có, trả hết trước kỳ hoặc nhận sau kỳ thì không', () => {
    expect(repairInPeriod(item({}), period)).toBe(true)
    expect(repairInPeriod(item({ returnedAt: '2026-10-20', returnedQty: 2 }), period)).toBe(false)
    expect(repairInPeriod(item({ returnedAt: '2026-11-05', returnedQty: 2 }), period)).toBe(true)
    expect(repairInPeriod(item({ receivedAt: '2026-12-01' }), period)).toBe(false)
  })
})
