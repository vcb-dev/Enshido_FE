import { describe, expect, it } from 'vitest'
import { defectNoteText, defectTypeOptions, type DefectType } from './defectTypes'

const type = (id: string, isActive = true): DefectType => ({ id, name: `Loại ${id}`, sortOrder: 1, isActive, usedCount: 0 })

describe('loại lỗi', () => {
  it('ẩn loại ngừng dùng, trừ loại đang ghi trên lượt sửa lại', () => {
    const list = [type('a'), type('b', false)]
    expect(defectTypeOptions(list).map((o) => o.value)).toEqual(['a'])
    expect(defectTypeOptions(list, 'b')).toEqual([
      { value: 'a', label: 'Loại a' },
      { value: 'b', label: 'Loại b (ngừng dùng)' },
    ])
  })

  it('tách ghi chú khỏi tên loại, lượt cũ giữ cả câu', () => {
    expect(defectNoteText({ defectTypeId: 'a', defectReason: 'Rỗ — mặt trong — 2 chỗ' })).toBe('mặt trong — 2 chỗ')
    expect(defectNoteText({ defectTypeId: 'a', defectReason: 'Rỗ' })).toBe('')
    expect(defectNoteText({ defectTypeId: null, defectReason: 'gãy — móc' })).toBe('gãy — móc')
  })
})
