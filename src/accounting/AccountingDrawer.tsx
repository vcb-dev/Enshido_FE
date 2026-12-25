import type { ReactNode } from 'react'
import { Link } from '@mui/material'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link as RouterLink } from 'react-router-dom'
import {
  getAccountingMovementsApi,
  getAccountingPurchasesApi,
  getAccountingRepairsApi,
  getAccountingScrapsApi,
  getAccountingShipmentsApi,
  getAccountingStockApi,
  getCashEntriesApi,
  type AccountingMovement,
  type AccountingShipment,
  type AccountingStockRow,
  type IncomeSource,
  type SilverRow,
} from '../api/accounting'
import { formatQty } from '../api/inventory'
import { type AccountingDrillKind, ACCOUNTING_DRILL_KINDS, type DrillSpec } from '../dashboard/drill'
import { DrillShell } from '../dashboard/DrillShell'
import { Caption, DrillView, type DrillColumn } from '../dashboard/DrillView'
import { dateLabel, rangeLabel } from '../dashboard/overviewPeriod'
import { fmt, Pill } from '../dashboard/overviewShared'
import {
  cashLabel,
  grams,
  INCOME_SOURCE,
  isCountedIncome,
  isExpenseCategory,
  isIncome,
  moneyFull,
  moneyShort,
  PURCHASE_LABEL,
} from './accounting'

type ViewProps = { spec: DrillSpec; update: (patch: Partial<DrillSpec>) => void }

/** Chỉ hạ chữ đầu, giữ nguyên S999 / S925. */
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

const SILVER_NAME: Record<SilverRow, string> = {
  S999: 'Bạc S999',
  S925: 'Bạc S925',
  ALLOY: 'Hội pha',
  RECOVERED: 'Bạc thu hồi',
  SCRAP: 'Mạt vụn thu hồi',
  OTHER: 'Bạc khác',
}
const GROUP_NAME: Record<string, string> = {
  SILVER: 'Bạc',
  STONE: 'Đá',
  CONSUMABLE: 'Vật tư tiêu hao',
  VALUES: 'Đá và vật tư tiêu hao',
}
const stockName = (spec: DrillSpec) =>
  (spec.status && SILVER_NAME[spec.status as SilverRow]) || GROUP_NAME[spec.type ?? ''] || 'Vật tư'

const TITLES: Record<AccountingDrillKind, (spec: DrillSpec) => { title: string; note: string }> = {
  income: () => ({ title: 'Doanh thu', note: 'phiếu xuất, hàng sửa đã trả và khoản thu trong sổ' }),
  expense: () => ({ title: 'Chi phí', note: 'phiếu nhập mua hàng và khoản chi trong sổ' }),
  sales: () => ({ title: 'Phiếu xuất thành phẩm', note: 'theo ngày xuất trên phiếu' }),
  stock: (spec) => ({ title: `Tồn ${lowerFirst(stockName(spec))}`, note: 'từng mã trong kho' }),
  moves: (spec) => ({ title: `Nhập xuất ${lowerFirst(stockName(spec))}`, note: 'từng phiếu kho' }),
  scrap: () => ({ title: 'Mạt thu hồi', note: 'theo ngày thủ kho nhận' }),
}

const VIEWS: Record<AccountingDrillKind, (props: ViewProps) => ReactNode> = {
  income: IncomeDrill,
  expense: ExpenseDrill,
  sales: SalesDrill,
  stock: StockDrill,
  moves: MovesDrill,
  scrap: ScrapDrill,
}
const isAccountingKind = (kind: string): kind is AccountingDrillKind =>
  ACCOUNTING_DRILL_KINDS.some((item) => item === kind)

/** Ngăn chi tiết của màn Kế toán. */
export function AccountingDrawer() {
  return (
    <DrillShell
      view={(spec, update) => {
        if (!isAccountingKind(spec.kind) || !spec.from || !spec.to) return null
        const { title, note } = TITLES[spec.kind](spec)
        const View = VIEWS[spec.kind]
        return {
          title,
          subtitle: `${rangeLabel(spec.from, spec.to)} · ${note}`,
          body: <View spec={spec} update={update} />,
        }
      }}
    />
  )
}

