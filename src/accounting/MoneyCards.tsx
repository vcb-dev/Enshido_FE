import type { ReactNode } from 'react'
import { Box, Link, Stack, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { AccountingOverview } from '../api/accounting'
import { ChartLegend, ChartSwatch, GroupedBarChart } from '../components/ui'
import type { DrillSpec } from '../dashboard/drill'
import { DRILL_ROW_SX, DrillArea } from '../dashboard/DrillTrigger'
import { DonutRing } from '../dashboard/DonutRing'
import { CARD_RADIUS, EmptyNote, fmt, OVERVIEW_COLOR, OverviewCard, percent, SplitBar } from '../dashboard/overviewShared'
import { useDrill } from '../dashboard/useDrill'
import {
  ACCOUNTING_COLOR,
  cashLabel,
  change,
  INCOME_SOURCE,
  moneyFull,
  moneyParts,
  moneyShort,
  PURCHASE_LABEL,
  unitWord,
} from './accounting'

const NUM = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const

/** Số tiền lớn: con số đậm, đơn vị nhỏ hơn; rê chuột thấy đủ số. */
export function BigMoney({ value, size = '2rem', color }: { value: number; size?: string; color?: string }) {
  const parts = moneyParts(value)
  return (
    <Typography title={moneyFull(value)} sx={{ fontSize: size, lineHeight: 1.25, fontWeight: 700, color, ...NUM }}>
      {parts.value}
      <Box component="span" sx={{ ml: 0.75, fontSize: '0.55em', fontWeight: 600, color: color ?? 'text.secondary' }}>
        {parts.unit}
      </Box>
    </Typography>
  )
}

/** Tổng thu, tổng chi, chênh lệch. */
export function TotalCards({ data }: { data: AccountingOverview }) {
  const { income, expense, period } = data
  const word = `${period.partial ? 'cùng kỳ ' : ''}${unitWord(period.unit)} trước`
  const range = { from: period.from, to: period.to }
  const diff = income.total - expense.total
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' } }}>
      <TotalCard to={{ kind: 'income', ...range }} label="Tổng doanh thu" value={income.total}>
        <ChangeNote value={change(income.total, income.previousTotal)} word={word} good="up" />
      </TotalCard>
      <TotalCard to={{ kind: 'expense', ...range }} label="Tổng chi phí" value={expense.total}>
        <ChangeNote value={change(expense.total, expense.previousTotal)} word={word} good="down" />
      </TotalCard>
      <TotalCard
        to={null}
        label="Chênh lệch thu − chi"
        value={diff}
        color={diff < 0 ? OVERVIEW_COLOR.danger : undefined}
        highlight
      >
        <Typography variant="body2" color="text.secondary">
          {income.total > 0
            ? `Bằng ${fmt(Math.round((diff / income.total) * 100))}% doanh thu, chưa phải lợi nhuận`
            : 'Chưa phải lợi nhuận'}
        </Typography>
      </TotalCard>
    </Box>
  )
}

function TotalCard({
  to,
  label,
  value,
  color,
  highlight,
  children,
}: {
  to: DrillSpec | null
  label: string
  value: number
  color?: string
  highlight?: boolean
  children: ReactNode
}) {
  return (
    <DrillArea
      to={to}
      sx={{
        px: { xs: 2, md: 2.5 },
        py: 2,
        borderRadius: CARD_RADIUS,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: highlight ? '#f3e6d3' : 'background.paper',
      }}
    >
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <BigMoney value={value} color={color} />
      {children}
    </DrillArea>
  )
}

/** So kỳ trước. Chi tăng không phải tin tốt nên màu đảo ngược với thu. */
function ChangeNote({ value, word, good }: { value: number | null; word: string; good: 'up' | 'down' }) {
  if (value == null) {
    return (
      <Typography variant="body2" color="text.secondary">
        Chưa có số {word} để so
      </Typography>
    )
  }
  const better = good === 'up' ? value > 0 : value < 0
  return (
    <Typography variant="body2" color="text.secondary">
      {value === 0 ? (
        `Bằng ${word}`
      ) : (
        <>
          <Box component="span" sx={{ fontWeight: 700, color: better ? 'success.main' : OVERVIEW_COLOR.warning }}>
            {value > 0 ? '▲' : '▼'} {fmt(Math.abs(value))}%
          </Box>{' '}
          so với {word}
        </>
      )}
    </Typography>
  )
}

