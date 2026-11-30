import { describe, expect, it } from 'vitest'
import type { StockRow } from '../api/inventory'
import type { RepairItem } from '../api/repairs'
import { buildXlsx } from '../dashboard/xlsx'
import { readXlsxRows } from '../dashboard/xlsxRead'
import { stockProfile } from './catalog'
import { repairInPeriod, stockAuditSheet } from './auditExport'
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
