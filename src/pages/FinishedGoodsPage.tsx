import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Box, Button, Checkbox, Chip, Link, Paper, Stack, Typography } from '@mui/material'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  createFinishedGoodsReceiptApi,
  createShipmentApi,
  FG_FLOW_STATUS,
  fgFlowStatus,
  getFinishedGoodsLookupsApi,
  getFinishedGoodsStockApi,
  getShipmentApi,
  listAllShipmentsApi,
  listFinishedGoodsReceiptsApi,
  receiveFinishedGoodsReceiptApi,
  updateFinishedGoodsReceiptApi,
  updateShipmentApi,
  type FgFlowStatus,
  type FinishedGoodsReceiptRow,
  type FinishedGoodsStockRow,
  type ShipmentListRow,
  type ShipmentPayload,
  type UpsertReceiptPayload,
} from '../api/finishedGoods'
import {
  formatMoney,
  formatQty,
  formatStockedDate,
  stockStatusFromQty,
  type AvailabilityCode,
  type StockTotals,
} from '../api/inventory'
import {
  ColumnHeaderFilter,
  ColumnHeaderSearch,
  DataTable,
  PageHeader,
  RowActions,
  type Column,
  type ColumnGroup,
} from '../components/ui'
import { useAuth } from '../auth/AuthContext'
import { can, Permission } from '../auth/permissions'
import { useCrudDialog } from '../hooks/useCrudDialog'
import { paginate, sortRows, useTableParams } from '../hooks/useTableParams'
import { ShipmentFormDialog } from '../finishedGoods/ShipmentFormDialog'
import { ReceiveFormDialog } from '../finishedGoods/ReceiveFormDialog'
import { ReceiveStockDialog } from '../finishedGoods/ReceiveStockDialog'
import { FinishedGoodsStockDialog } from '../finishedGoods/StockFormDialog'
import { FgCostExportButton } from '../finishedGoods/CostExportDialog'
import { StockFigureGrid } from '../warehouses/StockFigureGrid'
import { ImageLightbox, ZoomThumb, type LightboxImage } from '../components/ImageLightbox'
import { THANH_PHAM_WAREHOUSE, stockProfile, warehouseByCode, type WarehouseSectionCode } from '../warehouses/catalog'
import { fgWeightNote, fgWeightOf } from '../finishedGoods/fgWeight'
import { headerTotal, uniqueFilterOptions } from '../warehouses/stockFilters'
import { inPeriod, useWarehousePeriod, vnDayOf } from '../warehouses/warehousePeriod'
import { fgReceiptInPeriod, fgStockInPeriod, fgStockPeriodKey, withFgPeriodFigures } from '../finishedGoods/fgPeriod'

type TabCode = 'stock' | 'inbound' | 'outbound'

type OutboundMoveRow = {
  id: string
  shipmentCode: string
  shippedAt: string
  sku: string
  /** Mã đơn hàng DH… hiển thị; sku (mã SX) dùng làm đường dẫn. */
  intakeCode: string | null
  name: string
  qty: string
  unitPrice: string
  amount: string
  note: string | null
  issuedBy: string
  receivedBy: string
  autoIssued: boolean
  /** Phiếu chờ kế toán xác nhận; đã xác nhận thì không sửa được. */
  pendingApproval: boolean
  approved: boolean
}

const numCell = { fontVariantNumeric: 'tabular-nums' as const, whiteSpace: 'nowrap' as const }
const split = { borderLeft: '2px solid #6b4513' }
const groupHead = {
  open: { ...split, bgcolor: '#f3eee6', fontWeight: 700 },
  in: { ...split, bgcolor: '#e4f0e8', fontWeight: 700 },
  out: { ...split, bgcolor: '#f3ebe7', fontWeight: 700 },
  stock: { ...split, bgcolor: '#e8d8bd', fontWeight: 700, color: 'primary.main' },
}
const STOCK_GROUPS = {
  open: { key: 'open', label: 'Tồn đầu kỳ', headSx: groupHead.open },
  in: { key: 'in', label: 'Nhập', headSx: groupHead.in },
  out: { key: 'out', label: 'Xuất', headSx: groupHead.out },
  stock: { key: 'stock', label: 'Tồn', headSx: groupHead.stock },
} satisfies Record<string, ColumnGroup>
const groupBody = {
  open: { ...split, ...numCell, bgcolor: '#fbf8f3' },
  in: { ...split, ...numCell, bgcolor: '#f2f8f4' },
  out: { ...split, ...numCell, bgcolor: '#faf6f4' },
  stock: { ...split, ...numCell, bgcolor: '#f1e6d5', fontWeight: 700 },
}

const STATUS_FILTERS: { value: 'ALL' | AvailabilityCode; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'IN_STOCK', label: 'Còn' },
  { value: 'LOW', label: 'Sắp hết hàng' },
  { value: 'OUT_OF_STOCK', label: 'Hết hàng' },
]

const FLOW_STATUS_FILTERS: { value: 'ALL' | FgFlowStatus; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'WAITING_IN', label: FG_FLOW_STATUS.WAITING_IN.label },
  { value: 'RECEIVED', label: FG_FLOW_STATUS.RECEIVED.label },
  { value: 'WAITING_OUT', label: FG_FLOW_STATUS.WAITING_OUT.label },
  { value: 'SHIPPED', label: FG_FLOW_STATUS.SHIPPED.label },
]

export function FinishedGoodsPage({
  section,
  hideHeader = false,
}: {
  section?: WarehouseSectionCode
  hideHeader?: boolean
} = {}) {
  // Kho thành phẩm chỉ có Tồn / Nhập / Xuất (Xuất nháp, Theo thợ… là của kho khác).
  const tab: TabCode = section === 'inbound' || section === 'outbound' ? section : 'stock'
  const warehouse = warehouseByCode(THANH_PHAM_WAREHOUSE)

  return (
    <Stack
      spacing={1.25}
      sx={{ flex: { md: 1 }, minHeight: { md: 0 }, height: { md: '100%' }, overflow: { xs: 'visible', md: 'hidden' } }}
    >
      {hideHeader ? null : (
        <PageHeader title={warehouse?.name ?? 'Kho thành phẩm'} subtitle={warehouse?.description} compactSubtitle />
      )}
      {tab === 'stock' ? (
        <FinishedGoodsStockTable />
      ) : tab === 'inbound' ? (
        <FinishedGoodsInboundTable />
      ) : (
        <FinishedGoodsOutboundTable />
      )}
    </Stack>
  )
}

/** Đơn còn hàng để xuất (tick chọn ở tab Tồn rồi lập một phiếu xuất nhiều dòng). */
const canShipRow = (row: FinishedGoodsStockRow) => row.remainingQty > 0

