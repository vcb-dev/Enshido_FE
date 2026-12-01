import { describe, expect, it } from 'vitest'
import { fgWeightNote, fgWeightOf } from './fgWeight'

describe('TL thành phẩm trên Tồn', () => {
  it('TL tay (thủ kho cân) ưu tiên hơn TL QC cân', () => {
    const row = { weight: '5', measuredWeight: '4.62', measuredStage: 'FILING' as const }
    expect(fgWeightOf(row)?.gram).toBe('5')
    expect(fgWeightNote(row)).toBeNull()
  })

  it('không có TL tay: lấy TL QC cân, bỏ qua Xi thì ghi khâu đã cân', () => {
    const row = { weight: null, measuredWeight: '4.62', measuredStage: 'FILING' as const }
    expect(fgWeightOf(row)).toMatchObject({ gram: '4.62', source: 'QC cân ở Nguội' })
    expect(fgWeightNote(row)).toBe('theo Nguội')
    expect(fgWeightNote({ ...row, measuredStage: 'PLATING' })).toBeNull()
  })

  it('chưa có số nào thì trống', () => {
    expect(fgWeightOf({ weight: null, measuredWeight: null, measuredStage: null })).toBeNull()
  })
})
