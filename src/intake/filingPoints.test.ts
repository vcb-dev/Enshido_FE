import { describe, expect, it } from 'vitest'
import { filingPointsPayload, formatFilingPoints, validateFilingPoints } from './filingPoints'

describe('điểm khâu Nguội', () => {
  it('để trống thì gửi null và hiện "Chưa có điểm", không thành 0', () => {
    expect(filingPointsPayload('  ')).toBeNull()
    expect(validateFilingPoints('')).toBe(true)
    expect(formatFilingPoints(null)).toBe('Chưa có điểm')
  })

  it('có nhập thì hiện theo vi-VN', () => {
    expect(filingPointsPayload('2.5')).toBe(2.5)
    expect(formatFilingPoints('2.5')).toBe('2,5 điểm')
    expect(formatFilingPoints('1250')).toBe('1.250 điểm')
  })

  it('chặn 0, quá 2 số lẻ và số quá lớn', () => {
    expect(validateFilingPoints('0')).not.toBe(true)
    expect(validateFilingPoints('1.234')).toBe('Tối đa 2 số lẻ')
    expect(validateFilingPoints('100001')).not.toBe(true)
    expect(validateFilingPoints('1.25')).toBe(true)
  })
})
