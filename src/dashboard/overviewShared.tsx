import type { ReactNode } from 'react'
import { Box, Link, Paper, Skeleton, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import type { SxProps, Theme } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'

/** Màu theo vai trò, dùng chung cho thẻ số, thanh công đoạn và biểu đồ của màn Tổng quan. */
export const OVERVIEW_COLOR = {
  /** Số đang xem: kỳ này, đang làm. */
  actual: '#8a5a1f',
  working: '#8a5a1f',
  /** Nền so sánh: kỳ trước, đang chờ. */
  previous: '#dccbb0',
  waiting: '#dccbb0',
  plan: '#a8a69f',
  good: '#2f7d57',
  defect: '#c9694a',
  danger: '#b52c1d',
  warning: '#96600a',
  track: '#efe8dc',
}

/** Bo góc khối của màn Tổng quan (theme mặc định 4px dành cho form / bảng nhập liệu). */
export const CARD_RADIUS = '12px'
export const TILE_RADIUS = '8px'

export const fmt = (value: number) => value.toLocaleString('vi-VN')
export const fmt1 = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 })

export function percent(part: number, total: number) {
  return total ? Math.round((part / total) * 100) : 0
}

/** "15/10" từ "2026-10-15". */
export function dayLabel(key: string) {
  const [, m, d] = key.split('-')
  return `${Number(d)}/${Number(m)}`
}

/** Khung một khối trên trang Tổng quan: tiêu đề + mô tả, nút / chú thích ghim phải. */
export function OverviewCard({
  title,
  subtitle,
  action,
  children,
  sx,
  id,
}: {
  title: string
  subtitle?: ReactNode
  action?: ReactNode
  children: ReactNode
  sx?: SxProps<Theme>
  id?: string
}) {
  return (
    <Paper
      component="section"
      aria-label={title}
      id={id}
      sx={{ p: { xs: 2, md: 2.5 }, minWidth: 0, borderRadius: CARD_RADIUS, scrollMarginTop: 16, ...sx }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ mb: 2, justifyContent: 'space-between', alignItems: { sm: 'flex-start' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h2" sx={{ fontSize: '1rem', fontWeight: 700, lineHeight: 1.4 }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          ) : null}
        </Box>
        {action ? <Box sx={{ flexShrink: 0 }}>{action}</Box> : null}
      </Stack>
      {children}
    </Paper>
  )
}

/** Thanh ngang chia đoạn theo tỉ lệ, không có chữ. Các đoạn cách nhau 2px. */
export function SplitBar({ parts }: { parts: { value: number; color: string }[] }) {
  const shown = parts.filter((part) => part.value > 0)
  return (
    <Box
      aria-hidden
      sx={{ display: 'flex', gap: '2px', height: 6, borderRadius: 3, overflow: 'hidden', bgcolor: shown.length ? 'transparent' : OVERVIEW_COLOR.track }}
    >
      {shown.map((part) => (
        <Box key={part.color} sx={{ flexGrow: part.value, flexBasis: 0, minWidth: 4, bgcolor: part.color }} />
      ))}
    </Box>
  )
}

/** Nhóm nút chọn một, dạng viên thuốc — cuộn ngang khi hẹp. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string; disabled?: boolean }[]
  value: T | null
  onChange: (value: T) => void
  /** Tên nhóm cho trình đọc màn hình. */
  label: string
}) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      aria-label={label}
      onChange={(_, next: T | null) => next && onChange(next)}
      sx={{
        maxWidth: '100%',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        bgcolor: OVERVIEW_COLOR.track,
        borderRadius: TILE_RADIUS,
        p: '3px',
        gap: '2px',
        '& .MuiToggleButton-root': {
          border: 0,
          m: 0,
          px: 1.5,
          minHeight: 30,
          py: 0,
          borderRadius: '6px !important',
          whiteSpace: 'nowrap',
          flexShrink: 0,
          color: 'text.secondary',
          fontWeight: 500,
          '&:hover': { bgcolor: 'rgba(107,69,19,0.08)' },
          '&.Mui-selected, &.Mui-selected:hover': {
            bgcolor: 'background.paper',
            color: 'text.primary',
            fontWeight: 700,
            boxShadow: '0 1px 2px rgba(62,42,14,0.18)',
          },
        },
      }}
    >
      {options.map((option) => (
        <ToggleButton key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

const PILL = {
  success: { bgcolor: '#e4f1e9', color: '#1f6243' },
  warning: { bgcolor: '#fbeccb', color: '#7a4d04' },
  error: { bgcolor: '#fbe3df', color: '#98230f' },
  neutral: { bgcolor: '#f0eadf', color: '#5b4f42' },
} as const

/** Nhãn trạng thái nhỏ trong bảng. */
export function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{
        ...PILL[tone],
        display: 'inline-block',
        px: 1,
        py: '2px',
        borderRadius: 99,
        fontSize: '0.75rem',
        fontWeight: 600,
        lineHeight: 1.5,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </Box>
  )
}

/** Dòng thông báo khi khối không có dữ liệu — nói rõ vì sao trống. */
export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
      {children}
    </Typography>
  )
}

