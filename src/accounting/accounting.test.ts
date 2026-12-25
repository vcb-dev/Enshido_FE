import { describe, expect, it } from 'vitest'
import {
  bucketLabel,
  change,
  isCountedIncome,
  isDayKey,
  moneyShort,
  periodLabel,
  shiftPeriod,
  unitRange,
} from './accounting'

describe('tiền rút gọn', () => {
  it('đổi đơn vị theo độ lớn', () => {
    expect(moneyShort(2_050_000_000)).toBe('2,05 tỷ')
    expect(moneyShort(440_000_000)).toBe('440 triệu')
    expect(moneyShort(13_269_800)).toBe('13,3 triệu')
    expect(moneyShort(378_000)).toBe('378 nghìn')
    expect(moneyShort(500)).toBe('500 đ')
    expect(moneyShort(0)).toBe('0')
    expect(moneyShort(-36_000_000)).toBe('-36 triệu')
  })
  it('không ra "1.000 triệu" hay "1.000 nghìn"', () => {
    expect(moneyShort(999_900_000)).toBe('1 tỷ')
    expect(moneyShort(999_900)).toBe('1 triệu')
  })
})

describe('kỳ xem', () => {
  it('tuần, tháng, quý chứa một ngày', () => {
    expect(unitRange('week', '2026-12-27')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(unitRange('month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(unitRange('quarter', '2026-12-31')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
  })
  it('lùi / tới qua năm mới', () => {
    expect(shiftPeriod('month', '2026-12-23', 1)).toBe('2027-01-01')
    expect(shiftPeriod('quarter', '2027-01-05', -1)).toBe('2026-10-01')
    expect(shiftPeriod('week', '2026-12-23', -1)).toBe('2026-12-14')
  })
  it('nhãn kỳ và nhãn cột', () => {
    expect(periodLabel('month', '2026-12-23')).toBe('Tháng 12/2026')
    expect(periodLabel('quarter', '2026-12-23')).toBe('Quý 4/2026')
    expect(periodLabel('quarter', '2026-01-01')).toBe('Quý 1/2026')
    expect(periodLabel('week', '2026-12-30')).toBe('Tuần 28/12/2026 – 03/01/2027')
    expect(bucketLabel({ from: '2026-12-01', to: '2026-12-06' })).toBe('1–6/12')
    expect(bucketLabel({ from: '2026-12-01', to: '2026-12-31' })).toBe('T12')
    expect(bucketLabel({ from: '2026-11-30', to: '2026-12-06' })).toBe('30/11–6/12')
  })
  it('bỏ ngày không có thật trên link', () => {
    expect(isDayKey('2026-12-23')).toBe(true)
    expect(isDayKey('2026-02-31')).toBe(false)
    expect(isDayKey('2026-13-01')).toBe(false)
    expect(isDayKey(null)).toBe(false)
  })
})

it('kỳ trước bằng 0 thì không tính phần trăm', () => {
  expect(change(10, 0)).toBeNull()
  expect(change(108, 100)).toBe(8)
})

it('bán đá và thu khác tính doanh thu, khoản sửa chữa ghi tay cũ thì không', () => {
  expect(isCountedIncome('STONE_SALE')).toBe(true)
  expect(isCountedIncome('OTHER_INCOME')).toBe(true)
  expect(isCountedIncome('REPAIR_INCOME')).toBe(false)
  expect(isCountedIncome('RENT')).toBe(false)
})
