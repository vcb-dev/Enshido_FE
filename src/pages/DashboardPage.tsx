import { Alert, Box, Button, Stack, Tab, Tabs, Typography } from '@mui/material'
import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { can, isWorkerOnly, Permission } from '../auth/permissions'
import { canSeeLossReport } from '../auth/screenAccess'
import { getProductionOverviewApi, type ProductionOverview } from '../api/productionOrders'
import { PageHeader } from '../components/ui'
import { DebtTable } from '../dashboard/DebtTable'
import { DecisionStrip } from '../dashboard/DecisionStrip'
import { DrillDrawer } from '../dashboard/DrillDrawer'
import { useDrill } from '../dashboard/useDrill'
import { DefectByStage, DefectByType, RecentDefects } from '../dashboard/DefectCards'
import { FinishedTrendChart } from '../dashboard/FinishedTrendChart'
import { MaterialControlCard } from '../dashboard/MaterialControlCard'
import { OverdueDonut } from '../dashboard/OverdueDonut'
import { OverviewKpis } from '../dashboard/OverviewKpis'
import { OverviewPeriodBar } from '../dashboard/OverviewPeriodBar'
import { TICKET_FILTERS, type TicketFilter } from '../dashboard/overviewMetrics'
import { defaultPeriod } from '../dashboard/overviewPeriod'
import { OverviewSkeleton } from '../dashboard/overviewShared'
import { QcRateChart } from '../dashboard/QcRateChart'
import { ShipmentsSection } from '../dashboard/ShipmentsSection'
import { StageBoard } from '../dashboard/StageBoard'
import { WatchTicketsTable } from '../dashboard/WatchTicketsTable'
import { BrokenStonePanel } from '../dashboard/BrokenStonePanel'
import { WorkerOrdersPanel } from '../dashboard/WorkerOrdersPanel'
import { WorkerOutputSection } from '../dashboard/WorkerOutputSection'
import { WorkerPerformancePanel } from '../dashboard/WorkerPerformancePanel'
import { ShippedOrdersPanel } from '../dashboard/ShippedOrdersPanel'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'

const TABS = [
  { value: 'overview', label: 'Tổng quan', subtitle: 'Bấm vào số hoặc biểu đồ để xem dữ liệu chi tiết' },
  { value: 'tracking', label: 'Theo dõi phiếu', subtitle: 'Phiếu đang trong xưởng, vật tư ngoài kho, thành phẩm nhập kho' },
  { value: 'workers', label: 'Hiệu suất thợ', subtitle: 'Số đơn / sản phẩm mỗi thợ làm xong ở từng khâu' },
  { value: 'worker-orders', label: 'Đơn theo thợ', subtitle: 'Trong tháng mỗi thợ làm những đơn nào, số lượng và hao hụt từng đơn' },
  { value: 'broken-stones', label: 'Đá vỡ', subtitle: 'Đá thợ làm vỡ ở Vào đá theo thợ / tháng' },
  { value: 'shipped', label: 'Đơn hàng xuất', subtitle: 'Đơn hàng xưởng đã xuất theo thời gian chọn' },
] as const
type DashboardTab = (typeof TABS)[number]['value']

