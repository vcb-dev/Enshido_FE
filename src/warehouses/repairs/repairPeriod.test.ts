import { expect, it } from 'vitest'
import type { RepairItem } from '../../api/repairs'
import type { WarehousePeriod } from '../warehousePeriod'
import { repairInPeriod, repairReturnedInPeriod } from './repairPeriod'

const december = { from: '2026-12-01', to: '2026-12-31' } as WarehousePeriod
const november = { from: '2026-11-01', to: '2026-11-30' } as WarehousePeriod
const item = (returnedAt: string | null) =>
  ({ receivedAt: '2026-11-20', qty: 2, returnedQty: returnedAt ? 2 : null, returnedAt }) as RepairItem

it('hàng gửi tháng 11, trả tháng 12: hiện ở cả hai kỳ nhưng tiền chỉ tính tháng 12', () => {
  const row = item('2026-12-05')
  expect([repairInPeriod(row, november), repairInPeriod(row, december)]).toEqual([true, true])
  expect([repairReturnedInPeriod(row, november), repairReturnedInPeriod(row, december)]).toEqual([false, true])
})

it('tính cả ngày đầu và ngày cuối kỳ; chưa ghi ngày trả thì không thuộc kỳ nào', () => {
  expect(repairReturnedInPeriod(item('2026-12-01'), december)).toBe(true)
  expect(repairReturnedInPeriod(item('2026-12-31'), december)).toBe(true)
  expect(repairReturnedInPeriod(item(null), december)).toBe(false)
})
