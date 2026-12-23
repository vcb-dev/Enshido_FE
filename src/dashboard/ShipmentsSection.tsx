import { Box, Link, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { ProductionOverview } from '../api/productionOrders'
import { useAuth } from '../auth/AuthContext'
import { canAny, Permission } from '../auth/permissions'
import { ChartLegend, GroupedBarChart } from '../components/ui'
import { bucketRange, type DrillSpec } from './drill'
import { DrillArea } from './DrillTrigger'
import { useDrill } from './useDrill'
import { bucketLabel, changePercent, rangeLabel } from './overviewPeriod'
import {
  CardLink,
  dayLabel,
  Delta,
  EmptyNote,
  fmt,
  NUM_CELL,
  OVERVIEW_COLOR,
  OverviewCard,
  Pill,
  PLAIN_TABLE_SX,
  TILE_RADIUS,
} from './overviewShared'

const SERIES = [
  { key: 'qty', label: 'Kỳ này', color: OVERVIEW_COLOR.actual },
  { key: 'previousQty', label: 'Kỳ trước', color: OVERVIEW_COLOR.previous },
]
const GROUP_WORD = { day: 'ngày', week: 'tuần', month: 'tháng' } as const

/** Đơn hàng xuất trong kỳ: hai số chính, biểu đồ so kỳ trước, năm phiếu mới nhất. */
export function ShipmentsSection({ data }: { data: ProductionOverview }) {
  const { user } = useAuth()
  const canOpen = canAny(
    user,
    Permission.SCREEN_WAREHOUSE_THANH_PHAM,
    Permission.WAREHOUSE_KEEPER,
    Permission.ACCOUNTING_APPROVE,
  )
  const { shipments, period } = data
  const { open } = useDrill()
  const whole: DrillSpec = {
    kind: 'shipments',
    from: period.from,
    to: period.to,
    pfrom: period.previousFrom,
    pto: period.previousTo,
  }
  const hasBars = shipments.qty > 0 || shipments.previousQty > 0
  return (
    <OverviewCard
      title="Đơn hàng xuất"
      subtitle="Theo ngày xuất trên phiếu, gồm cả phiếu chờ kế toán"
      action={<CardLink to="/?tab=shipped">Xem tất cả đơn xuất</CardLink>}
    >
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, mb: 3 }}>
        <Figure
          to={whole}
          label="Đơn xuất xưởng"
          value={shipments.orders}
          delta={changePercent(shipments.orders, shipments.previousOrders)}
        />
        <Figure
          to={whole}
          label="Sản phẩm xuất"
          value={shipments.qty}
          delta={changePercent(shipments.qty, shipments.previousQty)}
        />
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, mb: 1 }}>
        <Typography component="h3" sx={{ fontSize: '0.875rem', fontWeight: 700 }}>
          Sản phẩm xuất theo {GROUP_WORD[period.groupBy]}
        </Typography>
        <ChartLegend series={SERIES} />
      </Box>
      {hasBars ? (
        <GroupedBarChart
          height={190}
          series={SERIES}
          valueSeries="qty"
          onSelect={(key, series) => {
            const bucket = shipments.trend.find((item) => item.key === key)!
            open({ kind: 'shipments', ...bucketRange(bucket), prev: series === 'previousQty' ? '1' : undefined })
          }}
          buckets={shipments.trend.map((bucket) => ({
            key: bucket.key,
            label: bucketLabel(bucket.key, period.groupBy),
            title: `${rangeLabel(bucket.start, bucket.end)} · ${fmt(bucket.orders)} đơn`,
            values: { qty: bucket.qty, previousQty: bucket.previousQty },
          }))}
        />
      ) : (
        <EmptyNote>Chưa có hàng xuất trong kỳ này và kỳ trước.</EmptyNote>
      )}

      <Typography component="h3" sx={{ fontSize: '0.875rem', fontWeight: 700, mt: 3, mb: 0.5 }}>
        Phiếu xuất gần nhất
      </Typography>
      {shipments.recent.length === 0 ? (
        <EmptyNote>Chưa có phiếu xuất nào trong kỳ.</EmptyNote>
      ) : (
        <TableContainer>
          <Table size="small" sx={PLAIN_TABLE_SX}>
            <TableHead>
              <TableRow>
                <TableCell>Phiếu</TableCell>
                <TableCell>Đơn</TableCell>
                <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>Sản phẩm</TableCell>
                <TableCell sx={NUM_CELL}>SL</TableCell>
                <TableCell sx={NUM_CELL}>Ngày xuất</TableCell>
                <TableCell>Trạng thái</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shipments.recent.map((item) => (
                <TableRow key={item.key} hover>
                  <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                    {canOpen ? (
                      <Link
                        component={RouterLink}
                        to={`/finished-goods/shipments/${item.shipmentCode}`}
                        underline="hover"
                      >
                        {item.shipmentCode}
                      </Link>
                    ) : (
                      item.shipmentCode
                    )}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.intakeCode ?? item.orderCodes[0]}</TableCell>
                  <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' }, width: '45%' }}>
                    {item.productNames.join(', ')}
                  </TableCell>
                  <TableCell sx={NUM_CELL}>{fmt(item.qty)}</TableCell>
                  <TableCell sx={NUM_CELL}>{dayLabel(item.shippedAt)}</TableCell>
                  <TableCell>
                    <Pill tone={item.pendingApproval ? 'warning' : 'success'}>
                      {item.pendingApproval ? 'Chờ kế toán' : 'Đã xác nhận'}
                    </Pill>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </OverviewCard>
  )
}

function Figure({ to, label, value, delta }: { to: DrillSpec; label: string; value: number; delta: number | null }) {
  return (
    <DrillArea to={to} sx={{ px: 2, py: 1.5, borderRadius: TILE_RADIUS, bgcolor: 'action.hover' }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography
        sx={{ fontSize: '2rem', lineHeight: 1.25, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
      >
        {fmt(value)}
      </Typography>
      <Delta value={delta} />
    </DrillArea>
  )
}
