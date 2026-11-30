import { Alert, Typography } from '@mui/material'
import { formatCt, formatQty } from '../api/inventory'
import type { stone3dMismatch } from './stoneReturn'

/**
 * Cảnh báo TL đá 3D lệch đá thực tế (cấp − gói thừa). Hao hụt Vào đá tính theo đá thực tế
 * (2026-11-30), nên đây chỉ nhắc rà lại: file 3D khai sai (nhầm ct/g, thiếu loại đá, sai size) hoặc
 * gói đá thừa cân / ghi sai. Dùng ở QC cân lại và thủ kho xác nhận Vào đá.
 */
export function Stone3dMismatchAlert({ mismatch }: { mismatch: NonNullable<ReturnType<typeof stone3dMismatch>> }) {
  const lighter = mismatch.diffGram < 0
  return (
    <Alert severity="warning" sx={{ py: 0.5 }}>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        TL đá 3D lệch đá thực tế {formatQty(String(Math.abs(mismatch.diffPercent)))}%
      </Typography>
      <Typography variant="body2">
        TL đá theo file 3D: <b>{formatCt(String(mismatch.stone3dGram))}</b> (
        {formatQty(String(mismatch.stone3dGram))} g) · đá thực tế (cấp − gói thừa):{' '}
        <b>{formatCt(String(mismatch.actualGram))}</b> ({formatQty(String(mismatch.actualGram))} g).
      </Typography>
      <Typography variant="body2">
        {lighter ? 'Đá gắn thật nặng hơn file 3D.' : 'Đá gắn thật nhẹ hơn file 3D.'} Hao hụt tính theo đá thực
        tế — kiểm tra lại gói đá thừa vừa cân và TL đá trên file 3D (theo 1 sp, đơn vị ct) trước khi lưu.
      </Typography>
    </Alert>
  )
}
