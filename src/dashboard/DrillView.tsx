import { useState, type ReactNode } from 'react'
import {
  Alert,
  Box,
  Button,
  Link,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Typography,
} from '@mui/material'
import type { SxProps, Theme } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import { SearchInput } from '../components/ui'
import { foldText } from './drill'
import { EmptyNote, NUM_CELL, PLAIN_TABLE_SX, Segmented, TILE_RADIUS } from './overviewShared'

const PAGE_SIZE = 25
/** Danh sách ngắn hơn ngần này thì nhìn là thấy, không cần ô tìm. */
const SEARCH_FROM = 8

const TABLE_SX: SxProps<Theme> = {
  ...PLAIN_TABLE_SX,
  '& .MuiTableCell-root': { px: { xs: 0.5, sm: 1 }, py: 1, borderColor: '#eee6d9', fontSize: '0.875rem', verticalAlign: 'top' },
  '& .MuiTableCell-root:first-of-type': { pl: 0 },
}

export type DrillColumn<T> = {
  key: string
  header: string
  num?: boolean
  /** Ẩn trên điện thoại. */
  wide?: boolean
  render: (row: T) => ReactNode
}

export type DrillFilter = {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}

/** Thân ngăn chi tiết: số tổng, nút lọc, ô tìm, bảng phân trang. Số tổng luôn là của danh sách đang lọc. */
export function DrillView<T>({
  summary,
  filters = [],
  loading,
  error,
  onRetry,
  rows,
  rowKey,
  columns,
  searchText,
  empty,
  note,
  links,
}: {
  summary: { label: string; value: string }[]
  filters?: DrillFilter[]
  loading?: boolean
  error?: Error | null
  onRetry?: () => void
  rows: readonly T[]
  rowKey: (row: T) => string
  columns: DrillColumn<T>[]
  searchText: (row: T) => (string | null | undefined)[]
  empty: string
  note?: string
  /** Màn liên quan để xử lý tiếp. */
  links?: { to: string; label: string }[]
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const keyword = foldText(search.trim())
  const shown = keyword
    ? rows.filter((row) => foldText(searchText(row).filter(Boolean).join(' ')).includes(keyword))
    : rows
  const lastPage = Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1)
  const current = Math.min(page, lastPage)

  return (
    <Stack spacing={2}>
      {filters
        .filter((filter) => filter.options.length > 1)
        .map((filter) => (
          <Box key={filter.label}>
            <Segmented
              label={filter.label}
              options={filter.options}
              value={filter.value}
              onChange={(value) => {
                setPage(0)
                filter.onChange(value)
              }}
            />
          </Box>
        ))}
      {error ? (
        <Alert
          severity="error"
          action={
            onRetry ? (
              <Button color="inherit" onClick={onRetry}>
                Thử lại
              </Button>
            ) : null
          }
        >
          Không tải được chi tiết: {error.message}
        </Alert>
      ) : loading ? (
        <Stack spacing={1} aria-busy="true" aria-label="Đang tải chi tiết">
          <Skeleton variant="rounded" height={64} />
          <Skeleton variant="rounded" height={280} />
        </Stack>
      ) : (
        <>
          <Box
            sx={{
              display: 'grid',
              gap: 1.25,
              gridTemplateColumns: `repeat(auto-fit, minmax(${summary.length > 3 ? 120 : 140}px, 1fr))`,
            }}
          >
            {summary.map((item) => (
              <Box key={item.label} sx={{ px: 1.75, py: 1.25, minWidth: 0, borderRadius: TILE_RADIUS, bgcolor: 'action.hover' }}>
                <Typography variant="body2" color="text.secondary">
                  {item.label}
                </Typography>
                <Typography
                  sx={{ fontSize: '1.375rem', lineHeight: 1.35, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                >
                  {item.value}
                </Typography>
              </Box>
            ))}
          </Box>
          {note ? (
            <Typography variant="body2" color="text.secondary">
              {note}
            </Typography>
          ) : null}
          {rows.length > SEARCH_FROM ? (
            <SearchInput
              value={search}
              onChange={(value) => {
                setSearch(value)
                setPage(0)
              }}
              delay={150}
              placeholder="Tìm mã, sản phẩm, người…"
              sx={{ width: '100%' }}
            />
          ) : null}
          {shown.length === 0 ? (
            <EmptyNote>{rows.length ? 'Không có dòng nào khớp từ khoá.' : empty}</EmptyNote>
          ) : (
            <Box>
              <TableContainer>
                <Table size="small" sx={TABLE_SX}>
                  <TableHead>
                    <TableRow>
                      {columns.map((column) => (
                        <TableCell
                          key={column.key}
                          sx={{ ...(column.num ? NUM_CELL : {}), ...(column.wide ? { display: { xs: 'none', sm: 'table-cell' } } : {}) }}
                        >
                          {column.header}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((row) => (
                      <TableRow key={rowKey(row)} hover>
                        {columns.map((column) => (
                          <TableCell
                            key={column.key}
                            sx={{ ...(column.num ? NUM_CELL : {}), ...(column.wide ? { display: { xs: 'none', sm: 'table-cell' } } : {}) }}
                          >
                            {column.render(row)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              {shown.length > PAGE_SIZE ? (
                <TablePagination
                  component="div"
                  count={shown.length}
                  page={current}
                  onPageChange={(_, next) => setPage(next)}
                  rowsPerPage={PAGE_SIZE}
                  rowsPerPageOptions={[]}
                  labelDisplayedRows={({ from, to, count }) => `${from}–${to} / ${count} dòng`}
                />
              ) : null}
            </Box>
          )}
        </>
      )}
      {links?.length ? (
        <Stack direction="row" sx={{ gap: 2, flexWrap: 'wrap' }}>
          {links.map((link) => (
            <Link key={link.to} component={RouterLink} to={link.to} underline="hover" sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
              {link.label}
            </Link>
          ))}
        </Stack>
      ) : null}
    </Stack>
  )
}

/** Mã phiếu / lệnh dạng link, dưới là mã DH và tên sản phẩm. */
export function PlaceCell({
  code,
  isTicket,
  orderCode,
  productName,
}: {
  code: string
  isTicket: boolean
  orderCode?: string | null
  productName?: string | null
}) {
  return (
    <>
      <Link
        component={RouterLink}
        to={`/${isTicket ? 'tickets' : 'orders'}/${code}`}
        underline="hover"
        sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
      >
        {code}
      </Link>
      <Caption>{[orderCode, productName].filter(Boolean).join(' · ')}</Caption>
    </>
  )
}

export function Caption({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <Typography variant="caption" color="text.secondary" component="div" sx={{ overflowWrap: 'anywhere' }}>
      {children}
    </Typography>
  )
}
