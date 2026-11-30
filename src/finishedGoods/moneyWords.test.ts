import { describe, expect, it } from 'vitest'
import { moneyInWords } from './moneyWords'

describe('moneyInWords — tổng tiền bằng chữ trên phiếu xuất kho', () => {
  it('số tròn', () => {
    expect(moneyInWords(9_000_000)).toBe('Chín triệu đồng chẵn./.')
    expect(moneyInWords('30000000')).toBe('Ba mươi triệu đồng chẵn./.')
    expect(moneyInWords(1_000_000_000)).toBe('Một tỷ đồng chẵn./.')
  })

  it('linh, mốt, lăm, mười', () => {
    expect(moneyInWords(105)).toBe('Một trăm linh năm đồng./.')
    expect(moneyInWords(21)).toBe('Hai mươi mốt đồng./.')
    expect(moneyInWords(15)).toBe('Mười lăm đồng./.')
    expect(moneyInWords(2_580_800)).toBe('Hai triệu năm trăm tám mươi nghìn tám trăm đồng./.')
  })

  it('nhóm giữa bằng không đọc "không trăm"', () => {
    expect(moneyInWords(1_000_005)).toBe('Một triệu không trăm linh năm đồng./.')
    expect(moneyInWords(5_012_000)).toBe('Năm triệu không trăm mười hai nghìn đồng chẵn./.')
    expect(moneyInWords(2_000_150_000)).toBe('Hai tỷ một trăm năm mươi nghìn đồng chẵn./.')
  })

  it('không đồng', () => {
    expect(moneyInWords('0')).toBe('Không đồng./.')
  })
})
