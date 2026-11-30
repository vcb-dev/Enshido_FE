import { Alert, Box, Link, Typography } from '@mui/material'
import { formatCt } from '../api/inventory'
import type { ProductionOrderDetail } from '../api/productionOrders'
import { KcsImages } from './KcsImages'
import { variantForSize, variantLabel } from '../intake/model3dVariants'

/**
 * Đá ước tính theo file 3D (khai ở bước 3D, tính cho cả đơn) — gợi ý thủ kho cấp đá khi giao Vào đá.
 * Giao một phần đơn (phiếu con) thì chia theo tỉ lệ số lượng giao. Kèm ảnh file 3D thợ 3D tải lên
 * để thủ kho biết vị trí, cỡ đá trên mẫu. Đơn nhiều file 3D theo size thì liệt kê đá / 1 sp từng
 * size. Chưa khai đá lẫn chưa có ảnh thì không hiện.
 */
export function StoneEstimateNote({
  order,
  qty,
  sizeLabel,
}: {
  order: Pick<ProductionOrderDetail, 'qty' | 'stoneCount' | 'stoneWeight' | 'model3dUrl' | 'model3dVariants' | 'images'>
  qty: number
  /** Size thủ kho ghi trên phiếu con — khớp một dòng file 3D thì ước tính đá theo đúng size đó. */
  sizeLabel?: string | null
}) {
  const count = order.stoneCount ?? 0
  const weight = Number(order.stoneWeight ?? 0)
  const model3dImages = order.images.filter((image) => image.kind === 'MODEL_3D')
  const hasStone = count > 0 || weight > 0
  if (!hasStone && model3dImages.length === 0) return null
  const describe = (share: number, approx: string) =>
    [
      count > 0 ? `${approx}${Math.round(count * share)} viên` : null,
      weight > 0 ? `${approx}${formatCt(weight * share)}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
  const share = qty > 0 && qty < order.qty ? qty / order.qty : null
  const link = order.model3dUrl?.trim() ?? ''
  const variants = order.model3dVariants ?? []
  const sized = variantForSize(variants, sizeLabel)
  const sizedGram = sized?.stoneWeightPerPieceGram ?? 0

  return (
    <Alert severity="info" sx={{ mt: 1 }}>
      {sized ? (
        <Typography variant="body2" sx={{ mb: 0.5 }}>
          Phiếu này <b>{variantLabel(sized)}</b> · {qty} sp:{' '}
          {sizedGram > 0 ? (
            <b>
              {sized.stoneCountPerPiece ? `${sized.stoneCountPerPiece * qty} viên · ` : null}
              {formatCt(sizedGram * qty)}
            </b>
          ) : (
            <b>không đá</b>
          )}{' '}
          theo file 3D size này.
        </Typography>
      ) : null}
      {hasStone ? (
        <>
          Đá ước tính theo file 3D: <b>{describe(1, '')}</b> cho cả đơn {order.qty} sp.
          {share != null ? (
            <>
              {' '}
              Phần giao {qty} sp: <b>{describe(share, '~')}</b>.
            </>
          ) : null}
        </>
      ) : (
        'Ảnh file 3D của đơn:'
      )}
      {variants.length > 1 ? (
        <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
          {variants.map((row, index) => (
            <li key={index}>
              <Typography variant="body2" component="span">
                {variantLabel(row)} · {row.qty} sp
                {(row.stoneWeightPerPieceGram ?? 0) > 0 ? (
                  <>
                    {' '}· mỗi sp{' '}
                    <b>
                      {row.stoneCountPerPiece ? `${row.stoneCountPerPiece} viên · ` : null}
                      {formatCt(row.stoneWeightPerPieceGram)}
                    </b>
                  </>
                ) : (
                  ' · không đá'
                )}
                {/^https?:\/\//i.test(row.model3dUrl) ? (
                  <>
                    {' '}·{' '}
                    <Link href={row.model3dUrl} target="_blank" rel="noreferrer">
                      file 3D
                    </Link>
                  </>
                ) : null}
              </Typography>
            </li>
          ))}
        </Box>
      ) : null}
      {model3dImages.length > 0 ? (
        <Box sx={{ mt: 0.5 }}>
          <KcsImages images={model3dImages} size={72} title="Ảnh file 3D" />
        </Box>
      ) : null}
      {variants.length <= 1 && /^https?:\/\//i.test(link) ? (
        <Typography variant="caption" sx={{ display: 'block', mt: 0.5 }}>
          <Link href={link} target="_blank" rel="noreferrer">
            Mở file 3D
          </Link>
        </Typography>
      ) : null}
    </Alert>
  )
}
