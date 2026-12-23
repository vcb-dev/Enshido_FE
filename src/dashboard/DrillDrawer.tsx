import { useRef, type ReactNode } from 'react'
import { Box, Drawer, IconButton, Link, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link as RouterLink } from 'react-router-dom'
import { formatCt, formatQty } from '../api/inventory'
import { getWorkerOutputDetailApi, LOSS_STAGE_LABEL } from '../api/lossReports'
import {
  getBrokenStonesApi,
  getFinishedDrillApi,
  getKeeperPendingDrillApi,
  getPerformanceDrillApi,
  getPlannedDrillApi,
  getQcCheckDrillApi,
  getRepairDrillApi,
  getShippedOrdersApi,
  getSilverDrillApi,
  getStoneDrillApi,
  type FinishedDrillRow,
  type OverviewDebt,
  type OverviewStageKey,
  type OverviewTicket,
  type PerformanceStatus,
  type PlannedDrillRow,
  type ProductionOverview,
  type QcCheckRow,
  type QcResult,
} from '../api/productionOrders'
import { useAuth } from '../auth/AuthContext'
import { canAccessPath } from '../auth/homePath'
import { canAny, Permission } from '../auth/permissions'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'
import { productionStatusLabel } from '../orders/catalog'
import { activeRange, drillTickets, ticketFilters, type DrillKind, type DrillSpec } from './drill'
import { Caption, DrillView, PlaceCell, type DrillColumn, type DrillFilter } from './DrillView'
import { daysLate, OVERDUE_ALERT_DAYS } from './overviewMetrics'
import { dateLabel, rangeLabel } from './overviewPeriod'
import { dayLabel, fmt, fmt1, Pill } from './overviewShared'
import { filterShipped, summarizeShipped, type ShippedOrderItem } from './shippedOrders'
import { useDrill } from './useDrill'

type ViewProps = { spec: DrillSpec; overview?: ProductionOverview; update: (patch: Partial<DrillSpec>) => void }

const STAGE_NAME: Record<string, string> = {
  MODEL: '3D / Sáp',
  MODEL3D: '3D',
  WAX: 'Sáp',
  CASTING: 'Đúc',
  CUT: 'Cắt cây',
  FILING: 'Nguội',
  STONE_SETTING: 'Vào đá',
  ENGRAVING: 'Khắc',
  POLISHING: 'Đánh bóng',
  PLATING: 'Xi',
  STOCK: 'Chờ nhập kho',
}
const PERFORMANCE_NAME: Record<PerformanceStatus, string> = {
  PENDING: 'Chưa làm',
  WORKING: 'Đang làm',
  DONE: 'Hoàn thiện',
  DEFECT: 'Lỗi',
}
const sum = <T,>(rows: readonly T[], pick: (row: T) => number | string | null) =>
  rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0)
const distinct = <T,>(rows: readonly T[], pick: (row: T) => string) => new Set(rows.map(pick)).size
const sp = (value: number) => `${fmt(value)} sp`
const gram = (value: number) => `${fmt1(value)} g`
const isKeyIn = <K extends string>(map: Record<K, string>, key: string | undefined): key is K =>
  key != null && key in map

/** Tiêu đề và dòng phụ của ngăn, đọc thẳng từ thứ vừa bấm. */
function heading(spec: DrillSpec): { title: string; subtitle: string } {
  const { from, to } = activeRange(spec)
  const range = from && to ? rangeLabel(from, to) : ''
  const stage = spec.stage ? (STAGE_NAME[spec.stage] ?? spec.stage) : ''
  const titles: Record<DrillKind, { title: string; subtitle: string }> = {
    tickets: {
      title: spec.late ? 'Phiếu quá hạn' : stage ? `Hàng ở khâu ${stage}` : 'Hàng đang trong xưởng',
      subtitle:
        spec.late === 'overdue7'
          ? `Trễ hơn ${OVERDUE_ALERT_DAYS} ngày so với hạn giao, hàng còn trong xưởng`
          : spec.late
            ? 'Đã qua hạn giao, hàng còn trong xưởng'
            : 'Số hiện tại, mỗi sản phẩm tính một lần',
    },
    debts: {
      title: spec.show === 'soon' ? 'Đơn sắp đến hạn giao' : 'Đơn đang nợ',
      subtitle: spec.show === 'soon' ? 'Chưa xuất đủ, hạn giao trong vài ngày tới' : 'Quá hạn giao, chưa xuất đủ',
    },
    shipments: { title: 'Đơn hàng xuất', subtitle: `${range} · theo ngày xuất trên phiếu` },
    qc: { title: 'Lượt QC', subtitle: `${range} · theo ngày QC nhận lại hàng` },
    defects: {
      title: stage ? `Hàng kiểm ở khâu ${stage}` : spec.type === 'none' ? 'Lỗi chưa phân loại' : 'Hàng lỗi',
      subtitle: stage ? range : `${range} · mọi khâu, gồm cả Đúc`,
    },
    finished: {
      title: spec.show === 'plan' ? 'Kế hoạch giao' : 'Thành phẩm nhập kho',
      subtitle: `${range} · ${spec.show === 'plan' ? 'theo hạn giao của đơn' : 'theo ngày thủ kho nhận'}`,
    },
    repairs: { title: 'Hàng gửi sửa chưa trả', subtitle: 'Số hiện tại, món gửi lâu nhất lên đầu' },
    silver: { title: 'Bạc tại thợ', subtitle: 'Khâu chưa trả: TL giao và phần bạc xuất thêm' },
    stones: { title: 'Đá đang giao', subtitle: 'Đá đã cấp cho phiếu Vào đá, chưa quyết toán' },
    keeper: { title: 'Bàn giao chờ thủ kho', subtitle: 'QC đã nhận lại, chờ thủ kho xác nhận' },
    performance: {
      title: `${stage} · ${isKeyIn(PERFORMANCE_NAME, spec.status) ? PERFORMANCE_NAME[spec.status] : ''}`,
      subtitle:
        spec.status === 'PENDING' || spec.status === 'WORKING' ? 'Việc đang ở thợ lúc này' : `${range} · theo lúc nhận lại`,
    },
    output: {
      title: spec.show === 'loss' ? 'Hao hụt bạc của thợ' : 'Sản lượng thợ',
      subtitle: `Tháng ${Number(spec.month?.slice(5) ?? 0)}/${spec.month?.slice(0, 4) ?? ''}${stage ? ` · khâu ${stage}` : ''}`,
    },
    broken: {
      title: 'Đá vỡ',
      subtitle: spec.month ? `Tháng ${Number(spec.month.slice(5))}/${spec.month.slice(0, 4)} · trong kỳ ${range}` : range,
    },
  }
  return titles[spec.kind]
}