function useRangeQuery<T>(name: string, spec: DrillSpec, api: (range: { from: string; to: string }) => Promise<T>) {
  const range = { from: spec.from!, to: spec.to! }
  const query = useQuery({
    queryKey: ['accounting', name, range.from, range.to],
    queryFn: () => api(range),
    placeholderData: keepPreviousData,
  })
  return {
    data: query.data,
    loading: query.isPending || query.isPlaceholderData,
    error: query.isError && !query.data ? query.error : null,
    onRetry: () => void query.refetch(),
  }
}

/** Nhiều nguồn ghép một danh sách: chỉ hiện khi đủ hết, không để tổng thiếu một phần. */
function joined(...queries: ReturnType<typeof useRangeQuery>[]) {
  return {
    loading: queries.some((query) => query.loading),
    error: queries.find((query) => query.error)?.error ?? null,
    onRetry: () => queries.forEach((query) => query.onRetry()),
  }
}

const sum = <T,>(rows: readonly T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0)

const ShipmentLink = ({ code }: { code: string }) => (
  <Link component={RouterLink} to={`/finished-goods/shipments/${code}`} underline="hover" sx={{ fontWeight: 700 }}>
    {code}
  </Link>
)

/** Một dòng tiền thu / chi, gộp phiếu kho và sổ thu chi. */
type MoneyRow = {
  id: string
  day: string
  group: string
  title: ReactNode
  detail: string
  amount: number
  search: (string | null)[]
}

const MONEY_COLUMNS: DrillColumn<MoneyRow>[] = [
  {
    key: 'title',
    header: 'Khoản',
    render: (row) => (
      <>
        {row.title}
        <Caption>{row.detail}</Caption>
      </>
    ),
  },
  { key: 'amount', header: 'Số tiền', num: true, render: (row) => moneyFull(row.amount) },
  { key: 'day', header: 'Ngày', num: true, render: (row) => dateLabel(row.day) },
]

function MoneyDrill({
  spec,
  update,
  rows,
  options,
  empty,
  links,
  ...state
}: ViewProps & {
  rows: MoneyRow[]
  options: { value: string; label: string }[]
  empty: string
  links: { to: string; label: string }[]
  loading: boolean
  error: Error | null
  onRetry: () => void
}) {
  const show = options.some((option) => option.value === spec.show) ? spec.show! : 'all'
  const shown = rows
    .filter((row) => show === 'all' || row.group === show)
    .sort((a, b) => b.day.localeCompare(a.day))
  return (
    <DrillView
      {...state}
      filters={[
        {
          label: 'Khoản mục',
          value: show,
          options: [{ value: 'all', label: 'Tất cả' }, ...options],
          onChange: (value) => update({ show: value }),
        },
      ]}
      summary={[
        { label: 'Tổng tiền', value: moneyShort(sum(shown, (row) => row.amount)) },
        { label: 'Số khoản', value: fmt(shown.length) },
      ]}
      rows={shown}
      rowKey={(row) => row.id}
      columns={MONEY_COLUMNS}
      searchText={(row) => [row.detail, ...row.search]}
      empty={empty}
      links={links}
    />
  )
}

const LEDGER_LINK = { to: '/accounting?tab=ledger', label: 'Mở sổ thu chi' }

