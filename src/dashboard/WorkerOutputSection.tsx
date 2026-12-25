import { useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Skeleton,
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
import { getWorkerOutputApi, LOSS_STAGE_LABEL } from '../api/lossReports'
import { SelectInput } from '../components/ui'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'
import type { DrillSpec } from './drill'
import { DrillArea, DrillNumber } from './DrillTrigger'
import { recentMonths, summarizeOutput } from './overviewMetrics'
import {
  CardLink,
  EmptyNote,
  fmt,
  fmt1,
  NUM_CELL,
  OverviewCard,
  PLAIN_TABLE_SX,
  Segmented,
  TILE_RADIUS,
} from './overviewShared'

const fmt2 = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })

/**
 * Sản lượng và hao hụt bạc của từng thợ trong tháng. Chỉ thủ kho / kế toán / admin xem (như Báo cáo hao
 * hụt) — nơi gọi tự kiểm quyền.
 */
export function WorkerOutputSection({ today }: { today: string }) {
  const months = recentMonths(today, 3)
  const [picked, setPicked] = useState<string | null>(null)
  const month = picked && months.includes(picked) ? picked : months[months.length - 1]
  const [worker, setWorker] = useState('')
  const report = useQuery({
    queryKey: ['loss-reports', 'worker-output', month],
    queryFn: () => getWorkerOutputApi(month),
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })
  const rows = useMemo(() => report.data?.rows ?? [], [report.data])
  const workers = useMemo(
    () => [...new Map(rows.map((row) => [row.workerKey, row.workerName])).entries()],
    [rows],
  )
  const selected = workers.some(([key]) => key === worker) ? worker : ''
  const summary = summarizeOutput(rows, selected || null)
  const drill: DrillSpec = { kind: 'output', month, worker: selected || undefined }

  return (
    <OverviewCard
      title="Sản lượng từng thợ theo tháng"
      subtitle="SL đạt QC nhận lại; hao hụt bạc chưa trừ mạt trả cuối tuần"
      action={
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Segmented
            label="Tháng"
            options={months.map((key) => ({ value: key, label: `Tháng ${Number(key.slice(5))}` }))}
            value={month}
            onChange={setPicked}
          />
          <Box sx={{ width: 190 }}>
            <SelectInput
              size="small"
              label="Thợ"
              displayEmpty
              placeholder="Tất cả thợ"
              clearable
              options={workers.map(([value, label]) => ({ value, label }))}
              value={selected}
              onChange={(value) => setWorker(value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Box>
        </Stack>
      }
    >
      {report.isError ? (
        <Alert severity="error">Không tải được sản lượng thợ: {report.error.message}</Alert>
      ) : !report.data ? (
        <Skeleton variant="rounded" height={240} />
      ) : summary.rows.length === 0 ? (
        <EmptyNote>Chưa có thợ nào hoàn thành hàng trong tháng {Number(month.slice(5))}.</EmptyNote>
      ) : (
        <Box sx={{ opacity: report.isPlaceholderData ? 0.6 : 1 }}>
          <Box
            sx={{
              display: 'grid',
              gap: 1.25,
              mb: 2,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
            }}
          >
            <Tile label="Đang xem" value={selected ? workers.find(([key]) => key === selected)![1] : 'Cả xưởng'} />
            {/* Một sản phẩm qua nhiều khâu được tính ở từng khâu nên là lượt, không phải số hàng ra xưởng. */}
            <Tile to={drill} label="Sản lượng trong tháng" value={`${fmt(summary.qty)} lượt sp`} />
            <Tile to={drill} label="Số lệnh đã làm" value={fmt(summary.orders)} />
            <Tile
              to={summary.lossGram == null ? null : { ...drill, show: 'loss' }}
              label="Hao hụt bạc"
              value={
                summary.lossGram == null
                  ? '—'
                  : `${fmt1(summary.lossGram)} g${summary.lossPercent == null ? '' : ` · ${fmt2(summary.lossPercent)}%`}`
              }
            />
          </Box>
          <TableContainer sx={{ maxHeight: 460 }}>
            <Table size="small" stickyHeader sx={{ ...PLAIN_TABLE_SX, '& .MuiTableCell-stickyHeader': { bgcolor: 'background.paper' } }}>
              <TableHead>
                <TableRow>
                  <TableCell>Thợ</TableCell>
                  <TableCell>Khâu</TableCell>
                  <TableCell sx={{ ...NUM_CELL, display: { xs: 'none', sm: 'table-cell' } }}>Số lệnh</TableCell>
                  <TableCell sx={NUM_CELL}>Sản lượng (sp)</TableCell>
                  <TableCell sx={{ ...NUM_CELL, display: { xs: 'none', sm: 'table-cell' } }}>Hao hụt (g)</TableCell>
                  <TableCell sx={NUM_CELL}>Tỷ lệ hao hụt</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {summary.rows.map((row, index) => {
                  const over =
                    row.lossPercent != null &&
                    row.limitPercent != null &&
                    Number(row.lossPercent) > Number(row.limitPercent)
                  const cell: DrillSpec = { kind: 'output', month, worker: row.workerKey, stage: row.stage }
                  const lossCell = row.lossGram == null ? null : { ...cell, show: 'loss' }
                  const repeated = index > 0 && summary.rows[index - 1].workerKey === row.workerKey
                  return (
                    <TableRow key={`${row.workerKey}-${row.stage}`} hover>
                      <TableCell sx={{ fontWeight: 600, color: repeated ? 'text.secondary' : undefined }}>
                        {row.workerName}
                      </TableCell>
                      <TableCell>{LOSS_STAGE_LABEL[row.stage]}</TableCell>
                      <TableCell sx={{ ...NUM_CELL, display: { xs: 'none', sm: 'table-cell' } }}>
                        <DrillNumber to={row.qty ? cell : null}>{fmt(row.orderIds.length)}</DrillNumber>
                      </TableCell>
                      <TableCell sx={{ ...NUM_CELL, fontWeight: 700 }}>
                        <DrillNumber to={row.qty ? cell : null}>{fmt(row.qty)}</DrillNumber>
                      </TableCell>
                      <TableCell sx={{ ...NUM_CELL, display: { xs: 'none', sm: 'table-cell' } }}>
                        <DrillNumber to={lossCell}>{row.lossGram == null ? '—' : fmt2(Number(row.lossGram))}</DrillNumber>
                      </TableCell>
                      <TableCell sx={NUM_CELL}>
                        {row.lossPercent == null ? (
                          '—'
                        ) : (
                          <>
                            <Box component="span" sx={{ fontWeight: 700, color: over ? 'error.main' : undefined }}>
                              <DrillNumber to={lossCell}>{fmt2(Number(row.lossPercent))}%</DrillNumber>
                            </Box>
                            {over ? (
                              <Typography variant="caption" component="div" sx={{ color: 'error.main' }}>
                                vượt mức {fmt2(Number(row.limitPercent))}%
                              </Typography>
                            ) : null}
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <Stack direction="row" sx={{ mt: 1.5, columnGap: 3, rowGap: 1, flexWrap: 'wrap' }}>
            <CardLink
              to={`/?${new URLSearchParams({ tab: 'worker-orders', month, ...(selected ? { worker: selected } : {}) })}`}
            >
              Xem từng đơn thợ đã làm
            </CardLink>
            <CardLink to="/loss-report">Mở báo cáo hao hụt theo tuần</CardLink>
          </Stack>
        </Box>
      )}
    </OverviewCard>
  )
}

function Tile({ to = null, label, value }: { to?: DrillSpec | null; label: string; value: string }) {
  return (
    <DrillArea to={to} sx={{ px: 1.75, py: 1.25, borderRadius: TILE_RADIUS, bgcolor: 'action.hover' }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography
        sx={{ fontSize: '1.125rem', lineHeight: 1.35, fontWeight: 700, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}
      >
        {value}
      </Typography>
    </DrillArea>
  )
}