const VIEWS: Record<DrillKind, (props: ViewProps) => ReactNode> = {
  tickets: TicketsDrill,
  debts: DebtsDrill,
  shipments: ShipmentsDrill,
  qc: QcDrill,
  defects: QcDrill,
  finished: FinishedDrill,
  repairs: RepairsDrill,
  silver: SilverDrill,
  stones: StonesDrill,
  keeper: KeeperDrill,
  performance: PerformanceDrill,
  output: OutputDrill,
  broken: BrokenDrill,
}

/** Ngăn bên phải (điện thoại: cả màn hình) liệt kê dữ liệu đứng sau con số vừa bấm. */
export function DrillDrawer({ overview }: { overview?: ProductionOverview }) {
  const { spec, update, close } = useDrill()
  // Giữ nội dung cũ trong lúc ngăn trượt ra.
  const last = useRef(spec)
  if (spec) last.current = spec
  const shown = spec ?? last.current
  const head = shown ? heading(shown) : null
  const View = shown ? VIEWS[shown.kind] : null
  // Bấm số khác thì dựng lại thân ngăn (xoá ô tìm, trang); đổi nút lọc thì giữ.
  const identity = shown ? JSON.stringify({ ...shown, show: undefined, prev: undefined }) : ''
  return (
    <Drawer
      anchor="right"
      open={Boolean(spec)}
      onClose={close}
      slotProps={{
        paper: {
          role: 'dialog',
          'aria-modal': true,
          'aria-labelledby': 'drill-title',
          sx: { width: { xs: '100%', sm: 'min(760px, 92vw)' }, border: 0 },
        },
      }}
    >
      {shown && head && View ? (
        <>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1,
              px: { xs: 2, sm: 3 },
              py: 2,
              borderBottom: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography id="drill-title" component="h2" sx={{ fontSize: '1.125rem', fontWeight: 700, lineHeight: 1.35 }}>
                {head.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {head.subtitle}
              </Typography>
            </Box>
            <IconButton onClick={close} aria-label="Đóng" edge="end">
              <CloseIcon />
            </IconButton>
          </Box>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: { xs: 2, sm: 3 }, py: 2.5 }}>
            <View key={identity} spec={shown} overview={overview} update={update} />
          </Box>
        </>
      ) : null}
    </Drawer>
  )
}

/** Truy vấn chi tiết: khoá nằm dưới `production-orders` để thao tác ở màn khác làm mới luôn. */
function useDrillQuery<T>(key: unknown[], queryFn: () => Promise<T>) {
  const query = useQuery({
    queryKey: ['production-orders', 'drill', ...key],
    queryFn,
    placeholderData: keepPreviousData,
    ...liveRefresh(LIVE_REFRESH_MS.background),
  })
  return {
    data: query.data,
    // Đổi kỳ / bộ lọc: đợi số mới, không để số cũ dưới nhãn mới.
    loading: query.isPending || query.isPlaceholderData,
    error: query.isError && !query.data ? query.error : null,
    onRetry: () => void query.refetch(),
  }
}

/** "17/12–23/12" — năm đã có ở dòng phụ của ngăn. */
const shortRange = (from: string, to: string) => (from === to ? dayLabel(from) : `${dayLabel(from)}–${dayLabel(to)}`)