function IncomeDrill(props: ViewProps) {
  const sales = useRangeQuery('shipments', props.spec, getAccountingShipmentsApi)
  const repairs = useRangeQuery('repairs', props.spec, getAccountingRepairsApi)
  const cash = useRangeQuery('entries', props.spec, getCashEntriesApi)
  const rows: MoneyRow[] = [
    ...(sales.data ?? []).map((row) => ({
      id: row.code,
      day: row.day,
      group: 'PRODUCTION',
      title: <ShipmentLink code={row.code} />,
      detail: [
        row.customerName,
        row.orderCodes.join(', '),
        `${fmt(row.qty)} sp`,
        row.pendingApproval ? 'chờ kế toán xác nhận' : null,
      ]
        .filter(Boolean)
        .join(' · '),
      amount: row.amount,
      search: [row.code],
    })),
    ...(repairs.data ?? []).map((row) => ({
      id: row.id,
      day: row.day,
      group: 'REPAIR',
      title: [row.productCode, row.productName].filter(Boolean).join(' · '),
      detail: [row.source, row.ticketCode ? `phiếu ${row.ticketCode}` : null, `${fmt(row.qty)} sp`, row.content]
        .filter(Boolean)
        .join(' · '),
      amount: row.amount,
      search: [row.productCode, row.productName],
    })),
    ...(cash.data ?? [])
      .filter((row) => isCountedIncome(row.category))
      .map((row) => ({
        id: row.id,
        day: row.entryDate,
        group: 'OTHER',
        title: row.description,
        detail: [cashLabel(row.category), row.partnerName].filter(Boolean).join(' · '),
        amount: row.amount,
        search: [row.description],
      })),
  ]
  const label: Record<IncomeSource, string> = { PRODUCTION: 'Sản xuất', REPAIR: 'Sửa chữa', OTHER: 'Khác' }
  return (
    <MoneyDrill
      {...props}
      {...joined(sales, repairs, cash)}
      rows={rows}
      options={(Object.keys(INCOME_SOURCE) as IncomeSource[]).map((value) => ({ value, label: label[value] }))}
      empty="Không có khoản thu nào."
      links={[
        { to: '/warehouses/thanh-pham/outbound', label: 'Mở phiếu xuất kho' },
        { to: '/warehouses/sua-chua', label: 'Mở Kho sửa chữa' },
        LEDGER_LINK,
      ]}
    />
  )
}

function ExpenseDrill(props: ViewProps) {
  const bought = useRangeQuery('purchases', props.spec, getAccountingPurchasesApi)
  const cash = useRangeQuery('entries', props.spec, getCashEntriesApi)
  const rows: MoneyRow[] = [
    ...(bought.data ?? []).map((row) => ({
      id: row.id,
      day: row.day,
      group: row.group,
      title: [row.sku, row.name].filter(Boolean).join(' · '),
      detail: [
        `${formatQty(String(row.qty))} ${row.unitName}`,
        row.warehouseName,
        row.supplierName ?? (row.noSupplier ? 'Chưa ghi nhà cung cấp' : null),
        row.note,
      ]
        .filter(Boolean)
        .join(' · '),
      amount: row.amount,
      search: [row.sku, row.name],
    })),
    ...(cash.data ?? [])
      .filter((row) => !isIncome(row.category))
      .map((row) => ({
        id: row.id,
        day: row.entryDate,
        group: row.category,
        title: row.description,
        detail: [cashLabel(row.category), row.partnerName].filter(Boolean).join(' · '),
        amount: row.amount,
        search: [row.description],
      })),
  ]
  // Chỉ đưa ra khoản có tiền trong kỳ (và khoản vừa bấm), không xếp hàng 9 nút.
  const groups = [...new Set([...rows.map((row) => row.group), ...(props.spec.show ? [props.spec.show] : [])])]
  const nameOf = (group: string) => {
    if (group in PURCHASE_LABEL) return PURCHASE_LABEL[group as keyof typeof PURCHASE_LABEL]
    const cashRow = (cash.data ?? []).find((row) => row.category === group && isExpenseCategory(row.category))
    return cashRow ? cashLabel(cashRow.category) : null
  }
  return (
    <MoneyDrill
      {...props}
      {...joined(bought, cash)}
      rows={rows}
      options={groups.flatMap((value) => {
        const label = nameOf(value)
        return label ? [{ value, label }] : []
      })}
      empty="Không có khoản chi nào."
      links={[{ to: '/warehouses/nvl-chinh/inbound', label: 'Mở phiếu nhập NVL' }, LEDGER_LINK]}
    />
  )
}

