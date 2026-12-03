import { describe, expect, it } from 'vitest'
import { gramsToIssue } from './CastingSlipIssueDialog'
import { silverEstimateFromWax } from './castingEstimate'

const blank = { s999: '', hoi: '', s925: '', gold: '', copper: '' }
const estimate = silverEstimateFromWax('10')

describe('gramsToIssue — cấp vật tư phiếu đúc', () => {
  it('phiếu bạc để trống: lấy bạc ước tính', () => {
    const [s999, hoi, s925, gold, copper] = gramsToIssue(blank, estimate)
    expect(s999 + hoi + s925).toBeCloseTo(estimate.total)
    expect([gold, copper]).toEqual([0, 0])
  })

  it('phiếu đồng / vàng để trống bạc: không cấp bạc', () => {
    expect(gramsToIssue({ ...blank, copper: '120' }, estimate)).toEqual([0, 0, 0, 0, 120])
    expect(gramsToIssue(blank, estimate, 130, true)).toEqual([0, 0, 0, 130, 0])
  })

  it('có nhập bạc thì theo số nhập, kể cả phiếu đồng', () => {
    expect(gramsToIssue({ ...blank, s925: '30', copper: '120' }, estimate)).toEqual([0, 0, 30, 0, 120])
  })
})
