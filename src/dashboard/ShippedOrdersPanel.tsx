import { useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Chip,
  Link,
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
import { Link as RouterLink } from 'react-router-dom'
import { getShippedOrdersApi } from '../api/productionOrders'
import { useAuth } from '../auth/AuthContext'
import { canAny, Permission } from '../auth/permissions'
import {
  ChartLegend,
  DateField,
  GroupedBarChart,
  SearchInput,
  SelectInput,
  SummaryStat,
  TableSkeleton,
} from '../components/ui'
import { formatGram } from '../finishedGoods/invoice'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'
import type { DrillSpec } from './drill'
import { DrillArea } from './DrillTrigger'
import { useDrill } from './useDrill'
import { todayKey } from './lossReport'
import { dateLabel, presetPeriod, PRESET_OPTIONS, rangeLabel, type PeriodPreset } from './overviewPeriod'
import { dayLabel, fmt, OverviewCard, OVERVIEW_COLOR } from './overviewShared'
import { filterShipped, shippedBuckets, shippedCustomers, summarizeShipped } from './shippedOrders'

/** Server chỉ cho xem tối đa ngần này ngày một lần. */
const MAX_DAYS = 366

const SERIES = [{ key: 'qty', label: 'Sản phẩm xuất', color: OVERVIEW_COLOR.actual }]

const NUM = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const

/** "2026-12" → "T12/2026". */
const monthLabel = (month: string) => `T${Number(month.slice(5, 7))}/${month.slice(0, 4)}`

type Range = { preset: PeriodPreset; from: string; to: string }

function presetRange(preset: PeriodPreset): Range | null {
  const next = presetPeriod(preset, todayKey())
  return next ? { preset, from: next.from, to: next.to } : null
}

/** Mã lệnh / mã phiếu dạng link, chữ đơn sắc nếu không có quyền mở. */
function CodeLink({ to, children }: { to: string | null; children: string }) {
  if (!to) return <>{children}</>
  return (
    <Link component={RouterLink} to={to} underline="hover" sx={{ fontWeight: 600 }}>
      {children}
    </Link>
  )
}

/**
 * Tab Đơn hàng xuất: đơn xưởng đã xuất (phiếu xuất thành phẩm) trong kỳ chọn — bao nhiêu đơn, bao
 * nhiêu sản phẩm và là những đơn nào. Tính theo ngày xuất trên phiếu, kể cả phiếu chờ kế toán.
 */
export function ShippedOrdersPanel() {
  const { user } = useAuth()
  const canOpenShipment = canAny(
    user,
    Permission.SCREEN_WAREHOUSE_THANH_PHAM,
    Permission.WAREHOUSE_KEEPER,
    Permission.ACCOUNTING_APPROVE,
  )
  const [range, setRange] = useState<Range>(() => presetRange('thisMonth')!)
  const [customer, setCustomer] = useState('')
  const [search, setSearch] = useState('')
  const { from, to } = range
  const today = todayKey()
  const days = from && to ? (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 : 0
  const validRange = Boolean(from && to && from <= to)
  const tooLong = days > MAX_DAYS

  const report = useQuery({
    queryKey: ['production-orders', 'shipped-orders', from, to],
    queryFn: () => getShippedOrdersApi({ from, to }),
    enabled: validRange && !tooLong,
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })
  const data = report.data
  const allItems = useMemo(() => data?.items ?? [], [data])
  const customers = useMemo(() => shippedCustomers(allItems), [allItems])
  const items = useMemo(() => filterShipped(allItems, customer || null, search), [allItems, customer, search])
  const summary = summarizeShipped(items)
  const chart = data ? shippedBuckets(items, data.from, data.to) : null

  const { open } = useDrill()
  const drill: DrillSpec = { kind: 'shipments', from, to, customer: customer || undefined, q: search.trim() || undefined }
  /** Mốc tháng ở hai đầu kỳ có thể bị cắt — chỉ lấy phần nằm trong kỳ như trên cột. */
  const openBucket = (key: string) => {
    const monthEnd = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).toISOString().slice(0, 10)
    const [start, end] = key.length === 7 ? [`${key}-01`, monthEnd] : [key, key]
    open({ ...drill, from: start < from ? from : start, to: end > to ? to : end })
  }

  const setDates = (nextFrom: string, nextTo: string) => setRange({ preset: 'custom', from: nextFrom, to: nextTo })

  return (
    <Stack spacing={2}>
      <Paper variant="outlined" sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25 }}>
        <Box
          sx={{
            display: 'grid',
            gap: 1,
            alignItems: 'center',
            gridTemplateColumns: {
              xs: '1fr 1fr',
              md: '180px 160px 160px 160px minmax(220px, 1fr)',
            },
          }}
        >
          <SelectInput<PeriodPreset>
            size="small"
            label="Kỳ xem"
            options={PRESET_OPTIONS}
            value={range.preset}
            onChange={(preset) => {
              const next = preset ? presetRange(preset) : null
              setRange(next ?? { ...range, preset: 'custom' })
            }}
            sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}
          />
          <DateField
            size="small"
            label="Từ ngày"
            value={from}
            onChange={(value) => value && setDates(value, to)}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: to || undefined } }}
          />
          <DateField
            size="small"
            label="Đến ngày"
            value={to}
            onChange={(value) => value && setDates(from, value)}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: from || undefined, max: today } }}
          />
          <SelectInput
            size="small"
            label="Khách"
            placeholder="Tất cả khách"
            displayEmpty
            clearable
            options={customers.map((name) => ({ value: name, label: name }))}
            value={customers.includes(customer) ? customer : ''}
            onChange={(value) => setCustomer(value)}
          />
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Tìm mã phiếu, DH, mã SX, sản phẩm…"
            sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}
          />
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          {validRange ? `Kỳ ${rangeLabel(from, to)} · ` : ''}tính theo ngày xuất trên phiếu xuất thành phẩm, kể cả
          phiếu còn chờ kế toán xác nhận
        </Typography>
      </Paper>

      {!validRange ? (
        <Alert severity="warning">Chọn ngày bắt đầu không sau ngày kết thúc.</Alert>
      ) : tooLong ? (
        <Alert severity="warning">Chỉ xem tối đa {MAX_DAYS} ngày một lần.</Alert>
      ) : report.isError ? (
        <Alert severity="error">Không tải được danh sách đơn hàng xuất: {report.error.message}</Alert>
      ) : !data ? (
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
            <DrillArea to={drill}>
              <SummaryStat label="Đơn hàng đã xuất" value={fmt(summary.orders)} tone="out" />
            </DrillArea>
            <DrillArea to={drill}>
              <SummaryStat label="Sản phẩm" value={fmt(summary.qty)} tone="out" />
            </DrillArea>
            <SummaryStat
              label={summary.weightMissing ? 'TL tính tiền (g) · thiếu TL vài phiếu' : 'TL tính tiền (g)'}
              value={formatGram(summary.weightGram == null ? null : String(summary.weightGram))}
            />
            <DrillArea to={drill}>
              <SummaryStat
                label="Phiếu xuất"
                value={
                  summary.pendingShipments
                    ? `${fmt(summary.shipments)} · ${fmt(summary.pendingShipments)} chờ kế toán`
                    : fmt(summary.shipments)
                }
              />
            </DrillArea>
          </Box>

          {chart ? (
            <OverviewCard
              title="Sản phẩm xuất theo thời gian"
              subtitle={`${rangeLabel(data.from, data.to)} · theo ${chart.byMonth ? 'tháng' : 'ngày'} · số trên cột: đơn hàng`}
              action={<ChartLegend series={SERIES} />}
            >
              <GroupedBarChart
                height={170}
                series={SERIES}
                onSelect={openBucket}
                buckets={chart.buckets.map((bucket) => ({
                  key: bucket.key,
                  label: chart.byMonth ? monthLabel(bucket.key) : dayLabel(bucket.key),
                  title: `${chart.byMonth ? monthLabel(bucket.key) : dateLabel(bucket.key)} · ${fmt(bucket.orders)} đơn · ${fmt(bucket.qty)} sản phẩm`,
                  values: { qty: bucket.qty },
                  caption: bucket.orders ? `${fmt(bucket.orders)} đơn` : undefined,
                }))}
              />
            </OverviewCard>
          ) : null}

          <OverviewCard
            title={`Danh sách đơn hàng xuất (${fmt(items.length)})`}
            subtitle="Mỗi phiếu xuất một dòng mỗi đơn hàng — lô SX SLL và phiếu bù cùng DH gộp chung"
          >
            {items.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                {allItems.length ? 'Không có đơn nào khớp bộ lọc.' : 'Không có đơn nào xuất trong kỳ này.'}
              </Typography>
            ) : (
              <TableContainer sx={{ overflowX: 'auto', maxHeight: 640 }}>
                <Table size="small" stickyHeader sx={{ '& td, & th': { px: 1.25, py: 0.75 } }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Ngày xuất</TableCell>
                      <TableCell>Phiếu xuất</TableCell>
                      <TableCell>Khách</TableCell>
                      <TableCell>Mã đơn hàng</TableCell>
                      <TableCell>Mã SX</TableCell>
                      <TableCell>Sản phẩm</TableCell>
                      <TableCell>Size</TableCell>
                      <TableCell>Người đặt</TableCell>
                      <TableCell sx={NUM}>SL</TableCell>
                      <TableCell sx={NUM}>TL (g)</TableCell>
                      <TableCell>Trạng thái</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.key} hover>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{dateLabel(item.shippedAt)}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <CodeLink to={canOpenShipment ? `/finished-goods/shipments/${item.shipmentCode}` : null}>
                            {item.shipmentCode}
                          </CodeLink>
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.customerName}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {item.intakeCode ? (
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {item.intakeCode}
                            </Typography>
                          ) : null}
                          <Typography
                            variant={item.intakeCode ? 'caption' : 'body2'}
                            color={item.intakeCode ? 'text.secondary' : undefined}
                            component="div"
                          >
                            {item.orderCodes.map((code, index) => (
                              <span key={code}>
                                {index ? ', ' : ''}
                                <CodeLink to={`/orders/${code}`}>{code}</CodeLink>
                              </span>
                            ))}
                          </Typography>
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.sxCodes.join(', ') || '—'}</TableCell>
                        <TableCell sx={{ minWidth: 160 }}>{item.productNames.join(', ')}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.sizeLabels.join(', ') || '—'}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.placedBy ?? '—'}</TableCell>
                        <TableCell sx={{ ...NUM, fontWeight: 600 }}>{fmt(item.qty)}</TableCell>
                        <TableCell sx={NUM}>
                          {formatGram(item.weightGram)}
                          {item.weightMissing && item.weightGram != null ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                              thiếu TL một phần
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <Chip
                            size="small"
                            variant="outlined"
                            color={item.pendingApproval ? 'warning' : 'success'}
                            label={item.pendingApproval ? 'Chờ kế toán' : 'Đã giao'}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </OverviewCard>
        </Stack>
      )}
    </Stack>
  )
}
