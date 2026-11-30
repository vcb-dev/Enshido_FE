import { ctToGram, gramToCt } from '../api/inventory'

/**
 * Một dòng file 3D theo size / kích thước (2026-11-30). Đá ghi cho 1 sản phẩm, TL theo g.
 * Tổng SL các dòng = SL đơn; đá cả đơn = Σ(đá 1 sp × SL dòng).
 */
export type Model3dVariant = {
  sizeLabel: string | null
  size: string | null
  model3dUrl: string
  qty: number
  stoneCountPerPiece: number | null
  stoneWeightPerPieceGram: number | null
}

/** Dòng trên form File 3D — ô nhập dạng chuỗi, TL đá theo ct. */
export type Model3dVariantRow = {
  sizeLabel: string
  size: string
  model3dUrl: string
  qty: string
  stoneCount: string
  stoneWeightCt: string
}

export function emptyVariantRow(qty = ''): Model3dVariantRow {
  return { sizeLabel: '', size: '', model3dUrl: '', qty, stoneCount: '', stoneWeightCt: '' }
}

/**
 * Dòng điền sẵn khi mở form: đơn đã có dòng 3D thì lấy lại; đơn cũ một link thì dựng một dòng từ
 * Size / Kích thước trên đơn, link cũ và đá 1 sp (`stoneCount3d` / `stoneWeight3dCt` của StoneSpecs).
 */
export function variantRowsOf(
  order: {
    qty: number
    sizeLabel?: string | null
    size?: string | null
    model3dUrl?: string | null
    model3dVariants?: Model3dVariant[] | null
  } | null,
  perPiece: { stoneCount3d: string; stoneWeight3dCt: string },
): Model3dVariantRow[] {
  const saved = order?.model3dVariants ?? []
  if (saved.length > 0) {
    return saved.map((row) => ({
      sizeLabel: row.sizeLabel ?? '',
      size: row.size ?? '',
      model3dUrl: row.model3dUrl,
      qty: String(row.qty),
      stoneCount: row.stoneCountPerPiece != null && row.stoneCountPerPiece > 0 ? String(row.stoneCountPerPiece) : '',
      stoneWeightCt:
        row.stoneWeightPerPieceGram != null && row.stoneWeightPerPieceGram > 0
          ? gramToCt(String(row.stoneWeightPerPieceGram))
          : '',
    }))
  }
  return [
    {
      sizeLabel: order?.sizeLabel?.trim() ?? '',
      size: order?.size?.trim() ?? '',
      model3dUrl: order?.model3dUrl?.trim() ?? '',
      qty: order ? String(order.qty) : '',
      stoneCount: perPiece.stoneCount3d,
      stoneWeightCt: perPiece.stoneWeight3dCt,
    },
  ]
}

/** Dòng gửi API. Đơn không có đá: mọi dòng 0 viên / 0 g để bỏ khâu Vào đá. */
export function variantsPayload(rows: Model3dVariantRow[], hasStone: boolean): Model3dVariant[] {
  return rows.map((row) => ({
    sizeLabel: row.sizeLabel.trim() || null,
    size: row.size.trim() || null,
    model3dUrl: row.model3dUrl.trim(),
    qty: Number(row.qty),
    stoneCountPerPiece: hasStone ? (row.stoneCount === '' || Number(row.stoneCount) === 0 ? null : Number(row.stoneCount)) : 0,
    stoneWeightPerPieceGram: hasStone ? Number(ctToGram(row.stoneWeightCt)) : 0,
  }))
}

function round4(value: number) {
  return Math.round(value * 10_000) / 10_000
}

/** Tổng SL + đá cả đơn của các dòng đang nhập — hiện ngay dưới bảng. */
export function variantTotals(rows: Model3dVariantRow[]) {
  let qty = 0
  let count = 0
  let countKnown = true
  let ct = 0
  for (const row of rows) {
    const rowQty = Number(row.qty) || 0
    qty += rowQty
    const rowCt = Number(row.stoneWeightCt) || 0
    ct += rowCt * rowQty
    if (rowCt > 0) {
      if (row.stoneCount === '' || !(Number(row.stoneCount) > 0)) countKnown = false
      else count += Number(row.stoneCount) * rowQty
    }
  }
  return { qty, ct: round4(ct), count: countKnown && count > 0 ? count : null }
}

/** Nhãn một dòng: "Size 10 · 18 mm"; không ghi gì thì "—". */
export function variantLabel(row: Pick<Model3dVariant, 'sizeLabel' | 'size'>) {
  return [row.sizeLabel, row.size].filter((part) => part?.trim()).join(' · ') || '—'
}

/** Các nhãn size gợi ý cho ô Size phiếu con (không trùng, bỏ dòng không ghi size). */
export function sizeOptionsOf(variants: Model3dVariant[] | null | undefined): string[] {
  const labels = (variants ?? []).map(variantLabel).filter((label) => label !== '—')
  return [...new Set(labels)]
}

/**
 * Gợi ý chia phiếu con theo size: đơn có từ 2 dòng 3D và tổng SL các dòng khớp SL đơn (lô tách /
 * lệnh bù mang SL của đơn gốc nên không khớp) → mỗi size một phiếu. Không gợi ý được thì null.
 */
export function sizeSplitSuggestion(order: { qty: number; model3dVariants?: Model3dVariant[] | null }) {
  const variants = order.model3dVariants ?? []
  if (variants.length < 2) return null
  if (variants.reduce((sum, row) => sum + row.qty, 0) !== order.qty) return null
  return variants.map((row) => ({ sizeLabel: variantLabel(row) === '—' ? '' : variantLabel(row), qty: row.qty }))
}

/** Dòng 3D khớp size thủ kho ghi trên phiếu con (so không phân biệt hoa thường). */
export function variantForSize(
  variants: Model3dVariant[] | null | undefined,
  sizeLabel: string | null | undefined,
): Model3dVariant | null {
  const key = sizeLabel?.trim().toLowerCase()
  if (!key) return null
  return (variants ?? []).find((row) => variantLabel(row).toLowerCase() === key) ?? null
}
