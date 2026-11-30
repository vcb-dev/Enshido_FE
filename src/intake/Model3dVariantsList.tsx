import { Box, Link, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { formatCt } from '../api/inventory'
import { variantLabel, type Model3dVariant } from './model3dVariants'

function LinkText({ url }: { url: string }) {
  const value = url.trim()
  return /^https?:\/\//i.test(value) ? (
    <Link href={value} target="_blank" rel="noreferrer" sx={{ wordBreak: 'break-all' }}>
      Mở file 3D
    </Link>
  ) : (
    <Box component="span" sx={{ wordBreak: 'break-all' }}>
      {value}
    </Box>
  )
}

function stoneText(row: Model3dVariant) {
  const weight = row.stoneWeightPerPieceGram ?? 0
  if (!(weight > 0)) return 'Không đá'
  return [row.stoneCountPerPiece ? `${row.stoneCountPerPiece} viên` : null, formatCt(weight)].filter(Boolean).join(' · ')
}

/**
 * Link file 3D của đơn: nhiều dòng theo size / kích thước (2026-11-30) thì hiện bảng Size · SL ·
 * đá / 1 sp · link; đơn cũ một link thì hiện một dòng "Link file 3D".
 */
export function Model3dVariantsList({
  variants,
  model3dUrl,
}: {
  variants?: Model3dVariant[] | null
  model3dUrl?: string | null
}) {
  const rows = variants ?? []
  if (rows.length === 0) {
    const link = model3dUrl?.trim()
    if (!link) return null
    return (
      <Typography variant="body2">
        <strong>Link file 3D:</strong>{' '}
        {/^https?:\/\//i.test(link) ? (
          <Link href={link} target="_blank" rel="noreferrer" sx={{ wordBreak: 'break-all' }}>
            {link}
          </Link>
        ) : (
          link
        )}
      </Typography>
    )
  }
  return (
    <Box>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
        File 3D theo size / kích thước
      </Typography>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ '& td, & th': { px: 1, py: 0.5 } }}>
          <TableHead>
            <TableRow>
              <TableCell>Size · Kích thước</TableCell>
              <TableCell align="right">SL</TableCell>
              <TableCell>Đá / 1 sp</TableCell>
              <TableCell>Link 3D</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={index}>
                <TableCell>{variantLabel(row)}</TableCell>
                <TableCell align="right">{row.qty}</TableCell>
                <TableCell>{stoneText(row)}</TableCell>
                <TableCell>
                  <LinkText url={row.model3dUrl} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Box>
  )
}
