import { describe, expect, it } from 'vitest'
import { isTvPath, paceOf, sundaysOf, weekdayOf } from './tvBoard'

const target = {
  qty: 270,
  workDays: 27,
  passedDays: 9,
  remainingDays: 19,
  requiredToday: 90,
  shortfall: 180,
  perDay: 10,
}

describe('màn chiếu TV', () => {
  it('nhanh / chậm / đúng tiến độ so với mức cần có hôm nay', () => {
    expect(paceOf({ actual: 90, target })).toMatchObject({ tone: 'good', text: 'Đúng tiến độ' })
    expect(paceOf({ actual: 100, target })?.text).toBe('Nhanh hơn mức cần có 10 sản phẩm')
    expect(paceOf({ actual: 70, target })).toEqual({ tone: 'behind', text: 'Chậm hơn mức cần có 20 sản phẩm' })
  })
  it('chưa có mục tiêu thì không so', () => {
    expect(paceOf({ actual: 70, target: null })).toBeNull()
  })
  it('đạt mục tiêu', () => {
    expect(paceOf({ actual: 300, target: { ...target, shortfall: 0 } })?.text).toBe('Đã đạt mục tiêu tháng')
  })
  it('Chủ nhật của tháng', () => {
    expect(sundaysOf('2026-12')).toEqual([6, 13, 20, 27])
    expect(weekdayOf('2026-12', 1)).toBe(2)
  })
  it('chỉ link chiếu mới là màn TV, trang cấu hình thì không', () => {
    expect(isTvPath('/tv/abc')).toBe(true)
    expect(isTvPath('/settings/tv')).toBe(false)
  })
})