export function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link component={RouterLink} to={to} underline="hover" sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
      {children}
    </Link>
  )
}

/** Thay đổi so với kỳ trước: mũi tên + màu, luôn có chữ đi kèm. */
export function Delta({ value, unit = '%' }: { value: number | null; unit?: string }) {
  if (value == null) {
    return (
      <Typography variant="body2" color="text.secondary">
        Kỳ trước không có số để so
      </Typography>
    )
  }
  const color = value > 0 ? 'success.main' : value < 0 ? 'error.main' : 'text.secondary'
  return (
    <Typography variant="body2" color="text.secondary">
      <Box component="span" sx={{ color, fontWeight: 700 }}>
        {value > 0 ? '▲ ' : value < 0 ? '▼ ' : ''}
        {value === 0 ? 'Bằng' : `${fmt(Math.abs(value))}${unit}`}
      </Box>
      {value === 0 ? ' kỳ trước' : ' so với kỳ trước'}
    </Typography>
  )
}

/** Bảng gọn trong khối Tổng quan: không nền đầu bảng, dòng thoáng, số canh phải. */
export const PLAIN_TABLE_SX: SxProps<Theme> = {
  '& .MuiTableHead-root': { bgcolor: 'transparent' },
  '& .MuiTableCell-root': { px: 1.25, py: 1.1, borderColor: '#eee6d9', fontSize: '0.875rem' },
  '& .MuiTableCell-head': { py: 0.75, color: 'text.secondary', fontSize: '0.8rem', fontWeight: 500, whiteSpace: 'nowrap' },
  '& .MuiTableCell-root:first-of-type': { pl: 0 },
  '& .MuiTableCell-root:last-of-type': { pr: 0 },
  '& .MuiTableBody-root .MuiTableRow-root:last-of-type .MuiTableCell-root': { borderBottom: 0 },
}

export const NUM_CELL = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const

/** Khung chờ nội dung tab Tổng quan, đúng vị trí các khối thật. */
export function OverviewSkeleton() {
  const block = (height: number, key?: number) => (
    <Skeleton key={key} variant="rounded" height={height} sx={{ borderRadius: CARD_RADIUS }} />
  )
  const row = (count: number, height: number, lg: string) => (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', lg } }}>
      {Array.from({ length: count }, (_, i) => block(height, i))}
    </Box>
  )
  return (
    <Stack spacing={2} aria-busy="true" aria-label="Đang tải Tổng quan">
      {block(132)}
      {block(560)}
      {row(5, 112, 'repeat(5, minmax(0, 1fr))')}
      {block(190)}
      {row(2, 290, '1fr 1fr')}
    </Stack>
  )
}
