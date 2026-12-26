import { describe, expect, it } from 'vitest'
import { intakeCanSkipStages, type IntakeOrderStatus } from '../api/intakeOrders'
import { approveSkippedSteps, declaredStone, skipTargetOptions } from './ApproveSkipIntakeDialog'

const order = (status: IntakeOrderStatus, extra = {}) => ({
  status,
  castingSlip: null,
  parentId: null,
  waxReleasedQty: 0,
  stoneCount3d: null as number | null,
  stoneWeight3dGram: null as string | null,
  ...extra,
})
const targets = (row: ReturnType<typeof order>) => skipTargetOptions(row).map((option) => option.value)

describe('Chuyển khâu đơn đã duyệt', () => {
  it('hiện nút từ sau duyệt tới trước khi lên phiếu đúc', () => {
    const statuses: IntakeOrderStatus[] = ['APPROVED', 'READY_FOR_PRODUCTION', 'WAX_PRINTED', 'WAX_CONFIRMED']
    for (const status of statuses) expect(intakeCanSkipStages(order(status))).toBe(true)
    expect(intakeCanSkipStages(order('WAIT_CASTING'))).toBe(false)
    expect(intakeCanSkipStages(order('WAIT_COOLING'))).toBe(false)
    expect(intakeCanSkipStages(order('WAX_CONFIRMED', { castingSlip: { code: 'D1', status: 'NEW' } }))).toBe(false)
  })

  it('đơn SLL đã tách lô sáp thì không hiện', () => {
    expect(intakeCanSkipStages(order('READY_FOR_PRODUCTION', { waxReleasedQty: 5 }))).toBe(false)
    expect(intakeCanSkipStages(order('WAX_PRINTED', { parentId: 'p1' }))).toBe(false)
  })

  it('đã qua 3D thì hết lựa chọn In / bơm sáp', () => {
    expect(targets(order('APPROVED'))[0]).toBe('WAX')
    expect(targets(order('READY_FOR_PRODUCTION'))[0]).toBe('FILING')
  })

  it('giữ đá đã khai: không đá thì không có Vào đá, chưa khai thì hỏi', () => {
    const none = order('WAX_PRINTED', { stoneCount3d: 0, stoneWeight3dGram: '0' })
    expect(declaredStone(none)).toBe(false)
    expect(targets(none)).not.toContain('STONE_SETTING')
    expect(declaredStone(order('WAX_PRINTED', { stoneWeight3dGram: '0.2' }))).toBe(true)
    expect(declaredStone(order('READY_FOR_PRODUCTION'))).toBeNull()
  })

  it('chỉ liệt kê bước chưa làm', () => {
    expect(approveSkippedSteps('FILING', true)).toEqual(['Dựng 3D', 'Sáp', 'Cấy cây', 'Đúc', 'Cắt cây'])
    expect(approveSkippedSteps('ENGRAVING', false, 'WAX_PRINTED')).toEqual(['Cấy cây', 'Đúc', 'Cắt cây', 'Nguội'])
  })
})