function SalesDrill({ spec, update }: ViewProps) {
  const { data = [], ...query } = useRangeQuery('shipments', spec, getAccountingShipmentsApi)
  const show = spec.show === 'pending' || spec.show === 'approved' ? spec.show : 'all'
  const rows = data.filter((row) => show === 'all' || row.pendingApproval === (show === 'pending'))
  return (
    <DrillView<AccountingShipment>
      {...query}
      filters={[
        {
          label: 'Trạng thái',
          value: show,
          options: [
            { value: 'all', label: 'Tất cả' },
            { value: 'approved', label: 'Đã xác nhận' },
            { value: 'pending', label: 'Chờ kế toán' },
          ],
          onChange: (value) => update({ show: value }),
        },
      ]}
      summary={[
        { label: 'Giá trị xuất', value: moneyShort(sum(rows, (row) => row.amount)) },
        { label: 'Phiếu xuất', value: fmt(rows.length) },
        { label: 'Sản phẩm', value: fmt(sum(rows, (row) => row.qty)) },
      ]}
      rows={rows}
      rowKey={(row) => row.code}
      columns={[
        {
          key: 'code',
          header: 'Phiếu',
          render: (row) => (
            <>
              <ShipmentLink code={row.code} />
              <Caption>{[row.customerName, row.orderCodes.join(', ')].filter(Boolean).join(' · ')}</Caption>
            </>
          ),
        },
        { key: 'qty', header: 'SL', num: true, render: (row) => fmt(row.qty) },
        {
          key: 'amount',
          header: 'Thành tiền',
          num: true,
          render: (row) => (
            <>
              {moneyFull(row.amount)}
              {row.unpriced ? <Caption>Chưa đủ giá</Caption> : null}
            </>
          ),
        },
        { key: 'day', header: 'Ngày xuất', num: true, wide: true, render: (row) => dateLabel(row.day) },
        {
          key: 'status',
          header: 'Trạng thái',
          render: (row) => (
            <Pill tone={row.pendingApproval ? 'warning' : 'success'}>
              {row.pendingApproval ? 'Chờ kế toán' : 'Đã xác nhận'}
            </Pill>
          ),
        },
      ]}
      searchText={(row) => [row.code, row.customerName, ...row.orderCodes]}
      empty="Không có phiếu xuất nào."
      links={[{ to: '/warehouses/thanh-pham/outbound', label: 'Mở phiếu xuất kho' }]}
    />
  )
}

/** Mã thuộc dòng vừa bấm: loại bạc, nhóm đá / vật tư, hoặc cả bảng. */
const inStockSpec = (row: AccountingStockRow | AccountingMovement, spec: DrillSpec) => {
  if (spec.type === 'VALUES') return row.group === 'STONE' || row.group === 'CONSUMABLE'
  return row.group === spec.type && (!spec.status || row.silverRow === spec.status)
}

function StockDrill({ spec }: ViewProps) {
  const { data = [], ...query } = useRangeQuery('stock', spec, getAccountingStockApi)
  const byGram = spec.type === 'SILVER'
  const flowOf = (row: AccountingStockRow) => (byGram ? row.gram : row.amount)
  const rows = data
    .filter((row) => {
      const flow = flowOf(row)
      return inStockSpec(row, spec) && (flow.opening || flow.in || flow.out || flow.closing)
    })
    .sort((a, b) => flowOf(b).closing - flowOf(a).closing)
  const total = byGram ? (value: number) => `${grams(value)} g` : moneyShort
  const cell = byGram ? grams : (value: number) => fmt(Math.round(value))
  const column = (key: 'opening' | 'in' | 'out' | 'closing', header: string, wide = false) => ({
    key,
    header,
    num: true,
    wide,
    render: (row: AccountingStockRow) => cell(flowOf(row)[key]),
  })
  return (
    <DrillView
      {...query}
      summary={[
        { label: 'Tồn đầu kỳ', value: total(sum(rows, (row) => flowOf(row).opening)) },
        { label: 'Nhập', value: total(sum(rows, (row) => flowOf(row).in)) },
        { label: 'Xuất', value: total(sum(rows, (row) => flowOf(row).out)) },
        { label: 'Tồn cuối kỳ', value: total(sum(rows, (row) => flowOf(row).closing)) },
      ]}
      note={byGram ? 'Đơn vị: gram.' : 'Đơn vị: đồng.'}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          key: 'name',
          header: 'Mã',
          render: (row) => (
            <>
              {row.name}
              <Caption>{row.sku}</Caption>
            </>
          ),
        },
        column('opening', 'Đầu kỳ', true),
        column('in', 'Nhập'),
        column('out', 'Xuất'),
        column('closing', 'Cuối kỳ'),
      ]}
      searchText={(row) => [row.name, row.sku]}
      empty="Không có mã nào có tồn hoặc phát sinh."
      links={[
        spec.type === 'CONSUMABLE'
          ? { to: '/warehouses/nvl-tieu-hao/stock', label: 'Mở kho vật tư tiêu hao' }
          : { to: '/warehouses/nvl-chinh/stock', label: 'Mở kho NVL chính' },
      ]}
    />
  )
}