function FinishedGoodsStockTable() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  const dialog = useCrudDialog<FinishedGoodsStockRow>()
  const { openEdit: openEditRow, openView: openViewRow } = dialog
  /** Ảnh thành phẩm đang xem lớn (bấm ô Ảnh trên bảng Tồn). */
  const [viewingImages, setViewingImages] = useState<{ images: LightboxImage[]; index: number } | null>(null)
  const openImages = (row: FinishedGoodsStockRow) => {
    const urls = row.images?.length ? row.images.map((image) => image.url) : row.imageUrl ? [row.imageUrl] : []
    if (!urls.length) return
    setViewingImages({
      images: urls.map((url, index) => ({ id: `${row.id}-${index}`, url, caption: row.description })),
      index: 0,
    })
  }
  const table = useTableParams({ pageSize: 8, filters: { status: 'ALL', flowStatus: 'ALL', intakeCode: '' } })
  const { params } = table
  // Thêm / sửa thành phẩm là việc của thủ kho — khớp quyền phía BE.
  const { user } = useAuth()
  const canEdit = can(user, Permission.WAREHOUSE_KEEPER)

  // Tồn xem theo kỳ chọn trên đầu trang kho — kỳ dùng chung với các kho NVL / BTP / tiêu hao.
  const period = useWarehousePeriod()
  const stock = useQuery({
    queryKey: fgStockPeriodKey(period),
    queryFn: () => getFinishedGoodsStockApi('', period),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })

  // Dòng gốc giữ số tích luỹ cho hộp thoại xem / sửa; bảng hiện số theo kỳ và bỏ đơn không phát sinh
  // trong kỳ. Trạng thái kho / thành phẩm và SL còn để xuất vẫn là số hiện tại.
  const rawItems = useMemo(() => stock.data?.items ?? [], [stock.data?.items])
  const rawById = useMemo(() => new Map(rawItems.map((row) => [row.id, row])), [rawItems])
  const items = useMemo(
    () => rawItems.filter((row) => fgStockInPeriod(row, period)).map(withFgPeriodFigures),
    [rawItems, period],
  )
  const openView = useCallback(
    (row: FinishedGoodsStockRow) => openViewRow(rawById.get(row.id) ?? row),
    [openViewRow, rawById],
  )
  const openEdit = useCallback(
    (row: FinishedGoodsStockRow) => openEditRow(rawById.get(row.id) ?? row),
    [openEditRow, rawById],
  )
  const statusCounts = useMemo(() => {
    const counts = { IN_STOCK: 0, LOW: 0, OUT_OF_STOCK: 0 }
    for (const row of items) counts[row.availability] += 1
    return counts
  }, [items])
  const flowCounts = useMemo(() => {
    const counts: Record<FgFlowStatus, number> = {
      WAITING_IN: 0,
      RECEIVED: 0,
      WAITING_OUT: 0,
      SHIPPED: 0,
    }
    for (const row of items) counts[fgFlowStatus(row)] += 1
    return counts
  }, [items])
  const statusFilterOptions = useMemo(
    () =>
      STATUS_FILTERS.filter(
        (option): option is { value: AvailabilityCode; label: string } => option.value !== 'ALL',
      ).map((option) => ({
        id: option.value,
        name: `${option.label} (${statusCounts[option.value]})`,
      })),
    [statusCounts],
  )
  const flowFilterOptions = useMemo(
    () =>
      FLOW_STATUS_FILTERS.filter(
        (option): option is { value: FgFlowStatus; label: string } => option.value !== 'ALL',
      ).map((option) => ({
        id: option.value,
        name: `${option.label} (${flowCounts[option.value]})`,
      })),
    [flowCounts],
  )

  const intakeCodeOptions = useMemo(() => uniqueFilterOptions(items.map((row) => row.intakeCode)), [items])

  const visible = useMemo(() => {
    const nameQuery = params.search.trim().toLocaleLowerCase('vi')
    return items.filter((row) => {
      if (params.intakeCode && row.intakeCode !== params.intakeCode) return false
      if (
        nameQuery &&
        !row.description.toLocaleLowerCase('vi').includes(nameQuery) &&
        !row.orderCode.toLocaleLowerCase('vi').includes(nameQuery) &&
        !(row.model3dCode ?? '').toLocaleLowerCase('vi').includes(nameQuery) &&
        !(row.sxCode ?? '').toLocaleLowerCase('vi').includes(nameQuery) &&
        !(row.intakeCode ?? '').toLocaleLowerCase('vi').includes(nameQuery)
      ) {
        return false
      }
      if (params.status !== 'ALL' && row.availability !== params.status) return false
      if (params.flowStatus !== 'ALL' && fgFlowStatus(row) !== params.flowStatus) return false
      return true
    })
  }, [items, params.flowStatus, params.intakeCode, params.search, params.status])

  const filtered = Boolean(
    params.search.trim() || params.status !== 'ALL' || params.flowStatus !== 'ALL' || params.intakeCode,
  )
  // BE trả tổng tích luỹ mọi thời gian — xem theo kỳ thì cộng lại từ các dòng đang hiện.
  const totals = sumStockTotals(visible)
  const pageCount = Math.max(1, Math.ceil(visible.length / params.pageSize))
  const page = Math.min(params.page, pageCount)
  const indexOffset = (page - 1) * params.pageSize
  const pageRows = useMemo(() => paginate(visible, page, params.pageSize), [visible, page, params.pageSize])

  // Tick nhiều đơn còn hàng → lập một phiếu xuất nhiều dòng (in một hoá đơn). Giữ theo mã lệnh,
  // đổi trang / lọc vẫn giữ; đơn hết hàng (vd vừa xuất) tự rơi khỏi danh sách chọn.
  const [selected, setSelected] = useState<string[]>([])
  const shippable = useMemo(
    () => new Set(items.filter(canShipRow).map((row) => row.orderCode)),
    [items],
  )
  const picked = useMemo(() => selected.filter((code) => shippable.has(code)), [selected, shippable])
  const toggle = (code: string) =>
    setSelected((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]))
  const pageShippable = pageRows.filter(canShipRow).map((row) => row.orderCode)
  const pageAllPicked = pageShippable.length > 0 && pageShippable.every((code) => picked.includes(code))
  const pageSomePicked = pageShippable.some((code) => picked.includes(code))
  const togglePage = () =>
    setSelected((prev) =>
      pageAllPicked
        ? prev.filter((code) => !pageShippable.includes(code))
        : [...prev, ...pageShippable.filter((code) => !prev.includes(code))],
    )
  const shipPicked = () =>
    navigate(`/warehouses/thanh-pham/outbound?create=${encodeURIComponent(picked.join(','))}`)

  const selectColumn: Column<FinishedGoodsStockRow> = {
    key: 'select',
    width: 44,
    align: 'center',
    header: (
      <Checkbox
        size="small"
        checked={pageAllPicked}
        indeterminate={!pageAllPicked && pageSomePicked}
        disabled={!pageShippable.length}
        onChange={togglePage}
        slotProps={{ input: { 'aria-label': 'Chọn mọi đơn còn hàng trên trang' } }}
      />
    ),
    render: (row) => (
      <Checkbox
        size="small"
        checked={picked.includes(row.orderCode)}
        disabled={!canShipRow(row)}
        onChange={() => toggle(row.orderCode)}
        slotProps={{ input: { 'aria-label': `Chọn ${row.intakeCode ?? row.orderCode} để xuất` } }}
      />
    ),
  }

  const columns = useMemo(
    () =>
      stockColumns(
        totals,
        {
          name: <ColumnHeaderSearch value={params.search} onChange={table.setSearch} placeholder="Tìm tên…" />,
          intakeCode: {
            valueId: params.intakeCode,
            options: intakeCodeOptions,
            onChange: (id) => table.setFilter({ intakeCode: id }),
          },
          status: {
            valueId: params.status === 'ALL' ? '' : params.status,
            options: statusFilterOptions,
            onChange: (id) => table.setFilter({ status: id || 'ALL' }),
          },
          flowStatus: {
            valueId: params.flowStatus === 'ALL' ? '' : params.flowStatus,
            options: flowFilterOptions,
            onChange: (id) => table.setFilter({ flowStatus: id || 'ALL' }),
          },
        },
        {
          onView: openView,
          onEdit: canEdit ? openEdit : undefined,
          onViewImages: openImages,
        },
      ),
    // openImages chỉ gọi setState — không cần đưa vào deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit, openEdit, openView, flowFilterOptions, intakeCodeOptions, params.flowStatus, params.intakeCode, params.search, params.status, statusFilterOptions, table, totals],
  )

  const save = useMutation({
    mutationFn: (input: { id?: string; payload: UpsertReceiptPayload }) =>
      input.id
        ? updateFinishedGoodsReceiptApi(input.id, input.payload)
        : createFinishedGoodsReceiptApi(input.payload),
    onMutate: (input) => {
      if (isManualNewEntry(input)) return { previous: undefined }
      dialog.close()
      toast.success(input.id ? 'Đã cập nhật thành phẩm' : 'Đã nhập thành phẩm vào kho')
      if (!input.id) table.setPage(1)
      const previous = patchFinishedGoodsCaches(queryClient, input)
      return { previous }
    },
    onSuccess: (_data, input) => {
      if (isManualNewEntry(input)) {
        dialog.close()
        toast.success('Đã nhập thành phẩm vào kho')
        table.setPage(1)
      }
      refreshFinishedGoodsQueries(queryClient, { refetch: !input.id })
    },
    onError: (error: Error, _input, ctx) => {
      ctx?.previous?.rollback()
      toast.error(error.message)
    },
  })

  return (
    <Stack spacing={1.25} sx={{ flex: { md: 1 }, minHeight: { md: 0 }, overflow: { xs: 'visible', md: 'hidden' } }}>
      <DataTable
        columns={canEdit ? [selectColumn, ...columns] : columns}
        rows={pageRows}
        rowKey={(row) => row.orderCode}
        isRowSelected={(row) => picked.includes(row.orderCode)}
        loading={stock.isLoading}
        errorText={stock.error instanceof Error ? stock.error.message : undefined}
        emptyText={
          filtered
            ? profile.emptyFiltered
            : rawItems.length
              ? 'Không có thành phẩm phát sinh hoặc còn tồn trong kỳ này — đổi kỳ ở góc trên trang.'
              : profile.emptyText
        }
        variant="grid"
        minWidth={2700}
        cardBreakpoint="md"
        showIndex
        indexOffset={indexOffset}
        rowsLabel={profile.noun}
        page={page}
        pageSize={params.pageSize}
        total={visible.length}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        sx={{ flex: { md: 1 } }}
        renderCard={(row, index) => (
          <StockCard
            row={row}
            index={indexOffset + index + 1}
            onView={() => openView(row)}
            onEdit={canEdit ? () => openEdit(row) : undefined}
            picked={canEdit && canShipRow(row) ? picked.includes(row.orderCode) : undefined}
            onTogglePick={() => toggle(row.orderCode)}
          />
        )}
        toolbar={
          <>
            {filtered ? (
              <Button size="small" onClick={table.reset}>
                Xóa lọc
              </Button>
            ) : null}
            <Box sx={{ flex: 1, minWidth: 8 }} />
            <FgCostExportButton rows={visible} period={period} />
            {canEdit && picked.length ? (
              <>
                <Button size="small" onClick={() => setSelected([])}>
                  Bỏ chọn
                </Button>
                <Button variant="contained" onClick={shipPicked}>
                  Xuất {picked.length} đơn đã chọn
                </Button>
              </>
            ) : null}
            {canEdit ? (
              <Button variant={picked.length ? 'outlined' : 'contained'} onClick={dialog.openCreate}>
                {profile.createLabel}
              </Button>
            ) : null}
          </>
        }
      />
      <FinishedGoodsStockDialog
        open={dialog.open}
        kind={dialog.kind}
        row={dialog.row}
        nameSuggestions={items.map((item) => item.description).filter(Boolean)}
        saving={save.isPending}
        onClose={dialog.close}
        onSaved={(payload) => save.mutate({ id: dialog.row?.id, payload })}
      />
      <ImageLightbox
        images={viewingImages?.images ?? []}
        index={viewingImages?.index ?? null}
        title="Ảnh thành phẩm"
        onIndexChange={(index) => setViewingImages((current) => (current ? { ...current, index } : current))}
        onClose={() => setViewingImages(null)}
      />
    </Stack>
  )
}