/** Nút Kỳ này / Kỳ trước — chỉ hiện khi số vừa bấm có kỳ để so. */
function periodFilter({ spec, update }: ViewProps): DrillFilter[] {
  if (!spec.pfrom || !spec.pto || !spec.from || !spec.to) return []
  return [
    {
      label: 'Kỳ',
      value: spec.prev === '1' ? 'previous' : 'current',
      onChange: (value) => update({ prev: value === 'previous' ? '1' : undefined }),
      options: [
        { value: 'current', label: `Kỳ này (${shortRange(spec.from, spec.to)})` },
        { value: 'previous', label: `Kỳ trước (${shortRange(spec.pfrom, spec.pto)})` },
      ],
    },
  ]
}

const placeText = (row: { code: string; orderCode?: string | null; productName?: string | null }) => [
  row.code,
  row.orderCode,
  row.productName,
]
const placeColumn = <T extends { code: string; isTicket: boolean; orderCode: string | null; productName: string }>(
  header = 'Phiếu',
): DrillColumn<T> => ({ key: 'place', header, render: (row) => <PlaceCell {...row} /> })
const dayColumn = <T extends { day: string }>(header: string, wide = false): DrillColumn<T> => ({
  key: 'day',
  header,
  num: true,
  wide,
  render: (row) => dayLabel(row.day),
})

function lateText(days: number) {
  if (days > 0) return <Pill tone={days > OVERDUE_ALERT_DAYS ? 'error' : 'warning'}>Trễ {fmt(days)} ngày</Pill>
  if (days === 0) return <Pill tone="warning">Đến hạn hôm nay</Pill>
  return <Pill tone="neutral">Còn {fmt(-days)} ngày</Pill>
}

function TicketsDrill({ spec, overview, update }: ViewProps) {
  const today = overview?.today ?? ''
  const base = overview ? drillTickets(overview.tickets, spec, today) : []
  const filters = ticketFilters(spec, today)
  const active = filters.find((filter) => filter.value === spec.show) ?? filters[0]
  const rows = base.filter(active.match)
  const stageLabel = (stage: OverviewStageKey) =>
    overview?.stages.find((item) => item.key === stage)?.label ?? stage
  const columns: DrillColumn<OverviewTicket>[] = [
    {
      key: 'place',
      header: 'Phiếu',
      render: (row) => <PlaceCell {...row} isTicket={row.subTicketNo != null} />,
    },
    {
      key: 'stage',
      header: 'Công đoạn',
      render: (row) => (
        <>
          {stageLabel(row.stage)}
          <Caption>{row.working ? 'Đang làm' : 'Chờ xử lý'}</Caption>
        </>
      ),
    },
    { key: 'worker', header: 'Phụ trách', wide: true, render: (row) => row.assignee ?? '—' },
    { key: 'qty', header: 'SL', num: true, render: (row) => sp(row.qty) },
    {
      key: 'due',
      header: 'Hạn giao',
      num: true,
      render: (row) =>
        row.dueDate ? (
          <>
            {lateText(daysLate(row.dueDate, today))}
            <Caption>{dayLabel(row.dueDate)}</Caption>
          </>
        ) : (
          '—'
        ),
    },
  ]
  return (
    <DrillView
      loading={!overview}
      summary={[
        { label: 'Phiếu', value: fmt(rows.length) },
        { label: 'Sản phẩm', value: fmt(sum(rows, (row) => row.qty)) },
      ]}
      filters={[
        {
          label: 'Lọc phiếu',
          value: active.value,
          options: filters.map((filter) => ({
            value: filter.value,
            label: `${filter.label} · ${fmt(base.filter(filter.match).length)}`,
          })),
          onChange: (show) => update({ show }),
        },
      ]}
      rows={rows}
      rowKey={(row) => `${row.orderId}-${row.subTicketNo ?? 0}`}
      columns={columns}
      searchText={(row) => [...placeText(row), row.assignee, stageLabel(row.stage)]}
      empty="Không có phiếu nào."
    />
  )
}