const SOURCE_NOTE = {
  PRODUCTION: (count: number, { pendingAmount }: AccountingOverview['shipments']) =>
    `${fmt(count)} đơn đã xuất${pendingAmount ? `, trong đó ${moneyShort(pendingAmount)} chờ xác nhận` : ''}`,
  REPAIR: (count: number) => (count ? `${fmt(count)} mã đã trả, theo Kho sửa chữa` : 'Kỳ này chưa trả mã nào có tiền'),
  OTHER: (count: number) => (count ? `${fmt(count)} khoản: bán đá, thu khác` : 'Bán đá, thu khác: chưa ghi khoản nào'),
}

/** Vòng doanh thu theo nguồn. */
export function IncomeCard({ data }: { data: AccountingOverview }) {
  const { open } = useDrill()
  const { income, period, undatedRepairs } = data
  const spec = (show?: string): DrillSpec => ({ kind: 'income', from: period.from, to: period.to, show })
  const total = moneyParts(income.total)
  return (
    <OverviewCard title="Doanh thu theo nguồn">
      {income.total <= 0 ? (
        <EmptyNote>Kỳ này chưa có doanh thu.</EmptyNote>
      ) : (
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 3, alignItems: 'center' }}>
          <DonutRing
            segments={income.sources.map((source) => ({
              key: source.key,
              value: source.amount,
              color: INCOME_SOURCE[source.key].color,
              title: `${INCOME_SOURCE[source.key].label}: ${moneyShort(source.amount)}`,
            }))}
            value={total.value}
            unit={total.unit}
            alt={`Doanh thu ${moneyShort(income.total)}`}
            label={`Xem cả ${moneyShort(income.total)} doanh thu`}
            onSelect={(key) => open(spec(key))}
          />
          <Box sx={{ flex: 1, width: '100%', minWidth: 0 }}>
            {income.sources.map((source) => (
              <DrillArea
                key={source.key}
                to={source.amount ? spec(source.key) : null}
                sx={{ ...DRILL_ROW_SX, display: 'flex', alignItems: 'flex-start', gap: 1, py: 0.75 }}
              >
                <Box sx={{ pt: '5px' }}>
                  <ChartSwatch color={INCOME_SOURCE[source.key].color} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {INCOME_SOURCE[source.key].label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {SOURCE_NOTE[source.key](source.count, data.shipments)}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography variant="body2" title={moneyFull(source.amount)} sx={{ fontWeight: 700, ...NUM }}>
                    {moneyShort(source.amount)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={NUM}>
                    {percent(source.amount, income.total)}%
                  </Typography>
                </Box>
              </DrillArea>
            ))}
          </Box>
        </Stack>
      )}
      {undatedRepairs.count ? (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
          Chưa tính {fmt(undatedRepairs.count)} mã sửa chữa đã trả nhưng chưa ghi ngày trả (
          {moneyShort(undatedRepairs.amount)}). Ghi ngày trả ở{' '}
          <Link component={RouterLink} to="/warehouses/sua-chua">
            Kho sửa chữa
          </Link>{' '}
          để tính vào đúng kỳ.
        </Typography>
      ) : null}
    </OverviewCard>
  )
}