export function DashboardPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const allowed = Boolean(user && can(user, Permission.SCREEN_DASHBOARD) && !isWorkerOnly(user))
  const tabParam = searchParams.get('tab')
  // Có hao hụt từng thợ nên chỉ thủ kho / kế toán / admin xem, như Báo cáo hao hụt.
  const tabs = TABS.filter((item) => item.value !== 'worker-orders' || canSeeLossReport(user))
  const current = tabs.find((item) => item.value === tabParam) ?? TABS[0]
  const tab: DashboardTab = current.value
  const filter = TICKET_FILTERS.find((value) => value === searchParams.get('filter')) ?? 'all'
  const [period, setPeriod] = useState(defaultPeriod)
  const usesOverview = tab === 'overview' || tab === 'tracking'
  const { spec: drill } = useDrill()
  // Hai ngăn này lọc thẳng từ báo cáo Tổng quan; mở bằng link ở tab khác thì vẫn phải nạp.
  const drillNeedsOverview = drill?.kind === 'tickets' || drill?.kind === 'debts'
  const overview = useQuery({
    queryKey: ['production-orders', 'overview', period.from, period.to, period.groupBy],
    queryFn: () => getProductionOverviewApi({ from: period.from, to: period.to, groupBy: period.groupBy }),
    enabled: allowed && (usesOverview || drillNeedsOverview),
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })
  const data = overview.data

  // Link cũ `/?tab=loss` (đã đánh dấu trang) chuyển sang màn Báo cáo hao hụt riêng.
  if (tabParam === 'loss') return <Navigate to="/loss-report" replace />

  if (!allowed) {
    return (
      <Stack spacing={2}>
        <PageHeader title="Tổng quan" />
        <Typography variant="body2" color="text.secondary">
          Tài khoản chưa được cấp quyền xem báo cáo Tổng quan.
        </Typography>
      </Stack>
    )
  }

  return (
    <Stack spacing={2} sx={{ width: '100%', maxWidth: 1480, mx: 'auto', pb: 3 }}>
      <PageHeader
        title="Tổng quan xưởng"
        subtitle={current.subtitle}
        actions={
          usesOverview && data ? (
            <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              Cập nhật{' '}
              {new Date(data.generatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
              {' · '}
              {new Date(data.generatedAt).toLocaleDateString('vi-VN')}
            </Typography>
          ) : null
        }
      />
      <Tabs
        value={tab}
        onChange={(_, value: DashboardTab) =>
          setSearchParams(value === 'overview' ? {} : { tab: value }, { replace: true })
        }
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 40 }}
      >
        {tabs.map((item) => (
          <Tab key={item.value} value={item.value} label={item.label} sx={{ minHeight: 40 }} />
        ))}
      </Tabs>

      {tab === 'workers' ? (
        <WorkerPerformancePanel />
      ) : tab === 'worker-orders' ? (
        <WorkerOrdersPanel />
      ) : tab === 'broken-stones' ? (
        <BrokenStonePanel />
      ) : tab === 'shipped' ? (
        <ShippedOrdersPanel />
      ) : (
        <>
          <OverviewPeriodBar
            value={period}
            onChange={setPeriod}
            previous={
              data &&
              data.period.from === period.from &&
              data.period.to === period.to &&
              data.period.groupBy === period.groupBy
                ? { from: data.period.previousFrom, to: data.period.previousTo }
                : undefined
            }
          />
          {overview.isError ? (
            <Alert
              severity="error"
              action={
                <Button color="inherit" onClick={() => void overview.refetch()}>
                  Thử lại
                </Button>
              }
            >
              Không tải được báo cáo Tổng quan: {overview.error.message}
            </Alert>
          ) : null}
          {data ? (
            <Stack spacing={2} sx={{ opacity: overview.isPlaceholderData ? 0.6 : 1, transition: 'opacity 120ms' }}>
              {tab === 'tracking' ? (
                <TrackingContent
                  data={data}
                  filter={filter}
                  onFilterChange={(next: TicketFilter) =>
                    setSearchParams(next === 'all' ? { tab: 'tracking' } : { tab: 'tracking', filter: next }, {
                      replace: true,
                    })
                  }
                />
              ) : (
                <OverviewContent data={data} />
              )}
            </Stack>
          ) : overview.isError ? null : (
            <OverviewSkeleton />
          )}
        </>
      )}
      <DrillDrawer overview={data} />
    </Stack>
  )
}

function OverviewContent({ data }: { data: ProductionOverview }) {
  const { user } = useAuth()
  const pair = (left: string) => ({
    display: 'grid',
    gap: 2,
    gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: left },
  })
  return (
    <>
      <DecisionStrip data={data} />
      <ShipmentsSection data={data} />
      <OverviewKpis data={data} />
      <StageBoard stages={data.stages} />
      <Box sx={pair('minmax(0, 1fr) minmax(0, 1fr)')}>
        <QcRateChart data={data} />
        <OverdueDonut data={data} />
      </Box>
      <Box sx={pair('minmax(0, 3fr) minmax(0, 2fr)')}>
        <DefectByStage defects={data.defects} period={data.period} />
        <DefectByType defects={data.defects} period={data.period} />
      </Box>
      {canSeeLossReport(user) ? <WorkerOutputSection today={data.today} /> : null}
      <DebtTable debts={data.debts} />
    </>
  )
}

/** Tab Theo dõi phiếu: thành phẩm nhập kho so kế hoạch, vật tư ngoài kho, danh sách phiếu trong xưởng. */
function TrackingContent({
  data,
  filter,
  onFilterChange,
}: {
  data: ProductionOverview
  filter: TicketFilter
  onFilterChange: (filter: TicketFilter) => void
}) {
  return (
    <>
      <WatchTicketsTable data={data} filter={filter} onFilterChange={onFilterChange} />
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 2fr) minmax(0, 1fr)' },
          alignItems: 'start',
        }}
      >
        <FinishedTrendChart trend={data.trend} period={data.period} />
        <Stack spacing={2}>
          <MaterialControlCard materials={data.materials} />
          <RecentDefects defects={data.defects} />
        </Stack>
      </Box>
    </>
  )
}
