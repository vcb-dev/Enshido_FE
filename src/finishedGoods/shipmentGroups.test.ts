import { describe, expect, it } from 'vitest'
import type { ShipmentLine } from '../api/finishedGoods'
import { allocateGroup, expandGroupLine, groupAutoWeight, mergeShipmentLines, splitMoney } from './shipmentGroups'

const members = [
  { orderCode: 'A120', remaining: 3, netWeightPerUnit: '2' },
  { orderCode: 'A094', remaining: 5, netWeightPerUnit: '2' },
  { orderCode: 'A131', remaining: 2, netWeightPerUnit: null },
]

describe('phiếu xuất gộp theo đơn hàng', () => {
  it('chia SL theo mã lệnh nhỏ trước, lệnh trước lấy hết tồn', () => {
    expect(allocateGroup(members, 7).parts.map((p) => [p.orderCode, p.qty])).toEqual([
      ['A094', 5],
      ['A120', 2],
    ])
    expect(allocateGroup(members, 12).short).toBe(2)
  })

  it('chia tiền theo SL, phần lẻ dồn dòng cuối, tổng đúng bằng số nhập', () => {
    const parts = splitMoney('100000', [1, 1, 1])
    expect(parts).toEqual(['33333', '33333', '33334'])
    expect(splitMoney('', [2, 3])).toEqual(['', ''])
    expect(splitMoney('0', [2, 3])).toEqual(['0', '0'])
  })

  it('TL tự tính cộng các lệnh có TL, phần chưa có TL phải nhập tay', () => {
    const { parts } = allocateGroup(members, 10)
    expect(groupAutoWeight(parts)).toEqual({ auto: 16, manualQty: 2 })
  })

  it('tách một dòng gộp thành dòng từng lệnh', () => {
    const lines = expandGroupLine(
      {
        qty: 10,
        manualWeightGram: '3.5',
        materialUnitPrice: '20000',
        laborAmount: '100000',
        stoneAmount: '0',
        otherAmount: '',
        note: ' DH086 ',
        customerCode: '',
      },
      members,
    )
    expect(lines.map((l) => [l.orderCode, l.qty, l.weightGram, l.laborAmount, l.stoneAmount, l.otherAmount])).toEqual([
      ['A094', 5, undefined, '50000', '0', undefined],
      ['A120', 3, undefined, '30000', '0', undefined],
      ['A131', 2, '3.5', '20000', '0', undefined],
    ])
    expect(lines.every((l) => l.materialUnitPrice === '20000' && l.note === 'DH086')).toBe(true)
  })

  it('gộp dòng cùng đơn hàng + cùng đơn giá để hiện / in', () => {
    const base = {
      intakeCode: 'DH086',
      description: 'Nhẫn',
      sizeLabel: null,
      materialUnitPrice: '20000',
      customerCode: null,
      stoneAmount: '0',
      otherAmount: null,
      note: null,
    } as unknown as ShipmentLine
    const merged = mergeShipmentLines([
      { ...base, id: '1', orderCode: 'A094', qty: 5, weightGram: '10', laborAmount: '50000', amount: '250000', costAmount: '1' },
      { ...base, id: '2', orderCode: 'A120', qty: 3, weightGram: '6', laborAmount: '30000', amount: '150000', costAmount: '2' },
      { ...base, id: '3', orderCode: 'A200', intakeCode: 'DH090', qty: 1, weightGram: '2', laborAmount: '1', amount: '1', costAmount: '1' },
    ])
    expect(merged).toHaveLength(2)
    expect(merged[0]).toMatchObject({ qty: 8, weightGram: '16', laborAmount: '80000', amount: '400000', orderCodes: ['A094', 'A120'] })
  })
})

describe('sửa phiếu cũ', () => {
  it('lấy trước lệnh đang có trên phiếu, không đổi sang lệnh mã nhỏ hơn', () => {
    const { parts } = allocateGroup(members, 4, new Set(['A120']))
    expect(parts.map((p) => [p.orderCode, p.qty])).toEqual([
      ['A120', 3],
      ['A094', 1],
    ])
  })
})