function FinishedGoodsInboundTable() {
  const queryClient = useQueryClient()
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  const dialog = useCrudDialog<FinishedGoodsReceiptRow>()
  const table = useTableParams({ pageSize: 8, filters: { enteredBy: '' } })
  const { params } = table

  const receipts = useQuery({
    queryKey: ['finished-goods-receipts'],
    queryFn: () => listFinishedGoodsReceiptsApi(),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })

  const items = useMemo(() => receipts.data?.items ?? [], [receipts.data?.items])
  // Dòng nhập theo kỳ chọn trên đầu trang kho; dòng còn chờ nhập hiện tới khi thủ kho nhận.
  const period = useWarehousePeriod()
  const enteredByOptions = useMemo(
    () => uniqueFilterOptions(items.map((row) => row.receivedByName)),
    [items],
  )

  const rows = useMemo(() => {
    const nameQuery = params.search.trim().toLocaleLowerCase('vi')
    return items.filter((row) => {
      if (!fgReceiptInPeriod(row, period)) return false
      if (
        nameQuery &&
        !row.description.toLocaleLowerCase('vi').includes(nameQuery) &&
        !row.orderCode.toLocaleLowerCase('vi').includes(nameQuery)
      ) {
        return false
      }
      if (params.enteredBy && row.receivedByName !== params.enteredBy) return false
      return true
    })
  }, [items, params.enteredBy, params.search, period])

  const filtering = Boolean(params.search.trim() || params.enteredBy)
  const totals = sumMoveTotals(rows)
  const pageCount = Math.max(1, Math.ceil(rows.length / params.pageSize))
  const page = Math.min(params.page, pageCount)
  const indexOffset = (page - 1) * params.pageSize

  // Kho đếm hàng rồi mới nhập, nên nút mở hộp thoại nhập số lượng thay vì nhận thẳng.
  const [receiving, setReceiving] = useState<FinishedGoodsReceiptRow | null>(null)
  // Chỉ thủ kho (và admin) xác nhận nhập kho thành phẩm — khớp quyền phía BE.
  const { user } = useAuth()
  const canReceive = can(user, Permission.WAREHOUSE_KEEPER)
  const receive = useMutation({
    mutationFn: ({ row, qty }: { row: FinishedGoodsReceiptRow; qty: number }) =>
      receiveFinishedGoodsReceiptApi(row.id, qty),
    onSuccess: async (_result, { row, qty }) => {
      setReceiving(null)
      toast.success(`Đã nhập ${formatQty(String(qty))} ${row.qtyUnit ?? 'sản phẩm'} vào tồn`)
      await Promise.all(
        [
          ['finished-goods-stock'],
          ['finished-goods-receipts'],
          ['finished-goods-order-options'],
          ['finished-product-options'],
          ['production-orders'],
          ['production-order', row.orderCode],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      )
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const columns = useMemo(
    () => inboundColumns(totals, {
      search: params.search,
      onSearch: table.setSearch,
      enteredBy: params.enteredBy,
      enteredByOptions,
      onEnteredBy: (id) => table.setFilter({ enteredBy: id }),
      onView: dialog.openView,
      onEdit: canReceive ? dialog.openEdit : undefined,
      canReceive,
      onReceive: (row) => setReceiving(row),
      receivingId: receive.isPending ? (receive.variables?.row.id ?? null) : null,
    }),
    [canReceive, dialog.openEdit, dialog.openView, enteredByOptions, params.enteredBy, params.search, receive.isPending, receive.variables, table, totals],
  )

  const save = useMutation({
    mutationFn: (input: { id?: string; payload: UpsertReceiptPayload }) =>
      input.id
        ? updateFinishedGoodsReceiptApi(input.id, input.payload)
        : createFinishedGoodsReceiptApi(input.payload),
    onMutate: (input) => {
      if (isManualNewEntry(input)) return { previous: undefined }
      dialog.close()
      toast.success(input.id ? 'Đã cập nhật phiếu nhập' : 'Đã nhập thành phẩm vào kho')
      const previous = patchFinishedGoodsCaches(queryClient, input)
      return { previous }
    },
    onSuccess: (_data, input) => {
      if (isManualNewEntry(input)) {
        dialog.close()
        toast.success('Đã nhập thành phẩm vào kho')
      }
      refreshFinishedGoodsQueries(queryClient, { refetch: !input.id })
    },
    onError: (error: Error, _input, ctx) => {
      ctx?.previous?.rollback()
      toast.error(error.message)
    },
  })

  return (
    <Stack spacing={1.25} sx={{ flex: { md: 1 }, minHeight: { md: 0 }, overflow: { xs: 'visible', md: 'hidden' } }}>
      <DataTable
        columns={columns}
        rows={paginate(sortRows(rows, params.sort, params.dir), page, params.pageSize)}
        rowKey={(row) => row.id}
        loading={receipts.isLoading}
        errorText={receipts.error instanceof Error ? receipts.error.message : undefined}
        emptyText={
          filtering
            ? 'Không có dòng nhập khớp bộ lọc.'
            : items.length
              ? 'Không có dòng nhập trong kỳ này — đổi kỳ ở góc trên trang.'
              : 'Chưa có dòng nhập kho.'
        }
        variant="grid"
        minWidth={1580}
        showIndex
        indexOffset={indexOffset}
        sort={table.sortState}
        onSortChange={table.toggleSort}
        page={page}
        pageSize={params.pageSize}
        total={rows.length}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        sx={{ flex: { md: 1 } }}
        toolbar={
          <>
            {filtering ? (
              <Button size="small" onClick={table.reset}>
                Xóa lọc
              </Button>
            ) : null}
            <Box sx={{ flex: 1, minWidth: 8 }} />
            {canReceive ? (
              <Button variant="contained" onClick={dialog.openCreate}>
                {profile.inboundLabel}
              </Button>
            ) : null}
          </>
        }
      />
      <ReceiveFormDialog
        open={dialog.open}
        kind={dialog.kind}
        row={dialog.row}
        saving={save.isPending}
        onClose={dialog.close}
        onSaved={(payload) => save.mutate({ id: dialog.row?.id, payload })}
      />
      <ReceiveStockDialog
        row={receiving}
        saving={receive.isPending}
        onClose={() => setReceiving(null)}
        onConfirm={(qty) => receiving && receive.mutate({ row: receiving, qty })}
      />
    </Stack>
  )
}

function FinishedGoodsOutboundTable() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  const table = useTableParams({ pageSize: 8, filters: { issuedBy: '', receivedBy: '', intakeCode: '' } })
  const { params } = table
  const dialog = useCrudDialog<OutboundMoveRow>()
  const [creating, setCreating] = useState<{ orderCodes: string[] } | null>(null)
  // Lập / sửa phiếu xuất là việc của thủ kho; kế toán chỉ xem và xác nhận ở trang chi tiết.
  const { user } = useAuth()
  const canEdit = can(user, Permission.WAREHOUSE_KEEPER)

  const stock = useQuery({
    queryKey: ['finished-goods-stock'],
    queryFn: () => getFinishedGoodsStockApi(),
    staleTime: 60_000,
    enabled: Boolean(creating || dialog.open),
  })
  const shipments = useQuery({
    queryKey: ['finished-goods-shipments', ''],
    queryFn: () => listAllShipmentsApi(),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
  const lookups = useQuery({
    queryKey: ['finished-goods-lookups'],
    queryFn: getFinishedGoodsLookupsApi,
    staleTime: 5 * 60_000,
  })
  const editing = useQuery({
    queryKey: ['finished-goods-shipment', dialog.row?.shipmentCode],
    queryFn: () => getShipmentApi(dialog.row!.shipmentCode),
    enabled: Boolean(dialog.open && dialog.row && dialog.kind !== 'create'),
  })

  const createParam = searchParams.get('create')
  useEffect(() => {
    if (!createParam) return
    // ?create=A1,A2 — nhiều đơn tick ở tab Tồn, mỗi đơn một dòng trên phiếu.
    setCreating({ orderCodes: createParam.split(',').map((code) => code.trim()).filter(Boolean) })
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('create')
        return next
      },
      { replace: true },
    )
  }, [createParam, setSearchParams])

  const moves = useMemo(
    () => flattenShipments(shipments.data?.items ?? []),
    [shipments.data?.items],
  )
  const issuerOptions = useMemo(() => uniqueFilterOptions(moves.map((row) => row.issuedBy)), [moves])
  const receiverOptions = useMemo(
    () => uniqueFilterOptions(moves.map((row) => row.receivedBy)),
    [moves],
  )
  const intakeCodeOptions = useMemo(() => uniqueFilterOptions(moves.map((row) => row.intakeCode)), [moves])
  // Dòng xuất theo ngày trên phiếu xuất, trong kỳ chọn trên đầu trang kho.
  const period = useWarehousePeriod()

  const rows = useMemo(() => {
    const nameQuery = params.search.trim().toLocaleLowerCase('vi')
    return moves.filter((row) => {
      if (!inPeriod(vnDayOf(row.shippedAt), period)) return false
      if (
        nameQuery &&
        ![row.name, row.sku, row.intakeCode ?? '', row.shipmentCode, row.receivedBy].some((field) =>
          field.toLocaleLowerCase('vi').includes(nameQuery),
        )
      ) {
        return false
      }
      if (params.issuedBy && row.issuedBy !== params.issuedBy) return false
      if (params.receivedBy && row.receivedBy !== params.receivedBy) return false
      if (params.intakeCode && row.intakeCode !== params.intakeCode) return false
      return true
    })
  }, [moves, params.intakeCode, params.issuedBy, params.receivedBy, params.search, period])

  const filtering = Boolean(params.search.trim() || params.issuedBy || params.receivedBy || params.intakeCode)
  const totals = sumMoveTotals(rows)
  const pageCount = Math.max(1, Math.ceil(rows.length / params.pageSize))
  const page = Math.min(params.page, pageCount)
  const indexOffset = (page - 1) * params.pageSize

  const invalidate = () =>
    Promise.all(
      [
        ['finished-goods-stock'],
        ['finished-goods-receipts'],
        ['finished-goods-shipments'],
        ['finished-goods-lookups'],
        ['production-orders'],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    )

  const save = useMutation({
    mutationFn: (input: { code?: string; payload: ShipmentPayload }) =>
      input.code ? updateShipmentApi(input.code, input.payload) : createShipmentApi(input.payload),
    onSuccess: async (shipment) => {
      toast.success(dialog.kind === 'edit' ? `Đã cập nhật phiếu xuất ${shipment.code}` : `Đã lập phiếu xuất ${shipment.code}`)
      setCreating(null)
      dialog.close()
      await invalidate()
      navigate(`/finished-goods/shipments/${shipment.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const columns = useMemo(
    () =>
      outboundColumns(totals, {
        search: params.search,
        onSearch: table.setSearch,
        issuedBy: params.issuedBy,
        issuedByOptions: issuerOptions,
        onIssuedBy: (id) => table.setFilter({ issuedBy: id }),
        receivedBy: params.receivedBy,
        receivedByOptions: receiverOptions,
        onReceivedBy: (id) => table.setFilter({ receivedBy: id }),
        intakeCode: params.intakeCode,
        intakeCodeOptions,
        onIntakeCode: (id) => table.setFilter({ intakeCode: id }),
        onView: (row) => navigate(`/finished-goods/shipments/${row.shipmentCode}`),
        onEdit: canEdit ? dialog.openEdit : undefined,
      }),
    [
      canEdit,
      dialog.openEdit,
      intakeCodeOptions,
      issuerOptions,
      navigate,
      params.intakeCode,
      params.issuedBy,
      params.receivedBy,
      params.search,
      receiverOptions,
      table,
      totals,
    ],
  )

  const formOpen = Boolean(creating) || (dialog.open && dialog.kind === 'edit' && Boolean(editing.data))
  const formShipment = creating ? null : (editing.data ?? null)
  const stockItems = useMemo(() => stock.data?.items ?? [], [stock.data?.items])

  return (
    <Stack spacing={1.25} sx={{ flex: { md: 1 }, minHeight: { md: 0 }, overflow: { xs: 'visible', md: 'hidden' } }}>
        <DataTable
        columns={columns}
        rows={paginate(sortRows(rows, params.sort, params.dir), page, params.pageSize)}
        rowKey={(row) => row.id}
        loading={shipments.isLoading}
        errorText={shipments.error instanceof Error ? shipments.error.message : undefined}
        emptyText={
          filtering
            ? 'Không có dòng xuất khớp bộ lọc.'
            : moves.length
              ? 'Không có dòng xuất trong kỳ này — đổi kỳ ở góc trên trang.'
              : 'Chưa có dòng xuất kho.'
        }
          variant="grid"
        minWidth={1480}
          showIndex
        indexOffset={indexOffset}
          sort={table.sortState}
          onSortChange={table.toggleSort}
        page={page}
          pageSize={params.pageSize}
        total={rows.length}
          onPageChange={table.setPage}
          onPageSizeChange={table.setPageSize}
          sx={{ flex: { md: 1 } }}
        toolbar={
          <>
            {filtering ? (
              <Button size="small" onClick={table.reset}>
                Xóa lọc
              </Button>
            ) : null}
            <Box sx={{ flex: 1, minWidth: 8 }} />
            {canEdit ? (
              <Button variant="contained" onClick={() => setCreating({ orderCodes: [] })}>
                {profile.outboundLabel}
              </Button>
            ) : null}
          </>
        }
      />

      <ShipmentFormDialog
        open={formOpen}
        shipment={formShipment}
        stock={stockItems}
        paymentMethods={lookups.data?.paymentMethods ?? []}
        initialOrderCodes={creating?.orderCodes}
        saving={save.isPending || (dialog.open && dialog.kind !== 'create' && editing.isFetching)}
        onClose={() => {
          setCreating(null)
          dialog.close()
        }}
        onSave={(payload) =>
          save.mutate({
            code: formShipment?.code,
            payload,
          })
        }
      />
    </Stack>
  )
}

function flattenShipments(items: ShipmentListRow[]): OutboundMoveRow[] {
  return items.flatMap((shipment) =>
    (shipment.lines?.length ? shipment.lines : []).map((line) => ({
      id: line.id,
      shipmentCode: shipment.code,
      shippedAt: shipment.shippedAt,
      sku: line.orderCode,
      intakeCode: line.intakeCode,
      name: line.description,
      qty: line.qty,
      unitPrice: line.unitPrice,
      amount: line.amount,
      note: line.note ?? shipment.note,
      issuedBy: shipment.createdByName,
      receivedBy: shipment.receiverName || shipment.customerName,
      autoIssued: Boolean(shipment.autoIssued),
      pendingApproval: shipment.pendingApproval,
      approved: shipment.approvedAt != null,
    })),
  )
}

function availabilityColor(code: AvailabilityCode) {
  if (code === 'IN_STOCK') return 'success' as const
  if (code === 'LOW') return 'warning' as const
  return 'error' as const
}

function qtyLabel(value?: string) {
  return value == null ? 'SL' : `SL (${formatQty(value)})`
}

function ttLabel(value?: string) {
  return value == null ? 'TT' : `TT (${formatMoney(value)})`
}

function sumStockTotals(rows: FinishedGoodsStockRow[]): StockTotals {
  const sum = (pick: (row: FinishedGoodsStockRow) => string) =>
    String(rows.reduce((acc, row) => acc + (Number(pick(row)) || 0), 0))
  return {
    openingQty: sum((row) => row.openingQty),
    openingAmount: sum((row) => row.openingAmount),
    inQty: sum((row) => row.inQty),
    inAmount: sum((row) => row.inAmount),
    outQty: sum((row) => row.outQty),
    outAmount: sum((row) => row.outAmount),
    qty: sum((row) => row.qty),
    amount: sum((row) => row.amount),
  }
}

function sumMoveTotals(rows: Array<{ qty: string; amount: string }>) {
  return {
    qty: String(rows.reduce((acc, row) => acc + (Number(row.qty) || 0), 0)),
    amount: String(rows.reduce((acc, row) => acc + (Number(row.amount) || 0), 0)),
  }
}

function refreshFinishedGoodsQueries(queryClient: QueryClient, { refetch }: { refetch: boolean }) {
  const refetchType = refetch ? 'active' : 'none'
  void Promise.all([
    ...[
      ['finished-goods-stock'],
      ['finished-goods-receipts'],
      ['finished-goods-order-options'],
      ['finished-product-options'],
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey, refetchType })),
    // Số theo kỳ trên Tồn không vá tay được (SL / đơn giá sửa làm đổi đầu kỳ, nhập, cuối kỳ) — luôn tải
    // lại bảng Tồn đang mở; dữ liệu cũ vẫn hiện trong lúc chờ.
    queryClient.invalidateQueries({ queryKey: ['finished-goods-stock', 'period'], refetchType: 'active' }),
  ])
}

/**
 * Nhập mới tay trên Tồn (không chọn thành phẩm có sẵn): chờ server rồi mới đóng hộp thoại. Server
 * có thể chặn — vd mã trùng đơn hàng đang có — khi đó form và ảnh đã chụp vẫn còn để sửa.
 */
function isManualNewEntry(input: { id?: string; payload: UpsertReceiptPayload }) {
  return !input.id && !input.payload.orderCode?.trim()
}

type FinishedGoodsStockData = { totals: StockTotals; items: FinishedGoodsStockRow[] }

function patchFinishedGoodsCaches(
  queryClient: QueryClient,
  input: { id?: string; payload: UpsertReceiptPayload },
) {
  // Tồn có nhiều bản cache: không kỳ (hộp thoại lập phiếu xuất) và theo từng kỳ (bảng Tồn) — vá cả.
  const stockKey = ['finished-goods-stock']
  const receiptKey = ['finished-goods-receipts']
  void queryClient.cancelQueries({ queryKey: stockKey })
  void queryClient.cancelQueries({ queryKey: receiptKey })
  const prevStock = queryClient.getQueriesData<FinishedGoodsStockData>({ queryKey: stockKey })
  const prevReceipts = queryClient.getQueryData<{ items: FinishedGoodsReceiptRow[] }>(receiptKey)
  const patchStock = (patch: (items: FinishedGoodsStockRow[]) => FinishedGoodsStockRow[]) =>
    queryClient.setQueriesData<FinishedGoodsStockData>({ queryKey: stockKey }, (current) => {
      if (!current) return current
      const items = patch(current.items)
      return { ...current, items, totals: sumStockTotals(items) }
    })

  if (input.id) {
    patchStock((items) =>
      items.map((item) => (item.id === input.id ? patchFinishedGoodsStockRow(item, input.payload) : item)),
    )
    queryClient.setQueryData(receiptKey, (current: typeof prevReceipts) => {
      if (!current) return current
      return {
        ...current,
        items: current.items.map((item) =>
          item.id === input.id ? patchFinishedGoodsReceiptRow(item, input.payload) : item,
        ),
      }
    })
  } else if (input.payload.orderCode) {
    patchStock((items) =>
      items.map((item) =>
        item.orderCode === input.payload.orderCode ? addFinishedGoodsInboundQty(item, input.payload) : item,
      ),
    )
  } else {
    const created = createdFinishedGoodsStockRow(input.payload)
    patchStock((items) => [created, ...items])
  }

  return {
    rollback: () => {
      for (const [queryKey, data] of prevStock) {
        if (data) queryClient.setQueryData(queryKey, data)
        else queryClient.removeQueries({ queryKey, exact: true })
      }
      if (prevReceipts) queryClient.setQueryData(receiptKey, prevReceipts)
    },
  }
}

function createdFinishedGoodsStockRow(payload: UpsertReceiptPayload): FinishedGoodsStockRow {
  const receivedQty = payload.qty
  const unitCost = Number(payload.stockUnitPrice) || 0
  const amount = String(Math.round(receivedQty * unitCost))
  const av = stockStatusFromQty(String(receivedQty))
  return {
    id: `tmp-${Date.now()}`,
    orderCode: '…',
    model3dCode: payload.model3dCode?.trim() || null,
    intakeCode: null,
    sxCode: null,
    customerCode: null,
    description: payload.description ?? '',
    requestType: 'RETAIL',
    qtyUnit: payload.qtyUnit ?? null,
    sizeLabel: payload.sizeLabel ?? null,
    mainMaterial: payload.mainMaterial ?? null,
    platingColor: payload.platingColor || null,
    ...payloadMedia(payload),
    bomLines: [],
    isOpening: true,
    openingQty: String(receivedQty),
    openingAmount: amount,
    inQty: '0',
    inAmount: '0',
    outQty: '0',
    outAmount: '0',
    qty: String(receivedQty),
    amount,
    receivedQty,
    shippedQty: 0,
    remainingQty: receivedQty,
    receivedAt: payload.receivedAt,
    receivedByName: '',
    unitCost: String(unitCost),
    stockValue: amount,
    costWarnings: 0,
    availability: av.code,
    availabilityLabel: av.label,
  }
}

function addFinishedGoodsInboundQty(
  row: FinishedGoodsStockRow,
  payload: UpsertReceiptPayload,
): FinishedGoodsStockRow {
  const receivedQty = row.receivedQty + payload.qty
  const remainingQty = receivedQty - row.shippedQty
  const unitCost = Number(row.unitCost) || 0
  const av = stockStatusFromQty(String(remainingQty))
  const inQty = row.isOpening ? row.inQty : String(receivedQty)
  return {
    ...row,
    receivedAt: payload.receivedAt,
    receivedQty,
    remainingQty,
    inQty,
    inAmount: row.isOpening ? row.inAmount : String(Math.round(receivedQty * unitCost)),
    qty: String(remainingQty),
    amount: String(Math.round(remainingQty * unitCost)),
    stockValue: String(Math.round(remainingQty * unitCost)),
    availability: av.code,
    availabilityLabel: av.label,
  }
}

/** Ảnh + trọng lượng thành phẩm nhập tay lấy từ form — để bảng Tồn hiện ngay, không chờ tải lại. */
function payloadMedia(
  payload: UpsertReceiptPayload,
  row?: FinishedGoodsStockRow,
): Pick<FinishedGoodsStockRow, 'weight' | 'images' | 'imageUrl'> {
  const images = payload.images
    ? payload.images.map((image) => ({
        url: image.url,
        publicId: image.publicId,
        width: image.width ?? null,
        height: image.height ?? null,
      }))
    : (row?.images ?? [])
  return {
    // Gửi 0 = bỏ TL tay (hàng sản xuất quay về TL QC cân).
    weight:
      payload.weightGram !== undefined
        ? Number(payload.weightGram) > 0
          ? payload.weightGram
          : null
        : (row?.weight ?? null),
    images,
    imageUrl: payload.images ? (images[0]?.url ?? null) : (row?.imageUrl ?? null),
  }
}

function patchFinishedGoodsStockRow(row: FinishedGoodsStockRow, payload: UpsertReceiptPayload): FinishedGoodsStockRow {
  const receivedQty = payload.qty
  const remainingQty = receivedQty - row.shippedQty
  const av = stockStatusFromQty(String(remainingQty))
  const unitCost = Number(payload.stockUnitPrice ?? row.unitCost) || 0
  return {
    ...row,
    description: payload.description ?? row.description,
    mainMaterial: payload.mainMaterial ?? row.mainMaterial,
    platingColor: payload.platingColor !== undefined ? payload.platingColor || null : row.platingColor,
    sizeLabel: payload.sizeLabel ?? row.sizeLabel,
    model3dCode:
      payload.model3dCode !== undefined ? payload.model3dCode.trim() || null : row.model3dCode,
    qtyUnit: payload.qtyUnit ?? row.qtyUnit,
    ...payloadMedia(payload, row),
    receivedAt: payload.receivedAt,
    receivedQty,
    remainingQty,
    openingQty: row.isOpening ? String(receivedQty) : row.openingQty,
    openingAmount: row.isOpening
      ? String(Math.round(receivedQty * unitCost))
      : row.openingAmount,
    inQty: row.isOpening ? '0' : String(receivedQty),
    inAmount: row.isOpening ? '0' : String(Math.round(receivedQty * unitCost)),
    qty: String(remainingQty),
    amount: String(Math.round(remainingQty * unitCost)),
    stockValue: String(Math.round(remainingQty * unitCost)),
    availability: av.code,
    availabilityLabel: av.label,
  }
}

function patchFinishedGoodsReceiptRow(row: FinishedGoodsReceiptRow, payload: UpsertReceiptPayload): FinishedGoodsReceiptRow {
  const qty = String(payload.qty)
  const unitPrice = Number(row.unitPrice) || 0
  // Khớp đúng luật ở BE: phiếu đã vào tồn đủ thì tồn đi theo số mới, phiếu còn dở chỉ bị
  // cắt khi số mới thấp hơn phần đã nhận.
  const stockedQty =
    row.stockedQty === Number(row.qty)
      ? payload.qty
      : Math.min(row.stockedQty, payload.qty)
  const pendingQty = Math.max(0, payload.qty - stockedQty)
  return {
    ...row,
    sizeLabel: payload.sizeLabel ?? row.sizeLabel,
    qtyUnit: payload.qtyUnit ?? row.qtyUnit,
    receivedAt: payload.receivedAt,
    qty,
    stockedQty,
    pendingQty,
    status: pendingQty > 0 ? 'PENDING' : 'RECEIVED',
    remainingQty: stockedQty - row.shippedQty,
    amount: String(Math.round(payload.qty * unitPrice)),
  }
}

type HeaderFilter = {
  valueId: string
  options: Array<{ id: string; name: string }>
  onChange: (id: string) => void
}

function stockColumns(
  totals: StockTotals | undefined,
  filters: { name: ReactNode; intakeCode: HeaderFilter; status: HeaderFilter; flowStatus: HeaderFilter },
  actions: {
    onView: (row: FinishedGoodsStockRow) => void
    onEdit?: (row: FinishedGoodsStockRow) => void
    onViewImages: (row: FinishedGoodsStockRow) => void
  },
): Column<FinishedGoodsStockRow>[] {
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  return [
    {
      key: 'sku',
      card: 'meta',
      header: profile.skuLabel,
      cellSx: { fontWeight: 700, whiteSpace: 'nowrap' },
      // Mã SX như cột Mã SX bên Lệnh sản xuất; đơn tạo tay / tồn đầu kỳ dùng mã sản xuất nhập tay.
      render: (row) => {
        const code = row.sxCode ?? row.model3dCode?.trim()
        if (!code) return '—'
        if (row.isOpening) return code
        return (
          <Link component={RouterLink} to={`/orders/${row.orderCode}`} sx={{ fontWeight: 700 }}>
            {code}
          </Link>
        )
      },
    },
    {
      key: 'intakeCode',
      header: 'Mã đơn hàng',
      cellSx: { whiteSpace: 'nowrap' },
      filter: <ColumnHeaderFilter {...filters.intakeCode} />,
      render: (row) => row.intakeCode ?? '—',
    },
    {
      key: 'name',
      card: 'title',
      header: profile.nameLabel,
      cellSx: { minWidth: 220 },
      filter: filters.name,
      render: (row) => row.description,
    },
    {
      key: 'image',
      header: 'Ảnh',
      width: 72,
      render: (row) => {
        const url = row.images?.[0]?.url ?? row.imageUrl
        if (!url) return '—'
        return (
          <ZoomThumb
            url={url}
            size={44}
            label={`Xem ảnh ${row.description}`}
            more={Math.max((row.images?.length ?? 1) - 1, 0)}
            onClick={() => actions.onViewImages(row)}
            sx={{ borderRadius: 0.5 }}
          />
        )
      },
    },
    {
      key: 'weight',
      header: 'Trọng lượng',
      cellSx: { whiteSpace: 'nowrap', textAlign: 'right' },
      // TL tay (thủ kho cân) nếu có, không thì TL QC cân gần nhất; bỏ qua Xi thì ghi khâu đã cân.
      render: (row) => {
        const weight = fgWeightOf(row)
        if (!weight) return '—'
        const note = fgWeightNote(row)
        return note ? (
          <Box component="span" title={`${weight.source} — đơn không qua Xi`}>
            {weight.text}
            <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {note}
            </Typography>
          </Box>
        ) : (
          weight.text
        )
      },
    },
    {
      key: 'openingQty',
      header: qtyLabel(totals?.openingQty),
      group: STOCK_GROUPS.open,
      headSx: groupHead.open,
      align: 'right',
      cellSx: groupBody.open,
      render: (row) => formatQty(row.openingQty),
    },
    {
      key: 'openingAmount',
      header: ttLabel(totals?.openingAmount),
      group: STOCK_GROUPS.open,
      headSx: { bgcolor: groupHead.open.bgcolor },
      align: 'right',
      cellSx: { ...numCell, bgcolor: groupBody.open.bgcolor },
      render: (row) => formatMoney(row.openingAmount),
    },
    {
      key: 'inQty',
      header: qtyLabel(totals?.inQty),
      group: STOCK_GROUPS.in,
      headSx: groupHead.in,
      align: 'right',
      cellSx: groupBody.in,
      render: (row) => formatQty(row.inQty),
    },
    {
      key: 'inAmount',
      header: ttLabel(totals?.inAmount),
      group: STOCK_GROUPS.in,
      headSx: { bgcolor: groupHead.in.bgcolor },
      align: 'right',
      cellSx: { ...numCell, bgcolor: groupBody.in.bgcolor },
      render: (row) => formatMoney(row.inAmount),
    },
    {
      key: 'outQty',
      header: qtyLabel(totals?.outQty),
      group: STOCK_GROUPS.out,
      headSx: groupHead.out,
      align: 'right',
      cellSx: groupBody.out,
      render: (row) => formatQty(row.outQty),
    },
    {
      key: 'outAmount',
      header: ttLabel(totals?.outAmount),
      group: STOCK_GROUPS.out,
      headSx: { bgcolor: groupHead.out.bgcolor },
      align: 'right',
      cellSx: { ...numCell, bgcolor: groupBody.out.bgcolor },
      render: (row) => formatMoney(row.outAmount),
    },
    {
      key: 'qty',
      header: qtyLabel(totals?.qty),
      group: STOCK_GROUPS.stock,
      headSx: groupHead.stock,
      align: 'right',
      cellSx: groupBody.stock,
      render: (row) => formatQty(row.qty),
    },
    {
      key: 'amount',
      header: ttLabel(totals?.amount),
      group: STOCK_GROUPS.stock,
      headSx: { bgcolor: groupHead.stock.bgcolor, color: 'primary.main' },
      align: 'right',
      cellSx: { ...groupBody.stock, borderLeft: '1px solid #cbbda9' },
      render: (row) => formatMoney(row.amount),
    },
    { key: 'mainMaterial', header: 'Chất liệu', render: (row) => row.mainMaterial ?? '—' },
    {
      key: 'flowStatus',
      header: 'Trạng thái kho',
      filter: <ColumnHeaderFilter {...filters.flowStatus} />,
      align: 'center',
      render: (row) => {
        const flow = FG_FLOW_STATUS[fgFlowStatus(row)]
        return (
          <Chip size="small" variant="outlined" color={flow.color} label={flow.label} />
        )
      },
    },
    {
      key: 'availability',
      card: 'meta',
      header: 'Trạng thái thành phẩm',
      filter: <ColumnHeaderFilter {...filters.status} />,
      align: 'center',
      render: (row) => (
        <Chip
          size="small"
          variant="outlined"
          color={availabilityColor(row.availability)}
          label={row.costWarnings > 0 ? `${row.availabilityLabel} ⚠` : row.availabilityLabel}
        />
      ),
    },
    {
      key: 'actions',
      card: 'actions',
      header: 'Hành động',
      align: 'center',
      render: (row) => {
        const onEdit = actions.onEdit
        return <RowActions onView={() => actions.onView(row)} onEdit={onEdit ? () => onEdit(row) : undefined} />
      },
    },
  ]
}

function StockCard({
  row,
  index,
  onView,
  onEdit,
  picked,
  onTogglePick,
}: {
  row: FinishedGoodsStockRow
  index: number
  onView: () => void
  onEdit?: () => void
  /** undefined = không chọn được (không có quyền / hết hàng). */
  picked?: boolean
  onTogglePick?: () => void
}) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5, minWidth: 0, ...(picked ? { borderColor: 'primary.main' } : null) }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
        {picked !== undefined ? (
          <Checkbox
            size="small"
            checked={picked}
            onChange={onTogglePick}
            sx={{ p: 0.25, mt: -0.25 }}
            slotProps={{ input: { 'aria-label': 'Chọn đơn này để xuất' } }}
          />
        ) : null}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="caption" color="text.secondary">
            #{index}
          </Typography>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
            {row.description}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.25, alignItems: 'center' }}>
            {row.model3dCode ? (
              <Typography variant="caption" color="text.secondary">
                {row.model3dCode}
              </Typography>
            ) : null}
            {row.sizeLabel ? (
              <Typography variant="caption" color="text.secondary">
                Size {row.sizeLabel}
              </Typography>
            ) : null}
            <Chip
              size="small"
              variant="outlined"
              color={FG_FLOW_STATUS[fgFlowStatus(row)].color}
              label={FG_FLOW_STATUS[fgFlowStatus(row)].label}
            />
            <Chip
              size="small"
              variant="outlined"
              color={availabilityColor(row.availability)}
              label={row.availabilityLabel}
            />
          </Stack>
        </Box>
        <Box sx={{ flexShrink: 0 }}>
          <RowActions onView={onView} onEdit={onEdit} />
        </Box>
      </Stack>
      <Box sx={{ mt: 1.25 }}>
        <StockFigureGrid
          values={{
            openingQty: row.openingQty,
            openingAmount: row.openingAmount,
            inQty: row.inQty,
            inAmount: row.inAmount,
            outQty: row.outQty,
            outAmount: row.outAmount,
            qty: row.qty,
            amount: row.amount,
          }}
          orientation="rows"
        />
      </Box>
    </Paper>
  )
}

function inboundColumns(
  totals: { qty: string; amount: string },
  opts: {
    search: string
    onSearch: (value: string) => void
    enteredBy: string
    enteredByOptions: Array<{ id: string; name: string }>
    onEnteredBy: (id: string) => void
    onView: (row: FinishedGoodsReceiptRow) => void
    onEdit?: (row: FinishedGoodsReceiptRow) => void
    canReceive: boolean
    onReceive: (row: FinishedGoodsReceiptRow) => void
    receivingId: string | null
  },
): Column<FinishedGoodsReceiptRow>[] {
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  return [
    {
      key: 'status',
      header: 'Trạng thái',
      width: 112,
      align: 'center',
      render: (row) => (
        <Chip
          size="small"
          variant="outlined"
          color={row.status === 'PENDING' ? 'warning' : 'success'}
          label={row.status === 'PENDING' ? 'Chờ vào tồn' : 'Đã vào tồn'}
        />
      ),
    },
    {
      key: 'receivedAt',
      card: 'meta',
      header: 'Ngày tạo / nhập',
      width: 108,
      sortable: true,
      render: (row) => formatStockedDate(row.receivedAt),
    },
    {
      key: 'sku',
      header: profile.skuLabel,
      width: 110,
      cellSx: { fontWeight: 700, whiteSpace: 'nowrap' },
      render: (row) => (
        <Link component={RouterLink} to={`/orders/${row.orderCode}`} sx={{ fontWeight: 700 }}>
          {row.orderCode}
        </Link>
      ),
    },
    {
      key: 'name',
      card: 'title',
      header: profile.nameLabel,
      ellipsis: true,
      sortable: true,
      filter: <ColumnHeaderSearch value={opts.search} onChange={opts.onSearch} />,
      render: (row) => row.description,
    },
    {
      key: 'qty',
      header: headerTotal('SL hoàn thiện', totals.qty, formatQty),
      width: 120,
      numeric: true,
      sortable: true,
      render: (row) => formatQty(row.qty),
    },
    {
      key: 'pendingQty',
      header: 'Chờ nhập',
      width: 92,
      numeric: true,
      render: (row) => formatQty(String(row.pendingQty)),
    },
    {
      key: 'stockedQty',
      header: 'Đã vào tồn',
      width: 96,
      numeric: true,
      render: (row) => formatQty(String(row.stockedQty)),
    },
    {
      key: 'unitPrice',
      header: 'Đơn giá',
      width: 108,
      numeric: true,
      render: (row) => formatMoney(row.unitPrice),
    },
    {
      key: 'amount',
      header: headerTotal('Thành tiền', totals.amount, formatMoney),
      width: 130,
      numeric: true,
      sortable: true,
      cellSx: { fontWeight: 700 },
      render: (row) => formatMoney(row.amount),
    },
    { key: 'note', header: 'Ghi chú', width: 120, ellipsis: true, render: (row) => row.note ?? '—' },
    {
      key: 'enteredBy',
      header: 'Người tạo / nhập',
      width: 110,
      ellipsis: true,
      sortable: true,
      filter: (
        <ColumnHeaderFilter
          valueId={opts.enteredBy}
          options={opts.enteredByOptions}
          onChange={opts.onEnteredBy}
        />
      ),
      render: (row) => row.receivedByName ?? '—',
    },
    {
      key: 'actions',
      card: 'actions',
      header: 'Hành động',
      width: 210,
      align: 'center',
      render: (row) => (
        <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'center', alignItems: 'center' }}>
          {row.status === 'PENDING' && opts.canReceive ? (
            <Button
              size="small"
              variant="contained"
              color="success"
              loading={opts.receivingId === row.id}
              onClick={() => opts.onReceive(row)}
            >
              Nhập kho
            </Button>
          ) : null}
          <RowActions
            onView={() => opts.onView(row)}
            onEdit={opts.onEdit ? () => opts.onEdit?.(row) : undefined}
            editDisabled={row.status === 'PENDING'}
            titles={{
              edit: row.status === 'PENDING' ? 'Nhập kho trước khi chỉnh sửa' : 'Chỉnh sửa',
            }}
          />
        </Stack>
      ),
    },
  ]
}

function outboundColumns(
  totals: { qty: string; amount: string },
  opts: {
    search: string
    onSearch: (value: string) => void
    issuedBy: string
    issuedByOptions: Array<{ id: string; name: string }>
    onIssuedBy: (id: string) => void
    receivedBy: string
    receivedByOptions: Array<{ id: string; name: string }>
    onReceivedBy: (id: string) => void
    intakeCode: string
    intakeCodeOptions: Array<{ id: string; name: string }>
    onIntakeCode: (id: string) => void
    onView: (row: OutboundMoveRow) => void
    onEdit?: (row: OutboundMoveRow) => void
  },
): Column<OutboundMoveRow>[] {
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  return [
    {
      key: 'shippedAt',
      card: 'meta',
      header: 'Ngày xuất',
      width: 96,
      sortable: true,
      render: (row) => formatStockedDate(row.shippedAt),
    },
    {
      key: 'sku',
      header: 'Mã đơn hàng',
      width: 110,
      cellSx: { fontWeight: 700, whiteSpace: 'nowrap' },
      filter: (
        <ColumnHeaderFilter valueId={opts.intakeCode} options={opts.intakeCodeOptions} onChange={opts.onIntakeCode} />
      ),
      render: (row) =>
        row.intakeCode ? (
          <Link component={RouterLink} to={`/orders/${row.sku}`} sx={{ fontWeight: 700 }}>
            {row.intakeCode}
          </Link>
        ) : (
          '—'
        ),
    },
    {
      key: 'name',
      card: 'title',
      header: profile.nameLabel,
      width: 220,
      sortable: true,
      filter: <ColumnHeaderSearch value={opts.search} onChange={opts.onSearch} />,
      render: (row) => row.name,
    },
    {
      key: 'qty',
      header: headerTotal('Số lượng', totals.qty, formatQty),
      width: 120,
      numeric: true,
      sortable: true,
      render: (row) => formatQty(row.qty),
    },
    {
      key: 'unitPrice',
      header: 'Đơn giá xuất kho',
      width: 120,
      numeric: true,
      render: (row) => formatMoney(row.unitPrice),
    },
    {
      key: 'amount',
      header: headerTotal('Thành tiền', totals.amount, formatMoney),
      width: 130,
      numeric: true,
      sortable: true,
      cellSx: { fontWeight: 700 },
      render: (row) => formatMoney(row.amount),
    },
    {
      key: 'note',
      header: 'Ghi chú',
      width: 108,
      ellipsis: true,
      render: (row) => row.note ?? '—',
    },
    {
      key: 'issuedBy',
      card: 'meta',
      header: 'Người Xuất',
      width: 96,
      ellipsis: true,
      sortable: true,
      filter: (
        <ColumnHeaderFilter
          valueId={opts.issuedBy}
          options={opts.issuedByOptions}
          onChange={opts.onIssuedBy}
        />
      ),
    },
    {
      key: 'receivedBy',
      header: 'Người Nhận',
      width: 120,
      ellipsis: true,
      filter: (
        <ColumnHeaderFilter
          valueId={opts.receivedBy}
          options={opts.receivedByOptions}
          onChange={opts.onReceivedBy}
        />
      ),
    },
    {
      key: 'approval',
      header: 'Kế toán',
      width: 120,
      render: (row) =>
        row.pendingApproval ? (
          <Chip size="small" variant="outlined" color="warning" label="Chờ xác nhận" />
        ) : row.approved ? (
          <Chip size="small" variant="outlined" color="success" label="Đã xác nhận" />
        ) : (
          '—'
        ),
    },
    {
      key: 'actions',
      card: 'actions',
      header: 'Hành động',
      width: 120,
      align: 'center',
      render: (row) => {
        const onEdit = opts.onEdit
        return (
          <RowActions
            onView={() => opts.onView(row)}
            onEdit={row.autoIssued || row.approved || !onEdit ? undefined : () => onEdit(row)}
            titles={
              row.autoIssued
                ? { view: 'Xem', edit: 'Phiếu tự tạo từ đơn sản xuất — không sửa tay được' }
                : undefined
            }
          />
        )
      },
    },
  ]
}
