import { Fragment, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  IconButton,
  Link,
  Paper,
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
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
import { getWorkerOrdersApi, LOSS_METAL_LABEL, LOSS_STAGE_LABEL } from '../api/lossReports'
import { SearchInput, SelectInput, SummaryStat, TableSkeleton } from '../components/ui'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'
import { isOver, todayKey } from './lossReport'
import { recentMonths } from './overviewMetrics'
import { CardLink, dayLabel, EmptyNote, fmt, NUM_CELL, OverviewCard } from './overviewShared'
import {
  filterWorkerOrders,
  ORDER_STAGES,
  summarizeWorkerOrders,
  workerOrderSheets,
  type WorkerOrderRow,
} from './workerOrders'
import { downloadXlsx } from './xlsx'

const PAGE_SIZE = 50
const MONTHS = 12

const gram = (value: string | number | null) =>
  value == null ? '—' : Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const percentText = (value: string | number | null) => (value == null ? '—' : `${gram(value)}%`)
const monthLabel = (month: string) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`

const rowKeyOf = (row: WorkerOrderRow) => [row.workerKey, row.stage, row.orderCode, row.metal].join('|')

/**
 * Tab Đơn theo thợ: trong một tháng mỗi thợ làm những đơn nào ở từng khâu, SL đạt và hao hụt từng đơn. Bấm
 * mở một dòng để xem từng phiếu. Bộ lọc nằm trên URL nên gửi link hay bấm Back vẫn giữ.
 */
export function WorkerOrdersPanel() {
  const [params, setParams] = useSearchParams()
  const months = recentMonths(todayKey(), MONTHS).reverse()
  const month = months.find((key) => key === params.get('month')) ?? months[0]
  const stage = ORDER_STAGES.find((key) => key === params.get('stage')) ?? ''
  const worker = params.get('worker') ?? ''
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())

  const patch = (key: string, value: string) => {
    setPage(0)
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const report = useQuery({
    queryKey: ['loss-reports', 'worker-orders', month],
    queryFn: () => getWorkerOrdersApi(month),
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })
  const all = useMemo(() => report.data?.rows ?? [], [report.data])
  const workers = useMemo(
    () => [...new Map(all.map((row) => [row.workerKey, row.workerName])).entries()],
    [all],
  )
  // Thợ đã chọn không làm gì trong tháng này thì bảng trống, không âm thầm hiện lại cả xưởng.
  const missingWorker = Boolean(worker) && !workers.some(([key]) => key === worker)
  const rows = useMemo(() => filterWorkerOrders(all, { stage, worker, search }), [all, stage, worker, search])
  const total = summarizeWorkerOrders(rows)
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1))
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const metalWord = LOSS_METAL_LABEL[total.metal].toLowerCase()

  const toggle = (key: string) =>
    setOpened((before) => {
      const next = new Set(before)
      if (!next.delete(key)) next.add(key)
      return next
    })

  return (
    <Stack spacing={2}>
      <Paper variant="outlined" sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25 }}>
        <Box
          sx={{
            display: 'grid',
            gap: 1,
            alignItems: 'center',
            gridTemplateColumns: { xs: '1fr 1fr', md: '170px 170px 210px minmax(200px, 1fr) auto' },
          }}
        >
          <SelectInput
            size="small"
            label="Tháng"
            options={months.map((value) => ({ value, label: monthLabel(value) }))}
            value={month}
            onChange={(value) => patch('month', value)}
          />
          <SelectInput
            size="small"
            label="Khâu"
            displayEmpty
            clearable
            placeholder="Tất cả khâu"
            options={ORDER_STAGES.map((value) => ({ value, label: LOSS_STAGE_LABEL[value] }))}
            value={stage}
            onChange={(value) => patch('stage', value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <SelectInput
            size="small"
            label="Thợ"
            displayEmpty
            clearable
            placeholder="Tất cả thợ"
            options={[
              ...workers.map(([value, label]) => ({ value, label })),
              ...(missingWorker ? [{ value: worker, label: 'Thợ đã chọn (không có đơn)' }] : []),
            ]}
            value={worker}
            onChange={(value) => patch('worker', value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value)
              setPage(0)
            }}
            placeholder="Tìm mã đơn, mã phiếu, sản phẩm…"
          />
          <Button
            variant="outlined"
            startIcon={<FileDownloadOutlinedIcon />}
            disabled={!rows.length || report.isPlaceholderData}
            onClick={() => downloadXlsx(`don-theo-tho-${month}`, workerOrderSheets(month, rows))}
            sx={{ gridColumn: { xs: '1 / -1', md: 'auto' }, whiteSpace: 'nowrap' }}
          >
            Xuất Excel
          </Button>
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Số lượng tính theo ngày QC nhận lại, hao hụt theo ngày thủ kho xác nhận và chưa trừ mạt trả cuối tuần. % hao tính
          trên TL hàng đạt. Khâu Đúc cân cả cây nên xem ở Báo cáo hao hụt.
        </Typography>
      </Paper>

      {report.isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={() => void report.refetch()}>
              Thử lại
            </Button>
          }
        >
          Không tải được đơn theo thợ: {report.error.message}
        </Alert>
      ) : !report.data ? (
        <TableSkeleton />
      ) : (
        <Stack spacing={2} sx={{ opacity: report.isPlaceholderData ? 0.6 : 1 }}>
          <Box
            sx={{
              display: 'grid',
              gap: 1,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
            }}
          >
            <SummaryStat label="Đơn hàng đã làm" value={fmt(total.orders)} />
            {/* Một sản phẩm qua nhiều khâu được tính ở từng khâu nên là lượt khi chưa lọc khâu. */}
            <SummaryStat label={stage ? 'Sản phẩm đạt' : 'Lượt sản phẩm đạt'} value={fmt(total.qty)} />
            <SummaryStat label={`Hao hụt ${metalWord} (g)`} value={gram(total.lossGram)} />
            <SummaryStat label={`Tỷ lệ hao hụt ${metalWord}`} value={percentText(total.lossPercent)} />
          </Box>

          <OverviewCard
            title={`Đơn từng thợ đã làm (${fmt(rows.length)} dòng)`}
            subtitle="Mỗi thợ, mỗi khâu, mỗi đơn hàng một dòng. Bấm mũi tên để xem từng phiếu"
          >
            {rows.length === 0 ? (
              <EmptyNote>
                {all.length ? 'Không có đơn nào khớp bộ lọc.' : `Chưa có thợ nào làm xong hàng trong ${monthLabel(month).toLowerCase()}.`}
              </EmptyNote>
            ) : (
              <>
                <TableContainer sx={{ overflowX: 'auto', maxHeight: 640 }}>
                  <Table size="small" stickyHeader sx={{ '& td, & th': { px: 1.25, py: 0.75 } }}>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ width: 40 }} />
                        <TableCell>Thợ</TableCell>
                        <TableCell>Khâu</TableCell>
                        <TableCell>Mã đơn hàng</TableCell>
                        <TableCell sx={NUM_CELL}>SL đạt</TableCell>
                        <TableCell sx={NUM_CELL}>TL giao (g)</TableCell>
                        <TableCell sx={NUM_CELL}>TL trả (g)</TableCell>
                        <TableCell sx={NUM_CELL}>Hao hụt (g)</TableCell>
                        <TableCell sx={NUM_CELL}>% hao</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      <TableRow sx={{ '& td': { fontWeight: 700, bgcolor: 'action.hover' } }}>
                        <TableCell />
                        <TableCell colSpan={3}>
                          Tổng {fmt(total.orders)} đơn
                          {total.mixed ? (
                            <Typography variant="caption" color="text.secondary" component="div">
                              Trọng lượng chỉ cộng đơn bạc, đơn vàng và đồng xem ở từng dòng
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell sx={NUM_CELL}>{fmt(total.qty)}</TableCell>
                        <TableCell sx={NUM_CELL}>{gram(total.inGram)}</TableCell>
                        <TableCell sx={NUM_CELL}>{gram(total.returnedGram)}</TableCell>
                        <TableCell sx={NUM_CELL}>{gram(total.lossGram)}</TableCell>
                        <TableCell sx={NUM_CELL}>{percentText(total.lossPercent)}</TableCell>
                      </TableRow>
                      {shown.map((row) => {
                        const key = rowKeyOf(row)
                        const open = opened.has(key)
                        const over = isOver(row)
                        return (
                          <Fragment key={key}>
                            <TableRow hover>
                              <TableCell sx={{ width: 40 }}>
                                <IconButton
                                  size="small"
                                  aria-expanded={open}
                                  aria-label={`${open ? 'Ẩn' : 'Xem'} phiếu của ${row.workerName}, ${LOSS_STAGE_LABEL[row.stage]}, ${row.orderCode}`}
                                  onClick={() => toggle(key)}
                                >
                                  {open ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
                                </IconButton>
                              </TableCell>
                              <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{row.workerName}</TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>{LOSS_STAGE_LABEL[row.stage]}</TableCell>
                              <TableCell sx={{ minWidth: 180 }}>
                                <Box component="span" sx={{ fontWeight: 600 }}>
                                  {row.orderCode}
                                </Box>
                                <Typography variant="caption" color="text.secondary" component="div">
                                  {[row.metal === 'SILVER' ? null : `Đơn ${LOSS_METAL_LABEL[row.metal].toLowerCase()}`, ...row.productNames]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </Typography>
                              </TableCell>
                              <TableCell sx={{ ...NUM_CELL, fontWeight: 700 }}>{fmt(row.qty)}</TableCell>
                              <TableCell sx={NUM_CELL}>{gram(row.inGram)}</TableCell>
                              <TableCell sx={NUM_CELL}>{gram(row.returnedGram)}</TableCell>
                              <LossCell row={row} />
                              <TableCell sx={NUM_CELL}>
                                <Box component="span" sx={over ? { fontWeight: 700, color: 'error.main' } : undefined}>
                                  {percentText(row.lossPercent)}
                                </Box>
                                {over ? (
                                  <Typography variant="caption" component="div" sx={{ color: 'error.main' }}>
                                    vượt mức {percentText(row.limitPercent)}
                                  </Typography>
                                ) : null}
                              </TableCell>
                            </TableRow>
                            {open
                              ? row.tickets.map((ticket) => (
                                  <TableRow key={ticket.code} sx={{ '& td': { bgcolor: 'action.hover' } }}>
                                    <TableCell colSpan={3} />
                                    <TableCell>
                                      <Link
                                        component={RouterLink}
                                        to={`/${/-\d+$/.test(ticket.code) ? 'tickets' : 'orders'}/${ticket.code}`}
                                        underline="hover"
                                      >
                                        {ticket.code}
                                      </Link>
                                      {ticket.days.length ? (
                                        <Typography variant="caption" color="text.secondary" component="div">
                                          QC nhận {ticket.days.map(dayLabel).join(', ')}
                                        </Typography>
                                      ) : null}
                                    </TableCell>
                                    <TableCell sx={NUM_CELL}>{fmt(ticket.qty)}</TableCell>
                                    <TableCell sx={NUM_CELL}>{gram(ticket.inGram)}</TableCell>
                                    <TableCell sx={NUM_CELL}>{gram(ticket.returnedGram)}</TableCell>
                                    <LossCell row={ticket} />
                                    <TableCell sx={NUM_CELL}>{percentText(ticket.lossPercent)}</TableCell>
                                  </TableRow>
                                ))
                              : null}
                          </Fragment>
                        )
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
                {rows.length > PAGE_SIZE ? (
                  <TablePagination
                    component="div"
                    count={rows.length}
                    page={current}
                    onPageChange={(_, next) => setPage(next)}
                    rowsPerPage={PAGE_SIZE}
                    rowsPerPageOptions={[]}
                    labelDisplayedRows={({ from, to, count }) => `${from}–${to} / ${count} dòng`}
                  />
                ) : null}
              </>
            )}
            <Box sx={{ mt: 1.5 }}>
              <CardLink to="/loss-report">Mở báo cáo hao hụt theo tuần</CardLink>
            </Box>
          </OverviewCard>
        </Stack>
      )}
    </Stack>
  )
}

function LossCell({ row }: { row: { lossGram: string | null; waiting: boolean } }) {
  return (
    <TableCell sx={NUM_CELL}>
      {gram(row.lossGram)}
      {row.waiting ? (
        <Typography variant="caption" color="text.secondary" component="div">
          {row.lossGram == null ? 'chờ xác nhận' : 'còn hàng chờ xác nhận'}
        </Typography>
      ) : null}
    </TableCell>
  )
}
