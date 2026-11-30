import { describe, expect, it } from 'vitest'
import { stone3dMismatch, stone3dShare, stoneReturnPreview, stoneSetWeight } from './stoneReturn'

describe('stoneReturnPreview — đá thừa theo cân gói', () => {
  it('quy viên thừa và SL xuất theo tỷ lệ TL', () => {
    // Gói 250 viên nặng 1,25 g, thừa 0,3 g → 60 viên thừa, xuất 190 viên.
    expect(stoneReturnPreview({ qty: '250', stoneCount: 250, weight: '1.25', unit: 'viên' }, 0.3)).toEqual({
      returnedCount: 60,
      usedQty: 190,
    })
  })

  it('mã tính theo ct giữ số lẻ', () => {
    expect(stoneReturnPreview({ qty: '6.25', stoneCount: 250, weight: '1.25', unit: 'ct' }, 0.3)?.usedQty).toBe(4.75)
  })

  it('không cân gói lúc cấp thì không xem trước được', () => {
    expect(stoneReturnPreview({ qty: '10', stoneCount: 10, weight: null, unit: 'viên' }, 0.1)).toBeNull()
  })

  it('đá tấm tính theo ct không đếm viên: chỉ quy SL xuất', () => {
    expect(stoneReturnPreview({ qty: '10', stoneCount: null, weight: '2', unit: 'ct' }, 0.5)).toEqual({
      returnedCount: null,
      usedQty: 7.5,
    })
  })
})

describe('stoneSetWeight — TL đá gắn khâu Vào đá = đá thực tế giao', () => {
  const base = {
    handedGram: 2,
    allWeighed: true,
    returnedPackGram: 0.5,
    stonesHanded: null,
    returnedCount: 0,
  }

  it('mọi gói đều cân: TL đá cấp − gói thừa (không lấy TL đá 3D)', () => {
    expect(stoneSetWeight(base)).toEqual({ gram: 1.5, source: 'pack' })
    expect(stoneSetWeight({ ...base, returnedPackGram: 1.25 })).toEqual({ gram: 0.75, source: 'pack' })
  })

  it('thợ trả lại hết đá (gói thừa = toàn bộ đá đang giữ) → 0', () => {
    expect(stoneSetWeight({ ...base, returnedPackGram: 2 })).toEqual({ gram: 0, source: 'none' })
    expect(stoneSetWeight({ ...base, returnedPackGram: 5 })).toEqual({ gram: 0, source: 'none' })
  })

  it('thợ trả hết túi giữa khâu → 0', () => {
    expect(stoneSetWeight({ ...base, handedGram: 0, returnedPackGram: 0, earlyReturnedGram: 2 })).toEqual({
      gram: 0,
      source: 'none',
    })
  })

  it('dòng cấp cũ đếm viên: chia theo số viên gắn', () => {
    expect(
      stoneSetWeight({ ...base, allWeighed: false, stonesHanded: 100, returnedCount: 25 }),
    ).toEqual({ gram: 1.5, source: 'count' })
  })

  it('khâu chưa cấp đá nào thì không có số', () => {
    expect(stoneSetWeight({ ...base, handedGram: null })).toBeNull()
  })
})

describe('stone3dShare — TL đá 3D chia theo SL giao', () => {
  it('chia theo SL giao, không khai 3D thì null', () => {
    expect(stone3dShare(4, 10, 5)).toBe(2)
    expect(stone3dShare(0, 10, 5)).toBeNull()
    expect(stone3dShare(null, 10, 5)).toBeNull()
  })
})

describe('stone3dMismatch — TL đá 3D lệch đá thực tế', () => {
  it('DH087: 3D 0,0644 g cho 10 sp, đá cấp thật 5,2 g → cảnh báo', () => {
    expect(stone3dMismatch(0.0644, 5.2)).toEqual({
      stone3dGram: 0.0644,
      actualGram: 5.2,
      diffGram: -5.1356,
      diffPercent: -98.8,
    })
  })

  it('3D nặng hơn thực tế quá 30% cũng báo', () => {
    expect(stone3dMismatch(3, 2)?.diffPercent).toBe(50)
  })

  it('lệch trong 30% thì không báo', () => {
    expect(stone3dMismatch(1.3, 1)).toBeNull()
    expect(stone3dMismatch(0.7, 1)).toBeNull()
  })

  it('thiếu số thì bỏ qua', () => {
    expect(stone3dMismatch(null, 5)).toBeNull()
    expect(stone3dMismatch(0, 5)).toBeNull()
    expect(stone3dMismatch(1, null)).toBeNull()
    expect(stone3dMismatch(1, 0)).toBeNull()
  })
})
