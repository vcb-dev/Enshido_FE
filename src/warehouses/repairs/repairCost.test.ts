import { describe, expect, it } from 'vitest'
import { costDraftOf, costPayloadOf, costTotal } from './RepairCostFields'

describe('chi phí sửa', () => {
  it('thành tiền = (tiền đá + tiền bạc + tiền công) của 1 sp × SL trả, chưa có SL trả / chưa nhập gì thì trống', () => {
    expect(costTotal({ stoneAmount: 50000, silverAmount: 20000, laborAmount: 30000 }, 3)).toBe(300000)
    expect(costTotal({ stoneAmount: null, silverAmount: null, laborAmount: 15000 }, 2)).toBe(30000)
    expect(costTotal({ stoneAmount: null, silverAmount: null, laborAmount: 15000 }, 0)).toBe(0)
    expect(costTotal({ stoneAmount: 50000, silverAmount: null, laborAmount: null }, null)).toBeNull()
    expect(costTotal({ stoneAmount: null, silverAmount: null, laborAmount: null }, 2)).toBeNull()
  })

  it('ô trống gửi null, ô có số gửi số; đọc lại từ dòng ra đúng chuỗi', () => {
    const draft = costDraftOf({ stoneName: 'Moissanite 3 ly', stoneAmount: 40000, silverWeight: 1.25 })
    expect(draft).toEqual({
      stoneName: 'Moissanite 3 ly',
      stoneAmount: '40000',
      silverWeight: '1.25',
      silverAmount: '',
      laborAmount: '',
    })
    expect(costPayloadOf(draft)).toEqual({
      stoneName: 'Moissanite 3 ly',
      stoneAmount: 40000,
      silverWeight: 1.25,
      silverAmount: null,
      laborAmount: null,
    })
  })
})
