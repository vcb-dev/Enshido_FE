import { useState } from 'react'
import {
  Alert,
  Box,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { formatCt } from '../api/inventory'
import { getBrokenStonesApi, type BrokenStoneCell } from '../api/productionOrders'
import { AutocompleteInput, DateField, TableSkeleton } from '../components/ui'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'
import type { DrillSpec } from './drill'
import { DrillNumber } from './DrillTrigger'

const pad = (n: number) => String(n).padStart(2, '0')

/** Đầu tháng → hôm nay theo giờ máy (YYYY-MM-DD). */
function thisMonth() {
  const now = new Date()
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  return { from: `${ym}-01`, to: `${ym}-${pad(now.getDate())}` }
}

/** "2026-12" → "T12/2026". */
const monthLabel = (month: string) => `T${Number(month.slice(5, 7))}/${month.slice(0, 4)}`

/** "2026-12-03" → "03/12/2026". */
const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`

const NUM = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const

/** Cột tên thợ ghim trái khi cuộn ngang. */
const STICKY_START_SX = {
  position: 'sticky',
  left: 0,
  zIndex: 1,
  bgcolor: 'background.paper',
  borderRight: '1px solid #e9e0d4',
} as const

function Cell({ cell, bold, to }: { cell: BrokenStoneCell | undefined; bold?: boolean; to: DrillSpec }) {
  const empty = !cell || (cell.count === 0 && Number(cell.weight) === 0)
  return (
    <TableCell sx={{ ...NUM, fontWeight: bold ? 700 : undefined, color: empty ? 'text.disabled' : undefined }}>
      {empty ? (
        '—'
      ) : (
        <DrillNumber to={to}>
          {cell.count > 0 ? `${cell.count} viên` : ''}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            {formatCt(cell.weight)}
          </Typography>
        </DrillNumber>
      )}
    </TableCell>
  )
}

/**
 * Tab Đá vỡ: đá thợ làm vỡ / hỏng ở Vào đá (QC ghi lúc nhận lại, bỏ luôn không về kho), tổng hợp
 * theo thợ, mỗi tháng một cột, kèm danh sách từng lần ghi.
 */
export function BrokenStonePanel() {
  const [range, setRange] = useState(thisMonth)
  const [workerFilter, setWorkerFilter] = useState<string>('all')
  const { from, to } = range
  const validRange = Boolean(from && to && from <= to)

  const report = useQuery({
    queryKey: ['production-orders', 'broken-stones', from, to],
    queryFn: () => getBrokenStonesApi({ from, to }),
    enabled: validRange,
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })
  const data = report.data
  const workers = (data?.workers ?? []).filter((row) => workerFilter === 'all' || row.workerKey === workerFilter)
  const selected = workerFilter === 'all' ? null : workers[0]
  const drill: DrillSpec = { kind: 'broken', from, to }
  const items = (data?.items ?? []).filter((item) => !selected || item.workerKey === selected.workerKey)

  return (
    <Stack spacing={2}>
      <Paper sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
          sx={{ mb: 1.5, justifyContent: 'space-between', alignItems: { md: 'flex-start' } }}
        >
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              Đá vỡ theo thợ
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Đá thợ làm vỡ / hỏng ở khâu Vào đá — QC ghi lúc nhận lại, không nhập lại kho · tính theo ngày QC nhận
              lại
            </Typography>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gap: 1,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(150px, 1fr))' },
            }}
          >
            <DateField
              size="small"
              label="Từ ngày"
              value={from}
              onChange={(value) => setRange((prev) => ({ ...prev, from: value }))}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: to || undefined } }}
            />
            <DateField
              size="small"
              label="Đến ngày"
              value={to}
              onChange={(value) => setRange((prev) => ({ ...prev, to: value }))}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: from || undefined } }}
            />
            <AutocompleteInput
              label="Thợ"
              placeholder="Tất cả thợ"
              options={data?.workers ?? []}
              value={(data?.workers ?? []).find((row) => row.workerKey === workerFilter) ?? null}
              onChange={(row) => setWorkerFilter(row?.workerKey ?? 'all')}
              getOptionLabel={(row) => row.workerName}
              isOptionEqualToValue={(option, value) => option.workerKey === value.workerKey}
              noOptionsText="Không có thợ nào"
            />
          </Box>
        </Stack>

        {!validRange ? (
          <Alert severity="warning">Chọn ngày bắt đầu không sau ngày kết thúc.</Alert>
        ) : report.isError ? (
          <Alert severity="error">Không tải được báo cáo đá vỡ: {report.error.message}</Alert>
        ) : !data ? (
          <TableSkeleton />
        ) : data.workers.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
            Không có đá vỡ trong khoảng ngày này.
          </Typography>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ '& td, & th': { px: 1.25, py: 0.75 } }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={STICKY_START_SX}>Thợ</TableCell>
                  {data.months.map((month) => (
                    <TableCell key={month} sx={NUM}>
                      {monthLabel(month)}
                    </TableCell>
                  ))}
                  <TableCell sx={{ ...NUM, fontWeight: 700 }}>Tổng</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {workers.map((row) => (
                  <TableRow key={row.workerKey} hover>
                    <TableCell sx={{ ...STICKY_START_SX, fontWeight: 600 }}>{row.workerName}</TableCell>
                    {data.months.map((month) => (
                      <Cell key={month} cell={row.months[month]} to={{ ...drill, worker: row.workerKey, month }} />
                    ))}
                    <Cell cell={row.total} bold to={{ ...drill, worker: row.workerKey }} />
                  </TableRow>
                ))}
                {!selected ? (
                  <TableRow>
                    <TableCell sx={{ ...STICKY_START_SX, fontWeight: 700 }}>Tổng</TableCell>
                    {data.months.map((month) => (
                      <Cell key={month} cell={data.monthTotals[month]} bold to={{ ...drill, month }} />
                    ))}
                    <Cell cell={data.total} bold to={drill} />
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {data && items.length > 0 ? (
        <Paper sx={{ p: { xs: 1.5, sm: 2 } }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
            Chi tiết từng lần ghi ({items.length})
          </Typography>
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ '& td, & th': { px: 1.25, py: 0.75 } }}>
              <TableHead>
                <TableRow>
                  <TableCell>Ngày QC</TableCell>
                  <TableCell>Thợ</TableCell>
                  <TableCell>Phiếu</TableCell>
                  <TableCell>Mã đá</TableCell>
                  <TableCell sx={NUM}>Số viên</TableCell>
                  <TableCell sx={NUM}>TL vỡ</TableCell>
                  <TableCell>QC ghi</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((item, index) => (
                  <TableRow key={`${item.ticketCode}-${item.materialLabel}-${index}`} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{dayLabel(item.day)}</TableCell>
                    <TableCell>{item.workerName}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.ticketCode}</TableCell>
                    <TableCell>{item.materialLabel}</TableCell>
                    <TableCell sx={NUM}>{item.count ?? '—'}</TableCell>
                    <TableCell sx={NUM}>{formatCt(item.weight)}</TableCell>
                    <TableCell>{item.qcName ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ) : null}
    </Stack>
  )
}
