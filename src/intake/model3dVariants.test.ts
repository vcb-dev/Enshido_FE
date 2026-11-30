import { describe, expect, it } from 'vitest'
import {
  sizeOptionsOf,
  sizeSplitSuggestion,
  variantForSize,
  variantRowsOf,
  variantsPayload,
  variantTotals,
  variantLabel,
  type Model3dVariant,
  type Model3dVariantRow,
} from './model3dVariants'

const row = (over: Partial<Model3dVariantRow> = {}): Model3dVariantRow => ({
  sizeLabel: 'Size 10',
  size: '',
  model3dUrl: 'https://drive/10',
  qty: '5',
  stoneCount: '3',
  stoneWeightCt: '0.3',
  ...over,
})

describe('variantRowsOf — điền sẵn form File 3D', () => {
  it('đơn cũ một link: dựng một dòng từ Size / Kích thước + đá 1 sp', () => {
    expect(
      variantRowsOf(
        { qty: 8, sizeLabel: 'Size 12', size: '18 mm', model3dUrl: 'https://old' },
        { stoneCount3d: '4', stoneWeight3dCt: '0.5' },
      ),
    ).toEqual([
      { sizeLabel: 'Size 12', size: '18 mm', model3dUrl: 'https://old', qty: '8', stoneCount: '4', stoneWeightCt: '0.5' },
    ])
  })

  it('đơn đã có dòng 3D: lấy lại, TL g → ct', () => {
    const rows = variantRowsOf(
      {
        qty: 3,
        model3dVariants: [
          { sizeLabel: 'S', size: null, model3dUrl: 'https://a', qty: 3, stoneCountPerPiece: 2, stoneWeightPerPieceGram: 0.1 },
        ],
      },
      { stoneCount3d: '', stoneWeight3dCt: '' },
    )
    expect(rows[0]).toMatchObject({ sizeLabel: 'S', size: '', qty: '3', stoneCount: '2', stoneWeightCt: '0.5' })
  })
})

describe('variantsPayload', () => {
  it('có đá: ct → g, số viên trống = null', () => {
    expect(variantsPayload([row({ stoneCount: '' })], true)).toEqual([
      {
        sizeLabel: 'Size 10',
        size: null,
        model3dUrl: 'https://drive/10',
        qty: 5,
        stoneCountPerPiece: null,
        stoneWeightPerPieceGram: 0.06,
      },
    ])
  })

  it('không có đá: mọi dòng 0 viên / 0 g', () => {
    expect(variantsPayload([row()], false)[0]).toMatchObject({ stoneCountPerPiece: 0, stoneWeightPerPieceGram: 0 })
  })
})

describe('variantTotals', () => {
  it('cộng SL + đá cả đơn = Σ(đá 1 sp × SL)', () => {
    expect(variantTotals([row(), row({ sizeLabel: 'Size 12', qty: '3', stoneCount: '4', stoneWeightCt: '0.4' })])).toEqual({
      qty: 8,
      ct: 2.7,
      count: 27,
    })
  })

  it('dòng có đá thiếu số viên thì không ra tổng số viên', () => {
    expect(variantTotals([row({ stoneCount: '' })]).count).toBeNull()
  })
})

describe('variantLabel', () => {
  it('ghép Size · Kích thước, trống thì —', () => {
    expect(variantLabel({ sizeLabel: 'Size 10', size: '18 mm' })).toBe('Size 10 · 18 mm')
    expect(variantLabel({ sizeLabel: null, size: null })).toBe('—')
  })
})

const variant = (over: Partial<Model3dVariant> = {}): Model3dVariant => ({
  sizeLabel: 'Size 10',
  size: null,
  model3dUrl: 'https://drive/10',
  qty: 5,
  stoneCountPerPiece: 3,
  stoneWeightPerPieceGram: 0.06,
  ...over,
})

describe('gợi ý chia phiếu con theo size', () => {
  const variants = [variant(), variant({ sizeLabel: 'Size 12', qty: 3 })]

  it('tổng SL các dòng khớp SL đơn → mỗi size một phiếu', () => {
    expect(sizeSplitSuggestion({ qty: 8, model3dVariants: variants })).toEqual([
      { sizeLabel: 'Size 10', qty: 5 },
      { sizeLabel: 'Size 12', qty: 3 },
    ])
  })

  it('lô tách / lệnh bù (SL khác đơn gốc) hoặc một size thì không gợi ý', () => {
    expect(sizeSplitSuggestion({ qty: 4, model3dVariants: variants })).toBeNull()
    expect(sizeSplitSuggestion({ qty: 5, model3dVariants: [variant()] })).toBeNull()
  })

  it('ô Size gợi ý các nhãn file 3D, khớp không phân biệt hoa thường', () => {
    expect(sizeOptionsOf(variants)).toEqual(['Size 10', 'Size 12'])
    expect(variantForSize(variants, ' size 12 ')?.qty).toBe(3)
    expect(variantForSize(variants, 'Size 10 + 12')).toBeNull()
  })
})
