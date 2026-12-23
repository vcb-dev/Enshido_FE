import { Box, ButtonBase, Tooltip, Typography } from '@mui/material'

const SIZE = 148
const STROKE = 24
const R = (SIZE - STROKE) / 2
const C = 2 * Math.PI * R
/** Khe 2px giữa hai cung kề nhau. */
const GAP = 2

export type DonutSegment = { key: string; value: number; color: string; title: string }

/** Vòng tròn chia phần, tổng ở giữa. Bấm một cung hoặc bấm vào giữa để mở chi tiết. */
export function DonutRing({
  segments,
  value,
  unit,
  alt,
  label,
  onSelect,
}: {
  segments: readonly DonutSegment[]
  /** Số tổng ghi giữa vòng. */
  value: string
  unit: string
  /** Nhãn đọc màn hình của vòng tròn. */
  alt: string
  /** Tên nút giữa vòng cho trình đọc màn hình. */
  label: string
  /** Không có `key` = bấm vào giữa vòng. */
  onSelect: (key?: string) => void
}) {
  const shown = segments.filter((segment) => segment.value > 0)
  const total = shown.reduce((sum, segment) => sum + segment.value, 0)
  let offset = 0
  return (
    <Box sx={{ position: 'relative', width: SIZE, height: SIZE, flexShrink: 0 }}>
      <svg width={SIZE} height={SIZE} role="img" aria-label={alt}>
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {shown.map((segment) => {
            const length = (segment.value / total) * C
            const start = offset
            offset += length
            const visible = shown.length > 1 ? Math.max(1, length - GAP) : length
            return (
              <Tooltip key={segment.key} title={segment.title} arrow>
                <circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={R}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={STROKE}
                  strokeDasharray={`${visible} ${C - visible}`}
                  strokeDashoffset={-start}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelect(segment.key)}
                />
              </Tooltip>
            )
          })}
        </g>
      </svg>
      <ButtonBase
        aria-label={label}
        onClick={() => onSelect()}
        sx={{ position: 'absolute', inset: STROKE + 4, borderRadius: '50%', flexDirection: 'column', '&:hover': { bgcolor: 'action.hover' } }}
      >
        <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.1 }}>{value}</Typography>
        <Typography variant="caption" color="text.secondary">
          {unit}
        </Typography>
      </ButtonBase>
    </Box>
  )
}
