import { useState } from 'react'
import { Alert, Box, Button, IconButton, Skeleton, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { getAccountingOverviewApi, type AccountingOverview, type AccountingUnit, type CashEntry } from '../api/accounting'
import {
  isDayKey,
  isUnit,
  periodLabel,
  shiftPeriod,
  UNIT_OPTIONS,
  unitRange,
  unitWord,
} from '../accounting/accounting'
import { AccountingDrawer } from '../accounting/AccountingDrawer'
import { CashEntryDialog } from '../accounting/CashEntryDialog'
import { LedgerPanel } from '../accounting/LedgerPanel'
import { ExpenseCard, IncomeCard, TotalCards, TrendCard } from '../accounting/MoneyCards'
import { ShipmentValueCard } from '../accounting/ShipmentValueCard'
import { MovementCard, ScrapCard, SilverStockCard, ValueStockCard } from '../accounting/StockCards'
import { useAuth } from '../auth/AuthContext'
import { canSeeAccounting } from '../auth/screenAccess'
import { PageHeader } from '../components/ui'
import { todayKey } from '../dashboard/lossReport'
import { rangeLabel } from '../dashboard/overviewPeriod'
import { CARD_RADIUS, Segmented } from '../dashboard/overviewShared'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'

/** Màn Kế toán: doanh thu, chi phí, giá trị xuất, nhập xuất tồn, mạt thu hồi và sổ thu chi. */
export function AccountingPage() {
  const { user } = useAuth()
  const allowed = canSeeAccounting(user)
  const [params, setParams] = useSearchParams()
  const today = todayKey()
  const unitParam = params.get('unit')
  const dateParam = params.get('date')
  const unit: AccountingUnit = isUnit(unitParam) ? unitParam : 'month'
  const date = isDayKey(dateParam) && dateParam <= today ? dateParam : today
  const range = unitRange(unit, date)
  const tab = params.get('tab') === 'ledger' ? 'ledger' : 'overview'
  // Đang ghi khoản mới ('new') hoặc sửa một khoản.
  const [editing, setEditing] = useState<CashEntry | 'new' | null>(null)
  const [lastEntry, setLastEntry] = useState<CashEntry | null>(null)
  const openEntry = (entry: CashEntry | 'new') => {
    setLastEntry(entry === 'new' ? null : entry)
    setEditing(entry)
  }

  const overview = useQuery({
    queryKey: ['accounting', 'overview', unit, range.from],
    queryFn: () => getAccountingOverviewApi(unit, range.from),
    enabled: allowed && tab === 'overview',
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })

  if (!allowed) {
    return (
      <Stack spacing={2}>
        <PageHeader title="Kế toán" />
        <Typography variant="body2" color="text.secondary">
          Chỉ kế toán và quản trị xem được màn này.
        </Typography>
      </Stack>
    )
  }

  const patch = (next: Record<string, string | null>) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        for (const [key, value] of Object.entries(next)) {
          if (value == null) updated.delete(key)
          else updated.set(key, value)
        }
        return updated
      },
      { replace: true },
    )
  const data = overview.data
  const atLatest = range.to >= today

  return (
    <Stack spacing={2} sx={{ width: '100%', maxWidth: 1480, mx: 'auto', pb: 3 }}>
      <PageHeader
        title="Doanh thu, chi phí và đối soát"
        subtitle="Bấm vào số hoặc biểu đồ để xem dữ liệu chi tiết"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => openEntry('new')}>
            Ghi thu chi
          </Button>
        }
      />
      <Tabs
        value={tab}
        onChange={(_, value: string) => patch({ tab: value === 'ledger' ? 'ledger' : null })}
        sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 40 }}
      >
        <Tab value="overview" label="Tổng hợp" sx={{ minHeight: 40 }} />
        <Tab value="ledger" label="Sổ thu chi" sx={{ minHeight: 40 }} />
      </Tabs>

      <Stack
        direction={{ xs: 'column', md: 'row' }}
        sx={{ gap: 1.25, justifyContent: 'space-between', alignItems: { md: 'center' } }}
      >
        <Typography variant="body2" color="text.secondary">
          Kỳ{' '}
          <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
            {rangeLabel(range.from, range.to)}
          </Box>
          {tab === 'overview' && data && data.period.from === range.from && data.period.unit === unit
            ? ` · so với ${rangeLabel(data.period.previousFrom, data.period.previousTo)}`
            : ''}
        </Typography>
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Stack direction="row" sx={{ alignItems: 'center' }}>
            <Tooltip title={`Xem ${unitWord(unit)} trước`}>
              <IconButton
                size="small"
                aria-label={`Xem ${unitWord(unit)} trước`}
                onClick={() => patch({ date: shiftPeriod(unit, date, -1) })}
              >
                <ChevronLeftIcon />
              </IconButton>
            </Tooltip>
            <Typography
              aria-live="polite"
              sx={{ fontWeight: 700, minWidth: unit === 'week' ? 200 : 116, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
            >
              {periodLabel(unit, date)}
            </Typography>
            <Tooltip title={atLatest ? '' : `Xem ${unitWord(unit)} sau`}>
              <span>
                <IconButton
                  size="small"
                  aria-label={`Xem ${unitWord(unit)} sau`}
                  disabled={atLatest}
                  onClick={() => patch({ date: shiftPeriod(unit, date, 1) })}
                >
                  <ChevronRightIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
          <Segmented label="Kỳ xem" options={UNIT_OPTIONS} value={unit} onChange={(value) => patch({ unit: value })} />
        </Stack>
      </Stack>

      {tab === 'ledger' ? (
        <LedgerPanel from={range.from} to={range.to} onEdit={openEntry} />
      ) : (
        <>
          {overview.isError ? (
            <Alert
              severity="error"
              action={
                <Button color="inherit" onClick={() => void overview.refetch()}>
                  Thử lại
                </Button>
              }
            >
              Không tải được số liệu kế toán: {overview.error.message}
            </Alert>
          ) : null}
          {data ? (
            <Stack spacing={2} sx={{ opacity: overview.isPlaceholderData ? 0.6 : 1, transition: 'opacity 120ms' }}>
              <Content data={data} onMonth={(day) => patch({ unit: 'month', date: day })} />
            </Stack>
          ) : overview.isError ? null : (
            <Stack spacing={2} aria-busy="true" aria-label="Đang tải số liệu kế toán">
              {[112, 300, 260, 480].map((height) => (
                <Skeleton key={height} variant="rounded" height={height} sx={{ borderRadius: CARD_RADIUS }} />
              ))}
            </Stack>
          )}
          <AccountingDrawer />
        </>
      )}
      <CashEntryDialog open={editing != null} entry={lastEntry} onClose={() => setEditing(null)} />
    </Stack>
  )
}

function Content({ data, onMonth }: { data: AccountingOverview; onMonth: (day: string) => void }) {
  return (
    <>
      <TotalCards data={data} />
      <Box
        sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(0, 1fr)' } }}
      >
        <IncomeCard data={data} />
        <ExpenseCard data={data} />
      </Box>
      <TrendCard data={data} onMonth={onMonth} />
      <ShipmentValueCard data={data} />
      <SilverStockCard data={data} />
      <ValueStockCard data={data} />
      <MovementCard data={data} />
      <ScrapCard data={data} />
    </>
  )
}