function DebtsDrill({ spec, overview, update }: ViewProps) {
  const debts = overview?.debts
  const soon = spec.show === 'soon'
  const lateDays = debts?.lateDays ?? 0
  const isLate = (item: OverviewDebt) => item.daysLate > lateDays
  const all = debts ? (soon ? debts.dueSoonItems : debts.items) : []
  const rows = spec.show === 'late' ? all.filter(isLate) : all
  return (
    <DrillView
      loading={!debts}
      summary={[
        { label: 'Đơn', value: fmt(rows.length) },
        { label: 'Còn phải giao', value: sp(sum(rows, (row) => row.owedQty)) },
        { label: 'SL đặt', value: sp(sum(rows, (row) => row.orderedQty)) },
      ]}
      filters={
        soon
          ? []
          : [
              {
                label: 'Lọc đơn nợ',
                value: spec.show === 'late' ? 'late' : 'all',
                options: [
                  { value: 'all', label: `Tất cả · ${fmt(all.length)}` },
                  { value: 'late', label: `Trễ hơn ${lateDays} ngày · ${fmt(all.filter(isLate).length)}` },
                ],
                onChange: (show) => update({ show }),
              },
            ]
      }
      rows={rows}
      rowKey={(row) => row.key}
      columns={[
        {
          key: 'code',
          header: 'Đơn',
          render: (row) => (
            <>
              <Link component={RouterLink} to={`/orders/${row.orderCode}`} underline="hover" sx={{ fontWeight: 700 }}>
                {row.code}
              </Link>
              <Caption>{row.productName}</Caption>
            </>
          ),
        },
        { key: 'stage', header: 'Đang ở khâu', render: (row) => row.stageLabel },
        {
          key: 'owed',
          header: 'Còn phải giao',
          num: true,
          render: (row) => (
            <>
              {sp(row.owedQty)}
              <Caption>đặt {fmt(row.orderedQty)}</Caption>
            </>
          ),
        },
        {
          key: 'due',
          header: 'Hạn giao',
          num: true,
          render: (row) => (
            <>
              {lateText(row.daysLate)}
              <Caption>{dayLabel(row.dueDate)}</Caption>
            </>
          ),
        },
      ]}
      searchText={(row) => [row.code, row.orderCode, row.productName, row.stageLabel]}
      empty={soon ? 'Không có đơn nào sắp đến hạn.' : 'Mọi đơn tới hạn đều đã giao đủ.'}
    />
  )
}

function ShipmentsDrill(props: ViewProps) {
  const { spec, update } = props
  const { user } = useAuth()
  const canOpen = canAny(
    user,
    Permission.SCREEN_WAREHOUSE_THANH_PHAM,
    Permission.WAREHOUSE_KEEPER,
    Permission.ACCOUNTING_APPROVE,
  )
  const { from, to } = activeRange(spec)
  const query = useDrillQuery(['shipments', from, to], () => getShippedOrdersApi({ from, to }))
  const all = filterShipped(query.data?.items ?? [], spec.customer ?? null, spec.q ?? '')
  const pending = all.filter((item) => item.pendingApproval)
  const rows = spec.show === 'pending' ? pending : all
  const summary = summarizeShipped(rows)
  const carried = [spec.customer && `khách ${spec.customer}`, spec.q && `từ khoá "${spec.q}"`].filter(Boolean)
  return (
    <DrillView<ShippedOrderItem>
      {...query}
      note={carried.length ? `Đang lọc theo ${carried.join(', ')}.` : undefined}
      summary={[
        { label: 'Đơn', value: fmt(summary.orders) },
        { label: 'Sản phẩm', value: fmt(summary.qty) },
        { label: 'Phiếu xuất', value: fmt(summary.shipments) },
      ]}
      filters={[
        ...periodFilter(props),
        {
          label: 'Trạng thái',
          value: spec.show === 'pending' ? 'pending' : 'all',
          options: [
            { value: 'all', label: 'Tất cả' },
            { value: 'pending', label: `Chờ kế toán · ${fmt(distinct(pending, (item) => item.shipmentCode))} phiếu` },
          ],
          onChange: (show) => update({ show }),
        },
      ]}
      rows={rows}
      rowKey={(row) => row.key}
      columns={[
        {
          key: 'shipment',
          header: 'Phiếu xuất',
          render: (row) => (
            <>
              {canOpen ? (
                <Link
                  component={RouterLink}
                  to={`/finished-goods/shipments/${row.shipmentCode}`}
                  underline="hover"
                  sx={{ fontWeight: 700 }}
                >
                  {row.shipmentCode}
                </Link>
              ) : (
                row.shipmentCode
              )}
              <Caption>
                {dayLabel(row.shippedAt)} · {row.customerName}
              </Caption>
            </>
          ),
        },
        {
          key: 'order',
          header: 'Đơn',
          render: (row) => (
            <>
              <Link component={RouterLink} to={`/orders/${row.orderCodes[0]}`} underline="hover" sx={{ fontWeight: 600 }}>
                {row.intakeCode ?? row.orderCodes[0]}
              </Link>
              <Caption>{row.productNames.join(', ')}</Caption>
            </>
          ),
        },
        { key: 'qty', header: 'SL', num: true, render: (row) => sp(row.qty) },
        {
          key: 'status',
          header: 'Trạng thái',
          wide: true,
          render: (row) => (
            <Pill tone={row.pendingApproval ? 'warning' : 'success'}>
              {row.pendingApproval ? 'Chờ kế toán' : 'Đã xác nhận'}
            </Pill>
          ),
        },
      ]}
      searchText={(row) => [
        row.shipmentCode,
        row.customerName,
        row.intakeCode,
        ...row.orderCodes,
        ...row.sxCodes,
        ...row.productNames,
        row.placedBy,
      ]}
      empty="Không có hàng xuất trong khoảng này."
    />
  )
}

