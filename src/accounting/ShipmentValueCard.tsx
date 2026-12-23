import type { ReactNode } from 'react'
import {
  Box,
  Link,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { AccountingOverview } from '../api/accounting'
import { GroupedBarChart } from '../components/ui'
import type { DrillSpec } from '../dashboard/drill'
import { DrillArea } from '../dashboard/DrillTrigger'
import { rangeLabel } from '../dashboard/overviewPeriod'
import {
  dayLabel,
  EmptyNote,
  fmt,
  NUM_CELL,
  OVERVIEW_COLOR,
  OverviewCard,
  Pill,
  PLAIN_TABLE_SX,
  TILE_RADIUS,
} from '../dashboard/overviewShared'
import { useDrill } from '../dashboard/useDrill'
import { ACCOUNTING_COLOR, bucketLabel, moneyFull, moneyShort } from './accounting'
import { BigMoney } from './MoneyCards'

const SERIES = [{ key: 'amount', label: 'Giá trị xuất', color: ACCOUNTING_COLOR.income }]
const COLUMN_WORD = { week: 'ngày', month: 'tuần', quarter: 'tháng' } as const

/** Giá trị xuất thành phẩm: 4 số, cột theo mốc, phiếu mới nhất. */
export function ShipmentValueCard({ data }: { data: AccountingOverview }) {
  const { open } = useDrill()
  const { shipments, period } = data
  const whole: DrillSpec = { kind: 'sales', from: period.from, to: period.to }
  return (
    <OverviewCard title="Giá trị xuất thành phẩm" subtitle="Theo ngày xuất trên phiếu, gồm cả phiếu chờ kế toán">
      <Tiles>
        <Tile
          to={shipments.count ? whole : null}
          label="Giá trị xuất"
          note={`${fmt(shipments.count)} phiếu xuất${shipments.unpricedCount ? `, ${fmt(shipments.unpricedCount)} phiếu chưa đủ giá` : ''}`}
        >
          <BigMoney value={shipments.amount} size="1.625rem" />
        </Tile>
        <Tile label="Giá vốn" note="Chưa tính đủ tiền bạc đúc">
          <Dash />
        </Tile>
        <Tile label="Chênh lệch trên phiếu" note="Có sau khi đủ giá vốn">
          <Dash />
        </Tile>
        <Tile
          to={shipments.pendingCount ? { ...whole, show: 'pending' } : null}
          label="Chờ kế toán xác nhận"
          note={shipments.pendingCount ? `${fmt(shipments.pendingCount)} phiếu, chưa tính vào doanh thu` : 'Không có phiếu nào'}
        >
          <BigMoney
            value={shipments.pendingAmount}
            size="1.625rem"
            color={shipments.pendingCount ? OVERVIEW_COLOR.warning : undefined}
          />
        </Tile>
      </Tiles>
      <SubTitle>Giá trị xuất theo {COLUMN_WORD[period.unit]}</SubTitle>
      {shipments.amount > 0 ? (
        <GroupedBarChart
          height={170}
          series={SERIES}
          valueSeries="amount"
          format={moneyShort}
          onSelect={(key) => {
            const bucket = shipments.buckets.find((item) => item.from === key)!
            open({ kind: 'sales', from: bucket.from, to: bucket.to })
          }}
          buckets={shipments.buckets.map((bucket) => ({
            key: bucket.from,
            label: bucketLabel(bucket),
            title: `${rangeLabel(bucket.from, bucket.to)} · ${fmt(bucket.count)} phiếu`,
            values: { amount: bucket.amount },
          }))}
        />
      ) : (
        <EmptyNote>
          {shipments.count ? 'Các phiếu trong kỳ chưa nhập giá.' : 'Kỳ này chưa có phiếu xuất nào.'}
        </EmptyNote>
      )}
      {shipments.latest.length ? (
        <>
          <SubTitle>Phiếu xuất mới nhất</SubTitle>
          <TableContainer>
            <Table size="small" sx={PLAIN_TABLE_SX}>
              <TableHead>
                <TableRow>
                  <TableCell>Phiếu</TableCell>
                  <TableCell>Đơn</TableCell>
                  <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>Khách</TableCell>
                  <TableCell sx={NUM_CELL}>SL</TableCell>
                  <TableCell sx={NUM_CELL}>Thành tiền</TableCell>
                  <TableCell sx={{ ...NUM_CELL, display: { xs: 'none', sm: 'table-cell' } }}>Ngày xuất</TableCell>
                  <TableCell>Trạng thái</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {shipments.latest.map((row) => (
                  <TableRow key={row.code} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Link
                        component={RouterLink}
                        to={`/finished-goods/shipments/${row.code}`}
                        underline="hover"
                        sx={{ fontWeight: 600 }}
                      >
                        {row.code}
                      </Link>
                    </TableCell>
                    <TableCell title={row.orderCodes.join(', ')}>
                      {row.orderCodes[0]}
                      {row.orderCodes.length > 1 ? ` +${row.orderCodes.length - 1}` : ''}
                    </TableCell>
                    <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>{row.customerName}</TableCell>
                    <TableCell sx={NUM_CELL}>{fmt(row.qty)}</TableCell>
                    <TableCell sx={NUM_CELL} title={moneyFull(row.amount)}>
                      {row.amount > 0 ? moneyShort(row.amount) : 'Chưa có giá'}
                    </TableCell>
                    <TableCell sx={{ ...NUM_CELL, display: { xs: 'none', sm: 'table-cell' } }}>{dayLabel(row.day)}</TableCell>
                    <TableCell>
                      <Pill tone={row.pendingApproval ? 'warning' : 'success'}>
                        {row.pendingApproval ? 'Chờ kế toán' : 'Đã xác nhận'}
                      </Pill>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      ) : null}
    </OverviewCard>
  )
}

export function Tiles({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, minmax(0, 1fr))' } }}
    >
      {children}
    </Box>
  )
}

export function Tile({
  to = null,
  label,
  note,
  children,
}: {
  to?: DrillSpec | null
  label: string
  note?: string
  children: ReactNode
}) {
  return (
    <DrillArea to={to} sx={{ px: 1.75, py: 1.5, borderRadius: TILE_RADIUS, bgcolor: 'action.hover' }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      {children}
      {note ? (
        <Typography variant="caption" color="text.secondary" component="div">
          {note}
        </Typography>
      ) : null}
    </DrillArea>
  )
}

function Dash() {
  return <Typography sx={{ fontSize: '1.625rem', lineHeight: 1.25, fontWeight: 700, color: 'text.disabled' }}>—</Typography>
}

export function SubTitle({ children }: { children: ReactNode }) {
  return (
    <Typography component="h3" sx={{ fontSize: '0.875rem', fontWeight: 700, mt: 3, mb: 1 }}>
      {children}
    </Typography>
  )
}