function MovesDrill({ spec, update }: ViewProps) {
  const { data = [], ...query } = useRangeQuery('movements', spec, getAccountingMovementsApi)
  const byGram = spec.type === 'SILVER'
  const valueOf = (row: AccountingMovement) => (byGram ? row.gram : row.amount)
  const show = spec.show === 'IN' || spec.show === 'OUT' ? spec.show : 'all'
  const all = data.filter((row) => inStockSpec(row, spec))
  const rows = all.filter((row) => show === 'all' || row.direction === show)
  const totalOf = (direction: 'IN' | 'OUT') => {
    const value = sum(rows.filter((row) => row.direction === direction), valueOf)
    return byGram ? `${grams(value)} g` : moneyShort(value)
  }
  return (
    <DrillView
      {...query}
      filters={[
        {
          label: 'Chiều',
          value: show,
          options: [
            { value: 'all', label: 'Tất cả' },
            { value: 'IN', label: 'Nhập' },
            { value: 'OUT', label: 'Xuất' },
          ],
          onChange: (value) => update({ show: value }),
        },
      ]}
      summary={[
        ...(show === 'OUT' ? [] : [{ label: 'Nhập', value: totalOf('IN') }]),
        ...(show === 'IN' ? [] : [{ label: 'Xuất', value: totalOf('OUT') }]),
        { label: 'Số phiếu', value: fmt(rows.length) },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          key: 'name',
          header: 'Mã',
          render: (row) => (
            <>
              {row.name}
              <Caption>{[row.sku, row.note].filter(Boolean).join(' · ')}</Caption>
            </>
          ),
        },
        {
          key: 'direction',
          header: 'Chiều',
          render: (row) => (
            <Pill tone={row.direction === 'IN' ? 'success' : 'warning'}>{row.direction === 'IN' ? 'Nhập' : 'Xuất'}</Pill>
          ),
        },
        {
          key: 'value',
          header: byGram ? 'TL (g)' : 'Thành tiền',
          num: true,
          render: (row) => (
            <>
              {byGram ? grams(row.gram) : moneyFull(row.amount)}
              {byGram ? null : <Caption>{`${formatQty(String(row.qty))} ${row.unitName}`}</Caption>}
            </>
          ),
        },
        {
          key: 'day',
          header: 'Ngày',
          num: true,
          render: (row) => (
            <>
              {dateLabel(row.day)}
              <Caption>{row.person}</Caption>
            </>
          ),
        },
      ]}
      searchText={(row) => [row.name, row.sku, row.note, row.person]}
      empty="Không có phiếu nào."
    />
  )
}

function ScrapDrill({ spec }: ViewProps) {
  const { data: rows = [], ...query } = useRangeQuery('scraps', spec, getAccountingScrapsApi)
  return (
    <DrillView
      {...query}
      summary={[
        { label: 'Tổng mạt', value: `${grams(sum(rows, (row) => row.gram))} g` },
        { label: 'Số lần', value: fmt(rows.length) },
        { label: 'Số thợ', value: fmt(new Set(rows.map((row) => row.workerName)).size) },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          key: 'worker',
          header: 'Thợ',
          render: (row) => (
            <>
              {row.workerName}
              <Caption>{row.note}</Caption>
            </>
          ),
        },
        { key: 'gram', header: 'TL mạt (g)', num: true, render: (row) => grams(row.gram) },
        { key: 'week', header: 'Tính cho tuần từ', num: true, wide: true, render: (row) => dateLabel(row.weekStart) },
        {
          key: 'day',
          header: 'Ngày nhận',
          num: true,
          render: (row) => (
            <>
              {dateLabel(row.day)}
              <Caption>{row.receivedByName}</Caption>
            </>
          ),
        },
      ]}
      searchText={(row) => [row.workerName, row.note, row.receivedByName]}
      empty="Không có lần thu hồi nào."
      links={[{ to: '/loss-report', label: 'Mở báo cáo hao hụt theo tuần' }]}
    />
  )
}