/** Dùng chung cho lượt QC (đạt lần đầu hay không) và hàng lỗi (theo SL, có cả khâu Đúc). */
function QcDrill(props: ViewProps) {
  const { spec, update } = props
  const { user } = useAuth()
  const byAmount = spec.kind === 'defects'
  const { from, to } = activeRange(spec)
  const results: QcResult[] = ['all', 'pass', 'fail']
  const result = results.find((item) => item === spec.show) ?? 'all'
  const query = useDrillQuery(['qc', spec.kind, from, to, spec.stage, spec.type, result], () =>
    getQcCheckDrillApi({ view: byAmount ? 'defect' : 'qc', from, to, stage: spec.stage, type: spec.type, result }),
  )
  const data = query.data
  const checks = data?.summary.checks ?? 0
  const passed = data?.summary.passed ?? 0
  const amount = (data?.summary.good ?? 0) + (data?.summary.defect ?? 0)
  const share = (part: number, total: number) => (total ? `${fmt1((part / total) * 100)}%` : '—')
  const typeName = spec.type ? data?.rows.find((row) => row.typeName)?.typeName : null
  const columns: DrillColumn<QcCheckRow>[] = [
    placeColumn(),
    {
      key: 'stage',
      header: 'Khâu',
      render: (row) => (
        <>
          {row.stageLabel}
          <Caption>{row.worker}</Caption>
        </>
      ),
    },
    {
      key: 'result',
      header: 'Kết quả',
      render: (row) => (
        <>
          {row.defect > 0 ? (
            <Pill tone="error">{fmt(row.defect)} lỗi</Pill>
          ) : row.firstPass || byAmount ? (
            <Pill tone="success">Đạt</Pill>
          ) : (
            <Pill tone="warning">{row.attempt > 1 ? `Làm lại lần ${row.attempt}` : 'Có báo lỗi'}</Pill>
          )}
          <Caption>{row.reason ?? row.typeName}</Caption>
        </>
      ),
    },
    { key: 'good', header: 'SL đạt', num: true, render: (row) => fmt(row.good) },
    {
      key: 'day',
      header: 'Ngày',
      num: true,
      wide: true,
      render: (row) => (
        <>
          {dayLabel(row.day)}
          <Caption>{row.checkedBy}</Caption>
        </>
      ),
    },
  ]
  return (
    <DrillView
      {...query}
      summary={
        byAmount
          ? [
              { label: typeName ?? 'Hàng lỗi', value: sp(data?.summary.defect ?? 0) },
              ...(spec.type
                ? [{ label: 'Lượt có lỗi', value: fmt(checks) }]
                : [
                    { label: 'Đã kiểm', value: sp(amount) },
                    { label: 'Tỷ lệ lỗi', value: share(data?.summary.defect ?? 0, amount) },
                  ]),
            ]
          : [
              { label: 'Đạt lần đầu', value: share(passed, checks) },
              { label: 'Lượt đạt', value: `${fmt(passed)} / ${fmt(checks)}` },
              { label: 'Hàng lỗi', value: sp(data?.summary.defect ?? 0) },
            ]
      }
      filters={[
        ...periodFilter(props),
        ...(spec.type
          ? []
          : [
              {
                label: 'Kết quả kiểm',
                value: result,
                options: data
                  ? [
                      { value: 'all', label: `Tất cả · ${fmt(checks)} lượt` },
                      { value: 'fail', label: `${byAmount ? 'Có lỗi' : 'Không đạt'} · ${fmt(checks - passed)}` },
                      { value: 'pass', label: `${byAmount ? 'Không lỗi' : 'Đạt lần đầu'} · ${fmt(passed)}` },
                    ]
                  : [],
                onChange: (show: string) => update({ show }),
              },
            ]),
      ]}
      note={
        data && data.total > data.rows.length
          ? `Danh sách hiện ${fmt(data.rows.length)} lượt mới nhất trong ${fmt(data.total)} lượt; số tổng ở trên tính đủ.`
          : undefined
      }
      rows={data?.rows ?? []}
      rowKey={(row) => row.id}
      columns={columns}
      searchText={(row) => [...placeText(row), row.stageLabel, row.worker, row.checkedBy, row.typeName, row.reason]}
      empty={checks ? 'Không có lượt nào thuộc nhóm này.' : 'Không có lượt kiểm nào trong khoảng này.'}
      links={canSeeQc(user) ? [{ to: '/qc-tickets', label: 'Mở màn Phiếu QC' }] : []}
    />
  )
}

const canSeeQc = (user: ReturnType<typeof useAuth>['user']) => Boolean(user && canAccessPath(user, '/qc-tickets'))

