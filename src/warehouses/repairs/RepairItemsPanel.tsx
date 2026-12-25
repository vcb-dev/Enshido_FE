import { useCallback, useMemo, useState } from 'react'
import { Box, Button, Checkbox, Chip, Stack, Typography } from '@mui/material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  deleteRepairItemApi,
  getRepairItemsApi,
  REPAIR_SOURCE_OPTIONS,
  REPAIR_STAGE_LABEL,
  REPAIR_STAGE_OPTIONS,
  REPAIR_STATUS_OPTIONS,
  type RepairItem,
  type RepairSource,
  type RepairStage,
  type RepairStatus,
} from '../../api/repairs'
import { formatMoney, formatQty } from '../../api/inventory'
import { useAuth } from '../../auth/AuthContext'
import { can, isCustomerOnly, Permission } from '../../auth/permissions'
import {
  confirmDialog,
  DataTable,
  FILTER_FIELD_SX,
  PanelSummaryCard,
  RowActions,
  SearchInput,
  SelectInput,
  type Column,
} from '../../components/ui'
import { paginate, useTableParams } from '../../hooks/useTableParams'
import { useWarehousePeriod } from '../warehousePeriod'
import { RepairBulkReturnDialog } from './RepairBulkReturnDialog'
import { RepairConfirmDialog, type RepairConfirmMode } from './RepairConfirmDialog'
import { RepairItemDialog } from './RepairItemDialog'
import { repairInPeriod, repairReturnedInPeriod } from './repairPeriod'

const numCell = { fontVariantNumeric: 'tabular-nums' as const, whiteSpace: 'nowrap' as const }