/** Chi phí theo khoản: mua hàng (tự lấy từ phiếu nhập) và chi phí khác (sổ thu chi). */
export function ExpenseCard({ data }: { data: AccountingOverview }) {
  const { expense, period } = data
  // Vàng, đồng, BTP ít khi mua — chỉ hiện khi có tiền.
  const purchases = expense.purchases.filter((row) => row.key !== 'OTHER' || row.amount > 0)
  const main = purchases.reduce((sum, row) => sum + row.amount, 0)
  const other = expense.others.reduce((sum, row) => sum + row.amount, 0)
  const max = Math.max(1, ...purchases.map((row) => row.amount), ...expense.others.map((row) => row.amount))
  const spec = (show: string): DrillSpec => ({ kind: 'expense', from: period.from, to: period.to, show })
  const column = (title: string, sum: number, color: string, rows: { key: string; label: string; amount: number }[]) => (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5, pb: 0.75, borderBottom: '1px solid #eee6d9' }}>
        {title} · {moneyShort(sum)}
      </Typography>
      {rows.map((row) => (
        <DrillArea key={row.key} to={row.amount ? spec(row.key) : null} sx={{ ...DRILL_ROW_SX, py: 0.75 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 0.5 }}>
            <Typography variant="body2">{row.label}</Typography>
            <Typography variant="body2" title={moneyFull(row.amount)} sx={{ fontWeight: 700, ...NUM }}>
              {moneyShort(row.amount)}
            </Typography>
          </Box>
          <Box aria-hidden sx={{ height: 5, borderRadius: 3, bgcolor: OVERVIEW_COLOR.track }}>
            <Box sx={{ height: '100%', width: `${(row.amount / max) * 100}%`, borderRadius: 3, bgcolor: color }} />
          </Box>
        </DrillArea>
      ))}
    </Box>
  )
  return (
    <OverviewCard title="Chi phí theo khoản">
      <Stack spacing={1.5}>
        <SplitBar
          parts={[
            { value: main, color: ACCOUNTING_COLOR.income },
            { value: other, color: ACCOUNTING_COLOR.repair },
          ]}
        />
        <Box sx={{ display: 'grid', columnGap: 3, rowGap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          {column(
            'Chi phí chính',
            main,
            ACCOUNTING_COLOR.income,
            purchases.map((row) => ({ ...row, label: PURCHASE_LABEL[row.key] })),
          )}
          {column(
            'Chi phí khác',
            other,
            ACCOUNTING_COLOR.repair,
            expense.others.map((row) => ({ ...row, label: cashLabel(row.key) })),
          )}
        </Box>
        <Typography variant="caption" color="text.secondary">
          Chi phí chính lấy từ phiếu nhập kho, chi phí khác lấy từ sổ thu chi.
          {expense.noSupplier.count
            ? ` Có ${fmt(expense.noSupplier.count)} phiếu nhập chưa ghi nhà cung cấp (${moneyShort(expense.noSupplier.amount)}) vẫn tính là mua.`
            : ''}
        </Typography>
      </Stack>
    </OverviewCard>
  )
}

const TREND_SERIES = [
  { key: 'income', label: 'Doanh thu', color: ACCOUNTING_COLOR.income },
  { key: 'expense', label: 'Chi phí', color: ACCOUNTING_COLOR.expense },
]

export function TrendCard({ data, onMonth }: { data: AccountingOverview; onMonth: (day: string) => void }) {
  const empty = data.trend.every((month) => !month.income && !month.expense)
  return (
    <OverviewCard title="Xu hướng 6 tháng" action={<ChartLegend series={TREND_SERIES} />}>
      {empty ? (
        <EmptyNote>6 tháng qua chưa có khoản thu chi nào.</EmptyNote>
      ) : (
        <GroupedBarChart
          height={180}
          series={TREND_SERIES}
          valueSeries="income"
          format={moneyShort}
          hint="Bấm để xem tháng này"
          onSelect={(month) => onMonth(`${month}-01`)}
          buckets={data.trend.map((month) => {
            const [y, m] = month.month.split('-')
            const none = !month.income && !month.expense
            return {
              key: month.month,
              label: `T${Number(m)}`,
              title: `Tháng ${Number(m)}/${y}${none ? ' · chưa có số liệu' : ''}`,
              values: { income: month.income, expense: month.expense },
            }
          })}
        />
      )}
    </OverviewCard>
  )
}