function FinishedDrill(props: ViewProps) {
  const { spec, update } = props
  const plan = spec.show === 'plan'
  const { from, to } = activeRange(spec)
  type Row = FinishedDrillRow & Partial<PlannedDrillRow>
  const finished = useDrillQuery<{ rows: Row[] }>(['finished', plan ? 'plan' : 'actual', from, to], () =>
    plan ? getPlannedDrillApi({ from, to }) : getFinishedDrillApi({ from, to }),
  )
  const rows = finished.data?.rows ?? []
  const columns: DrillColumn<Row>[] = [
    placeColumn('Đơn'),
    { key: 'qty', header: plan ? 'SL đơn' : 'SL nhập', num: true, render: (row) => sp(row.qty) },
    ...(plan
      ? ([
          { key: 'stocked', header: 'Đã nhập kho', num: true, render: (row) => sp(row.stockedQty ?? 0) },
          {
            key: 'status',
            header: 'Trạng thái',
            wide: true,
            render: (row) => (row.status ? productionStatusLabel(row.status) : '—'),
          },
        ] satisfies DrillColumn<Row>[])
      : []),
    dayColumn(plan ? 'Hạn giao' : 'Ngày nhập'),
  ]
  return (
    <DrillView
      {...finished}
      summary={[
        { label: 'Đơn', value: fmt(rows.length) },
        { label: plan ? 'SL phải giao' : 'Đã nhập kho', value: sp(sum(rows, (row) => row.qty)) },
        ...(plan ? [{ label: 'Đã nhập kho', value: sp(sum(rows, (row) => row.stockedQty ?? 0)) }] : []),
      ]}
      filters={[
        {
          label: 'Dãy số',
          value: plan ? 'plan' : 'actual',
          options: [
            { value: 'actual', label: 'Thực tế' },
            { value: 'plan', label: 'Kế hoạch' },
          ],
          onChange: (show) => update({ show }),
        },
        ...periodFilter(props),
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={columns}
      searchText={placeText}
      empty={plan ? 'Không có đơn nào hạn giao trong khoảng này.' : 'Kho chưa nhận thành phẩm trong khoảng này.'}
    />
  )
}

function RepairsDrill() {
  const { user } = useAuth()
  const query = useDrillQuery(['repairs'], getRepairDrillApi)
  const rows = query.data?.rows ?? []
  return (
    <DrillView
      {...query}
      summary={[
        // Một phiếu gom nhiều món; món không ghi số phiếu tính là một phiếu.
        { label: 'Phiếu', value: fmt(distinct(rows, (row) => (row.ticketCode ? `${row.source}|${row.ticketCode}` : row.id))) },
        { label: 'Chưa trả', value: sp(sum(rows, (row) => row.openQty)) },
        { label: 'Món', value: fmt(rows.length) },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          key: 'product',
          header: 'Hàng gửi sửa',
          render: (row) => (
            <>
              <Box component="span" sx={{ fontWeight: 600 }}>
                {[row.productCode, row.productName].filter(Boolean).join(' · ') || 'Chưa ghi tên'}
              </Box>
              <Caption>{row.content}</Caption>
            </>
          ),
        },
        {
          key: 'slip',
          header: 'Phiếu',
          render: (row) => (
            <>
              {row.ticketCode ?? 'Chưa có số'}
              <Caption>{[row.source, row.senderName].filter(Boolean).join(' · ')}</Caption>
            </>
          ),
        },
        {
          key: 'open',
          header: 'Chưa trả',
          num: true,
          render: (row) => (
            <>
              {sp(row.openQty)}
              {row.returnedQty ? <Caption>gửi {fmt(row.qty)}</Caption> : null}
            </>
          ),
        },
        { key: 'day', header: 'Ngày nhận', num: true, render: (row) => dayLabel(row.receivedAt) },
      ]}
      searchText={(row) => [row.productCode, row.productName, row.content, row.ticketCode, row.senderName, row.source]}
      empty="Không có hàng nào đang gửi sửa."
      links={
        user && canAccessPath(user, '/warehouses/sua-chua')
          ? [{ to: '/warehouses/sua-chua', label: 'Mở Kho sửa chữa' }]
          : []
      }
    />
  )
}

function SilverDrill() {
  const query = useDrillQuery(['silver'], getSilverDrillApi)
  const rows = query.data?.rows ?? []
  return (
    <DrillView
      {...query}
      summary={[
        { label: 'Bạc tại thợ', value: gram(sum(rows, (row) => row.weightGram)) },
        { label: 'Phiếu', value: fmt(rows.length) },
        { label: 'Thợ', value: fmt(distinct(rows, (row) => row.worker)) },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        placeColumn(),
        {
          key: 'worker',
          header: 'Thợ',
          render: (row) => (
            <>
              {row.worker}
              <Caption>{row.stageLabel}</Caption>
            </>
          ),
        },
        { key: 'qty', header: 'SL', num: true, wide: true, render: (row) => sp(row.qty) },
        {
          key: 'gram',
          header: 'TL bạc',
          num: true,
          render: (row) => (
            <>
              {formatQty(row.weightGram)} g
              {Number(row.extraGram) ? <Caption>gồm {formatQty(row.extraGram)} g xuất thêm</Caption> : null}
            </>
          ),
        },
        dayColumn('Ngày giao', true),
      ]}
      searchText={(row) => [...placeText(row), row.worker, row.stageLabel]}
      empty="Không có bạc nào đang ở thợ."
    />
  )
}

function StonesDrill() {
  const query = useDrillQuery(['stones'], getStoneDrillApi)
  const rows = query.data?.rows ?? []
  const count = sum(rows, (row) => row.stoneCount)
  return (
    <DrillView
      {...query}
      summary={[
        { label: 'Đá đang giao', value: formatCt(sum(rows, (row) => row.weightGram)) },
        ...(count ? [{ label: 'Số viên', value: fmt(count) }] : []),
        { label: 'Phiếu', value: fmt(distinct(rows, (row) => row.code)) },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        placeColumn(),
        {
          key: 'stone',
          header: 'Mã đá',
          render: (row) => (
            <>
              {row.materialSku ?? row.materialName}
              {row.materialSku ? <Caption>{row.materialName}</Caption> : null}
            </>
          ),
        },
        { key: 'count', header: 'Số viên', num: true, render: (row) => (row.stoneCount == null ? '—' : fmt(row.stoneCount)) },
        { key: 'weight', header: 'TL', num: true, render: (row) => formatCt(row.weightGram) },
        {
          key: 'day',
          header: 'Ngày cấp',
          num: true,
          wide: true,
          render: (row) => (
            <>
              {dayLabel(row.day)}
              <Caption>{row.issuedBy}</Caption>
            </>
          ),
        },
      ]}
      searchText={(row) => [...placeText(row), row.materialSku, row.materialName, row.issuedBy]}
      empty="Không có đá nào đang giao."
    />
  )
}

function KeeperDrill() {
  const { user } = useAuth()
  const query = useDrillQuery(['keeper'], getKeeperPendingDrillApi)
  const rows = query.data?.rows ?? []
  return (
    <DrillView
      {...query}
      summary={[
        { label: 'Phiếu chờ', value: fmt(rows.length) },
        { label: 'Hàng đạt', value: sp(sum(rows, (row) => row.good)) },
        { label: 'Hàng lỗi', value: sp(sum(rows, (row) => row.defect)) },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        placeColumn(),
        {
          key: 'stage',
          header: 'Khâu',
          render: (row) => (
            <>
              {row.stageLabel}
              <Caption>{row.worker}</Caption>
            </>
          ),
        },
        {
          key: 'qty',
          header: 'Đạt / lỗi',
          num: true,
          render: (row) => `${fmt(row.good)} / ${fmt(row.defect)}`,
        },
        {
          key: 'day',
          header: 'QC nhận lại',
          num: true,
          render: (row) => (
            <>
              {dayLabel(row.day)}
              <Caption>{row.checkedBy}</Caption>
            </>
          ),
        },
      ]}
      searchText={(row) => [...placeText(row), row.stageLabel, row.worker, row.checkedBy]}
      empty="Không có bàn giao nào chờ thủ kho."
      links={canSeeQc(user) ? [{ to: '/qc-tickets', label: 'Mở màn Phiếu QC để xác nhận' }] : []}
    />
  )
}

function PerformanceDrill({ spec }: ViewProps) {
  const { from = '', to = '', stage = '', status = '', worker } = spec
  const query = useDrillQuery(['performance', from, to, stage, status, worker], () =>
    getPerformanceDrillApi({ from, to, stage, status, worker }),
  )
  const rows = query.data?.rows ?? []
  return (
    <DrillView
      {...query}
      summary={[
        ...(worker ? [{ label: 'Thợ', value: rows[0]?.workerName ?? '—' }] : []),
        { label: 'Đơn', value: fmt(distinct(rows, (row) => row.code)) },
        { label: 'Sản phẩm', value: fmt(sum(rows, (row) => row.qty)) },
      ]}
      rows={rows}
      rowKey={(row) => `${row.workerKey}-${row.code}`}
      columns={[
        { key: 'place', header: 'Đơn', render: (row) => <PlaceCell {...row} isTicket={false} /> },
        ...(worker
          ? []
          : [{ key: 'worker', header: 'Thợ', render: (row) => row.workerName } satisfies DrillColumn<(typeof rows)[number]>]),
        { key: 'qty', header: 'SL', num: true, render: (row) => sp(row.qty) },
      ]}
      searchText={(row) => [...placeText(row), row.workerName]}
      empty="Không có đơn nào."
    />
  )
}

function OutputDrill({ spec, update }: ViewProps) {
  const month = spec.month ?? ''
  const query = useDrillQuery(['output', month], () => getWorkerOutputDetailApi(month))
  const match = (row: { workerKey: string; stage: string }) =>
    (!spec.worker || row.workerKey === spec.worker) && (!spec.stage || row.stage === spec.stage)
  const outputs = (query.data?.outputs ?? []).filter(match)
  const losses = (query.data?.losses ?? []).filter(match)
  const filter: DrillFilter = {
    label: 'Loại số',
    value: spec.show === 'loss' ? 'loss' : 'output',
    options: [
      { value: 'output', label: 'Sản lượng' },
      { value: 'loss', label: 'Hao hụt bạc' },
    ],
    onChange: (show) => update({ show }),
  }
  const name = spec.worker ? (outputs[0] ?? losses[0])?.workerName : null
  const nameTile = name ? [{ label: 'Thợ', value: name }] : []
  const workerColumn = {
    key: 'worker',
    header: spec.worker ? 'Khâu' : 'Thợ',
    render: (row: { workerName: string; stage: keyof typeof LOSS_STAGE_LABEL }) =>
      spec.worker ? (
        LOSS_STAGE_LABEL[row.stage]
      ) : (
        <>
          {row.workerName}
          <Caption>{LOSS_STAGE_LABEL[row.stage]}</Caption>
        </>
      ),
  }
  if (spec.show === 'loss') {
    const loss = sum(losses, (row) => row.lossGram)
    const product = sum(losses, (row) => row.productGram)
    return (
      <DrillView
        key="loss"
        {...query}
        filters={[filter]}
        note="Tính lúc thủ kho xác nhận, chưa trừ mạt trả cuối tuần. Số âm là trả về nhiều hơn TL giao."
        summary={[
          ...nameTile,
          { label: 'Hao hụt bạc', value: gram(loss) },
          { label: 'Trên TL hàng đạt', value: product > 0 ? `${((loss / product) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%` : '—' },
        ]}
        rows={losses}
        rowKey={(row) => `${row.code}-${row.stage}-${row.day}-${row.inGram}-${row.lossGram}`}
        columns={[
          {
            key: 'code',
            header: 'Phiếu',
            render: (row) => (
              <>
                <Link
                  component={RouterLink}
                  to={
                    row.stage === 'CASTING'
                      ? `/casting/${row.code}`
                      : `/${/-\d+$/.test(row.code) ? 'tickets' : 'orders'}/${row.code}`
                  }
                  underline="hover"
                  sx={{ fontWeight: 700 }}
                >
                  {row.code}
                </Link>
                <Caption>{sp(row.qty)}</Caption>
              </>
            ),
          },
          workerColumn,
          { key: 'in', header: 'TL giao', num: true, wide: true, render: (row) => `${formatQty(row.inGram)} g` },
          { key: 'product', header: 'TL hàng đạt', num: true, wide: true, render: (row) => `${formatQty(row.productGram)} g` },
          { key: 'loss', header: 'Hao', num: true, render: (row) => `${formatQty(row.lossGram)} g` },
          dayColumn('Ngày'),
        ]}
        searchText={(row) => [row.code, row.workerName, LOSS_STAGE_LABEL[row.stage]]}
        empty="Tháng này chưa có lượt nào chốt cân bạc."
        links={[{ to: '/loss-report', label: 'Mở báo cáo hao hụt theo tuần' }]}
      />
    )
  }
  return (
    <DrillView
      key="output"
      {...query}
      filters={[filter]}
      summary={[
        ...nameTile,
        { label: 'Sản lượng', value: `${fmt(sum(outputs, (row) => row.qty))} lượt sp` },
        { label: 'Số lệnh', value: fmt(distinct(outputs, (row) => row.orderId)) },
      ]}
      rows={outputs}
      rowKey={(row) => `${row.code}-${row.stage}-${row.day}-${outputs.indexOf(row)}`}
      columns={[
        placeColumn(),
        workerColumn,
        { key: 'qty', header: 'SL đạt', num: true, render: (row) => sp(row.qty) },
        dayColumn('Ngày'),
      ]}
      searchText={(row) => [...placeText(row), row.workerName, LOSS_STAGE_LABEL[row.stage]]}
      empty="Tháng này chưa có hàng đạt."
    />
  )
}

function BrokenDrill({ spec }: ViewProps) {
  const { from = '', to = '' } = spec
  const query = useDrillQuery(['broken', from, to], () => getBrokenStonesApi({ from, to }))
  const rows = (query.data?.items ?? []).filter(
    (item) => (!spec.worker || item.workerKey === spec.worker) && (!spec.month || item.day.startsWith(spec.month)),
  )
  const count = sum(rows, (row) => row.count)
  return (
    <DrillView
      {...query}
      summary={[
        ...(spec.worker ? [{ label: 'Thợ', value: rows[0]?.workerName ?? '—' }] : []),
        ...(count ? [{ label: 'Số viên', value: fmt(count) }] : []),
        { label: 'TL vỡ', value: formatCt(sum(rows, (row) => row.weight)) },
      ]}
      rows={rows}
      rowKey={(row) => `${row.ticketCode}-${row.materialLabel}-${rows.indexOf(row)}`}
      columns={[
        {
          key: 'ticket',
          header: 'Phiếu',
          render: (row) => <PlaceCell code={row.ticketCode} isTicket />,
        },
        ...(spec.worker
          ? []
          : [{ key: 'worker', header: 'Thợ', render: (row) => row.workerName } satisfies DrillColumn<(typeof rows)[number]>]),
        { key: 'stone', header: 'Mã đá', render: (row) => row.materialLabel },
        { key: 'count', header: 'Số viên', num: true, render: (row) => row.count ?? '—' },
        { key: 'weight', header: 'TL vỡ', num: true, render: (row) => formatCt(row.weight) },
        {
          key: 'day',
          header: 'Ngày QC',
          num: true,
          render: (row) => (
            <>
              {dateLabel(row.day)}
              <Caption>{row.qcName}</Caption>
            </>
          ),
        },
      ]}
      searchText={(row) => [row.ticketCode, row.workerName, row.materialLabel, row.qcName]}
      empty="Không có đá vỡ."
    />
  )
}