const STATUS_LABEL = Object.fromEntries(REPAIR_STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<
  RepairStatus,
  string
>
const STATUS_COLOR: Record<RepairStatus, 'warning' | 'info' | 'success'> = {
  WAITING: 'warning',
  REPAIRING: 'info',
  RETURNED: 'success',
}

const moneyCell = (value: number | null | undefined) => (value == null ? '' : formatMoney(String(value)))

/** Ngày YYYY-MM-DD → dd/mm/yyyy. */
function fullDate(value: string | null) {
  if (!value) return ''
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/**
 * Kho sửa chữa: một bảng hàng gửi sửa. Khách VCB / VPC gửi hàng (ngày, mã / tên sản phẩm, số lượng,
 * chi tiết sửa, người gửi sửa) và chỉ thấy hàng của mình; thủ kho làm hai bước ở nút trên
 * dòng (RepairConfirmDialog, cả phiếu một lần): Nhận hàng lúc khách gửi, Trả hàng khi sửa xong. Lọc theo loại
 * hàng (trước khi nhập kho / trong kho), VPC / VCB và tình trạng. Không động tồn kho nào.
 * BE trả sẵn theo phiếu: phiếu mới lên đầu, các mã cùng phiếu đứng liền nhau theo thứ tự lúc nhập.
 * Chi phí sửa (loại đá, tiền đá, TL / tiền bạc, tiền công, thành tiền) chỉ thủ kho / kế toán thấy.
 */
export function RepairItemsPanel() {
  const { user } = useAuth()
  const customer = isCustomerOnly(user)
  // Thủ kho xem theo kỳ chọn trên đầu trang kho (hàng có mặt trong kho lúc nào đó trong kỳ, như file
  // Excel kiểm kê); khách không có thanh chọn kỳ nên luôn thấy hết hàng của mình.
  const period = useWarehousePeriod()
  const byPeriod = !customer
  const customerSource: RepairSource | null = customer
    ? can(user, Permission.CUSTOMER_VPC)
      ? 'VPC'
      : 'VCB'
    : null
  const queryClient = useQueryClient()
  const table = useTableParams({ pageSize: 25, filters: { stage: '', source: '', status: '' } })
  const { params } = table
  const [editing, setEditing] = useState<RepairItem | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  // Thủ kho xác nhận — tách khỏi hộp thoại khách gửi sửa.
  const [confirming, setConfirming] = useState<{ rows: RepairItem[]; mode: RepairConfirmMode } | null>(null)
  // Thủ kho tick các mã đã trả rồi bấm một lần.
  const [selected, setSelected] = useState<string[]>([])
  const [bulkReturn, setBulkReturn] = useState<RepairItem[] | null>(null)

  const items = useQuery({ queryKey: ['repairs'], queryFn: getRepairItemsApi })
  const remove = useMutation({
    mutationFn: (row: RepairItem) => deleteRepairItemApi(row.id),
    onSuccess: () => {
      toast.success('Đã xoá hàng sửa chữa')
      void queryClient.invalidateQueries({ queryKey: ['repairs'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const all = useMemo(() => items.data ?? [], [items.data])
  /**
   * Cả phiếu sửa chứa dòng này: cùng số phiếu + cùng hàng VPC / VCB. Không số phiếu thì chỉ dòng đó.
   * Giữ thứ tự BE trả (đúng thứ tự lúc nhập) — hộp thoại và bảng cùng một thứ tự.
   */
  const slipRowsOf = useCallback(
    (row: RepairItem) =>
      row.ticketCode
        ? all.filter((other) => other.ticketCode === row.ticketCode && other.source === row.source)
        : [row],
    [all],
  )
  const rows = useMemo(() => {
    const needle = params.search.trim().toLowerCase()
    return all.filter((row) => {
      if (byPeriod && !repairInPeriod(row, period)) return false
      if (params.stage && row.stage !== params.stage) return false
      if (params.source && row.source !== params.source) return false
      if (params.status && row.status !== params.status) return false
      if (!needle) return true
      return [
        row.ticketCode,
        row.productCode,
        row.productName,
        row.content,
        row.senderName,
        row.note,
        row.transferConfirmedBy,
        row.issuerName,
        row.repairedBy,
        row.returnedBy,
        row.receiverName,
      ]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(needle))
    })
  }, [all, byPeriod, params, period])
  const pageRows = paginate(rows, params.page, params.pageSize)
  // Chọn được: thủ kho, mã chưa trả đủ. Lọc lại theo dữ liệu mới — dòng vừa trả / bị xoá tự rơi ra.
  const canPick = (row: RepairItem) => !customer && row.status !== 'RETURNED'
  const pickedRows = useMemo(
    () => all.filter((row) => selected.includes(row.id) && row.status !== 'RETURNED'),
    [all, selected],
  )
  const picked = useMemo(() => pickedRows.map((row) => row.id), [pickedRows])
  const pagePickable = pageRows.filter(canPick).map((row) => row.id)
  const pageAllPicked = pagePickable.length > 0 && pagePickable.every((id) => picked.includes(id))
  const pageSomePicked = pagePickable.some((id) => picked.includes(id))
  const togglePage = () =>
    setSelected((current) =>
      pageAllPicked ? current.filter((id) => !pagePickable.includes(id)) : Array.from(new Set([...current, ...pagePickable])),
    )
  const toggleRow = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((key) => key !== id) : [...current, id]))

  const columns = useMemo<Column<RepairItem>[]>(() => {
    const askRemove = async (row: RepairItem) => {
      const ok = await confirmDialog({
        title: 'Xoá hàng sửa chữa?',
        message: `${row.productCode ?? row.productName ?? ''} — ${row.content}.`,
        confirmLabel: 'Xoá',
        cancelLabel: 'Giữ lại',
        tone: 'warning',
      })
      if (ok) remove.mutate(row)
    }
    const text = (key: keyof RepairItem, header: string, width: number): Column<RepairItem> => ({
      key,
      header,
      width,
      ellipsis: true,
      render: (row) => (row[key] as string | null) ?? '',
    })
    // Khách VCB / VPC: hết sửa / xoá khi thủ kho đã nhận hàng.
    const locked = (row: RepairItem) => customer && row.keeperTouched
    const select: Column<RepairItem>[] = customer
      ? []
      : [
          {
            key: 'select',
            width: 44,
            align: 'center',
            header: (
              <Checkbox
                size="small"
                checked={pageAllPicked}
                indeterminate={!pageAllPicked && pageSomePicked}
                disabled={!pagePickable.length}
                onChange={togglePage}
                slotProps={{ input: { 'aria-label': 'Chọn mọi mã chưa trả trên trang' } }}
              />
            ),
            render: (row) =>
              row.status === 'RETURNED' ? null : (
                <Checkbox
                  size="small"
                  checked={picked.includes(row.id)}
                  onChange={() => toggleRow(row.id)}
                  slotProps={{ input: { 'aria-label': `Chọn ${row.productCode ?? row.productName ?? ''}` } }}
                />
              ),
          },
        ]
    return [
      ...select,
      {
        key: 'receivedAt',
        header: 'Ngày',
        width: 100,
        cellSx: numCell,
        card: 'title',
        render: (row) => fullDate(row.receivedAt),
      },
      text('productCode', 'Mã sản phẩm', 150),
      text('ticketCode', 'Số phiếu sửa', 110),
      text('productName', 'Tên sản phẩm', 200),
      { key: 'qty', header: 'Số lượng', width: 80, numeric: true, cellSx: numCell, render: (row) => row.qty },
      text('content', 'Chi tiết sửa', 220),
      text('senderName', 'Người gửi sửa', 120),
      {
        key: 'status',
        header: 'Tình trạng',
        width: 140,
        render: (row) => (
          <Chip size="small" variant="outlined" color={STATUS_COLOR[row.status]} label={STATUS_LABEL[row.status]} />
        ),
      },
      {
        key: 'stage',
        header: 'Loại hàng',
        width: 150,
        render: (row) => REPAIR_STAGE_LABEL[row.stage],
      },
      ...(customer
        ? []
        : [{ key: 'source', header: 'Khách hàng', width: 100, render: (row: RepairItem) => row.source }]),
      {
        key: 'returnedQty',
        header: 'SL trả',
        width: 70,
        numeric: true,
        cellSx: numCell,
        render: (row) => row.returnedQty ?? '',
      },
      { key: 'returnedAt', header: 'Ngày trả', width: 100, cellSx: numCell, render: (row) => fullDate(row.returnedAt) },
      text('transferConfirmedBy', 'Người xác nhận chuyển hàng SC', 170),
      text('issuerName', 'Người lập phiếu', 130),
      text('repairedBy', 'Người sửa', 120),
      text('returnedBy', 'Người trả', 120),
      text('receiverName', 'Người nhận', 120),
      text('note', 'Note', 160),
      // Chi phí sửa tính cho 1 sp, thành tiền = tổng × SL trả — khách không thấy (BE cũng không gửi).
      ...(customer
        ? []
        : ([
            { key: 'stoneName', header: 'Loại đá', width: 180, ellipsis: true, render: (row) => row.stoneName ?? '' },
            {
              key: 'stoneAmount',
              header: 'Tiền đá',
              width: 110,
              numeric: true,
              cellSx: numCell,
              render: (row) => moneyCell(row.stoneAmount),
            },
            {
              key: 'silverWeight',
              header: 'TL bạc (g)',
              width: 90,
              numeric: true,
              cellSx: numCell,
              render: (row) => (row.silverWeight == null ? '' : formatQty(String(row.silverWeight))),
            },
            {
              key: 'silverAmount',
              header: 'Tiền bạc',
              width: 110,
              numeric: true,
              cellSx: numCell,
              render: (row) => moneyCell(row.silverAmount),
            },
            {
              key: 'laborAmount',
              header: 'Tiền công sửa chữa',
              width: 130,
              numeric: true,
              cellSx: numCell,
              render: (row) => moneyCell(row.laborAmount),
            },
            {
              key: 'totalAmount',
              header: 'Thành tiền',
              width: 120,
              numeric: true,
              cellSx: { ...numCell, fontWeight: 600 },
              render: (row) => moneyCell(row.totalAmount),
            },
          ] satisfies Column<RepairItem>[])),
      {
        key: 'actions',
        header: '',
        width: customer ? 90 : 250,
        card: 'actions',
        render: (row) => (
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
            {customer ? null : (
              <KeeperButtons row={row} onOpen={(mode) => setConfirming({ rows: slipRowsOf(row), mode })} />
            )}
            <RowActions
              onEdit={() => {
                setEditing(row)
                setDialogOpen(true)
              }}
              editDisabled={locked(row)}
              onDelete={() => void askRemove(row)}
              deleteDisabled={locked(row)}
              titles={
                locked(row)
                  ? { edit: 'Thủ kho đã nhận hàng — báo thủ kho nếu cần đổi', delete: 'Thủ kho đã nhận hàng' }
                  : undefined
              }
            />
          </Stack>
        ),
      },
    ]
  }, [customer, remove, slipRowsOf, picked, pageAllPicked, pageSomePicked, pagePickable.length, togglePage])

  const sum = (pick: (row: RepairItem) => number) => rows.reduce((total, row) => total + pick(row), 0)
  const filtering = Boolean(params.search || params.stage || params.source || params.status)

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, flex: { md: 1 }, minHeight: { md: 0 } }}>
      <PanelSummaryCard
        title={filtering ? 'Hàng sửa chữa (theo bộ lọc)' : byPeriod ? 'Hàng sửa chữa trong kỳ' : 'Hàng sửa chữa'}
        stats={[
          { label: 'Số dòng', value: String(rows.length), tone: 'neutral' },
          { label: 'Số lượng gửi', value: String(sum((row) => row.qty)), tone: 'in' },
          { label: 'SL đã trả', value: String(sum((row) => row.returnedQty ?? 0)), tone: 'out' },
          {
            label: 'Chờ thủ kho nhận',
            value: String(rows.filter((row) => row.status === 'WAITING').length),
            tone: 'stock',
          },
          ...(customer
            ? []
            : [
                {
                  // Bảng còn hiện hàng kỳ trước chưa trả hết, nên tiền phải tính theo ngày trả.
                  label: 'Thành tiền sửa (trả trong kỳ)',
                  value: `${formatMoney(
                    String(sum((row) => (repairReturnedInPeriod(row, period) ? (row.totalAmount ?? 0) : 0))),
                  )} đ`,
                  tone: 'neutral' as const,
                },
              ]),
        ]}
      />
      <DataTable
        columns={columns}
        rows={pageRows}
        rowKey={(row) => row.id}
        isRowSelected={(row) => picked.includes(row.id)}
        loading={items.isLoading}
        errorText={items.error instanceof Error ? items.error.message : undefined}
        emptyText={
          filtering
            ? 'Không có hàng sửa chữa khớp bộ lọc.'
            : byPeriod && all.length
              ? 'Không có hàng sửa chữa nào trong kỳ này — đổi kỳ ở góc trên trang.'
              : customer
                ? 'Chưa gửi hàng sửa chữa nào. Bấm Gửi hàng sửa chữa.'
                : 'Chưa có hàng sửa chữa — khách gửi lên, hoặc bấm Lên phiếu sửa để xưởng tự lập.'
        }
        variant="grid"
        minWidth={customer ? 2150 : 3020}
        page={params.page}
        pageSize={params.pageSize}
        total={rows.length}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        sx={{ flex: { md: 1 } }}
        toolbar={
          <>
            <SearchInput value={params.search} onChange={table.setSearch} placeholder="Tìm mã, tên, chi tiết sửa, người…" />
            <SelectInput
              size="small"
              label="Loại hàng"
              value={params.stage}
              onChange={(value) => table.setFilter({ stage: String(value) })}
              options={REPAIR_STAGE_OPTIONS}
              clearable
              sx={FILTER_FIELD_SX}
            />
            {customer ? null : (
              <SelectInput
                size="small"
                label="Khách hàng"
                value={params.source}
                onChange={(value) => table.setFilter({ source: String(value) })}
                options={REPAIR_SOURCE_OPTIONS}
                clearable
                sx={FILTER_FIELD_SX}
              />
            )}
            <SelectInput
              size="small"
              label="Tình trạng"
              value={params.status}
              onChange={(value) => table.setFilter({ status: String(value) })}
              options={REPAIR_STATUS_OPTIONS}
              clearable
              sx={FILTER_FIELD_SX}
            />
            {filtering ? (
              <Button size="small" onClick={table.reset}>
                Xóa lọc
              </Button>
            ) : null}
            <Box sx={{ flex: 1, minWidth: 8 }} />
            {customer ? (
              <Button
                variant="contained"
                onClick={() => {
                  setEditing(null)
                  setDialogOpen(true)
                }}
              >
                Gửi hàng sửa chữa
              </Button>
            ) : picked.length ? (
              <>
                <Button size="small" onClick={() => setSelected([])}>
                  Bỏ chọn
                </Button>
                <Button variant="contained" onClick={() => setBulkReturn(pickedRows)}>
                  Đã trả ({picked.length} mã)
                </Button>
              </>
            ) : (
              <>
                <Typography variant="caption" color="text.secondary">
                  Tick mã để trả hàng
                </Typography>
                {/* Đơn sửa gấp / đội sửa chữa nghỉ: xưởng tự lên phiếu, không chờ khách gửi (2026-12-25). */}
                <Button
                  variant="contained"
                  onClick={() => {
                    setEditing(null)
                    setDialogOpen(true)
                  }}
                >
                  Lên phiếu sửa
                </Button>
              </>
            )}
          </>
        }
      />
      <RepairItemDialog
        open={dialogOpen}
        item={editing}
        customerSource={customerSource}
        defaults={{ stage: params.stage as RepairStage | '', source: params.source as RepairSource | '' }}
        onClose={() => setDialogOpen(false)}
      />
      <RepairBulkReturnDialog rows={bulkReturn} onClose={() => setBulkReturn(null)} onDone={() => setSelected([])} />
      <RepairConfirmDialog
        rows={confirming?.rows ?? null}
        mode={confirming?.mode ?? 'receive'}
        onClose={() => setConfirming(null)}
      />
      {customer ? (
        <Typography variant="caption" color="text.secondary">
          Đang xem hàng {customerSource}. Thủ kho nhận hàng xong thì dòng bị khoá, không sửa / xoá được nữa.
        </Typography>
      ) : null}
    </Box>
  )
}

/**
 * Nút thủ kho theo tình trạng: chờ nhận → Nhận hàng; đang sửa → Trả hàng (sửa xong mới biết ngày
 * trả, người sửa, người lấy hàng); đã trả → sửa lại. Nhận hàng luôn sửa lại được.
 */
function KeeperButtons({ row, onOpen }: { row: RepairItem; onOpen: (mode: RepairConfirmMode) => void }) {
  const button = (mode: RepairConfirmMode, label: string, primary: boolean) => (
    <Button
      key={mode}
      size="small"
      variant={primary ? 'outlined' : 'text'}
      onClick={() => onOpen(mode)}
      sx={{ whiteSpace: 'nowrap', minWidth: 0, px: 1 }}
    >
      {label}
    </Button>
  )
  if (row.status === 'WAITING') return button('receive', 'Nhận hàng', true)
  return (
    <>
      {row.status === 'RETURNED' ? button('return', 'Sửa trả', false) : button('return', 'Trả hàng', true)}
      {button('receive', 'Sửa nhận', false)}
    </>
  )
}
