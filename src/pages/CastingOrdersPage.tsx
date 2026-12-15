import {
  canCutCastingSlip,
  canReportCastFail,
  cutProductionOrderCodes,
  productionBatchPrintUrl,
  slipJourneyStatuses,
  slipOrderStatus,
} from '../casting/castingCuts'
import PrintIcon from '@mui/icons-material/Print'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  canPrintCastingSlip,
  confirmCastingSlipApi,
  getCastingSlipApi,
  rejectCastingSlipApi,
  createCastingSlipApi,
  issueCastingSlipApi,
  getCastingSlipByCodeApi,
  listCastingSlipsApi,
  submitCastingSlipResultApi,
  updateCastingSlipApi,
  type UpdateCastingSlipPayload,
  type CastingSlip,
  type CastingSlipImage,
  type CreateCastingSlipPayload,
  type CastingSlipStatus,
  type CastingSlipResultPayload,
  type RejectCastingSlipPayload,
} from '../api/castingSlips'
import { useAuth } from '../auth/AuthContext'
import { can, Permission } from '../auth/permissions'
import { formatQty } from '../api/inventory'
import { invalidateBtpStock } from '../orders/btpStock'
import { invalidateNvlStock } from '../orders/nvlStock'
import {
  ColumnHeaderDate,
  ColumnHeaderFilter,
  ColumnHeaderSearch,
  DataTable,
  PageHeader,
  type Column,
} from '../components/ui'
import { useCrudDialog } from '../hooks/useCrudDialog'
import { useTableParams } from '../hooks/useTableParams'
import { formatDateTime } from '../orders/catalog'
import { CastingSlipCreateDialog } from '../intake/CastingSlipCreateDialog'
import { CastingSlipEditDialog, canEditCastingSlip } from '../intake/CastingSlipEditDialog'
import { SLIP_STATUS_META, SlipStatusChip } from '../intake/CastingSlipStatusChip'
import { CastingSlipConfirmDialog, serviceCastPriceLines } from '../intake/CastingSlipConfirmDialog'
import { formatCutRest } from '../intake/intakeDisplay'
import { CastingSlipIssueDialog } from '../intake/CastingSlipIssueDialog'
import { CastingSlipResultDialog } from '../intake/CastingSlipResultDialog'
import { CastingSlipRejectDialog } from '../intake/CastingSlipRejectDialog'
import { CastingSlipMetalTable } from '../intake/CastingSlipMetalTable'
import { IntakeImageThumbs } from '../intake/IntakeImageThumbs'
import { StatusChip } from '../orders/OrderChips'
import { canConfirmIntakeWarehouse } from '../intake/intakeWarehouseAccess'
import {
  applyCastingSlipCreated,
  applyCastFailResult,
  castFailToast,
  applyCastingSlipUpdate,
} from '../casting/castingSlipsCache'
import { scheduleMyTicketsRefresh } from '../orders/myTicketsRefresh'
const cellLeft = { textAlign: 'left', paddingLeft: '10px' } as const

const SLIP_STATUS_OPTIONS = (Object.keys(SLIP_STATUS_META) as CastingSlipStatus[]).map((id) => ({
  id,
  name: SLIP_STATUS_META[id].label,
}))

export { SlipStatusChip }

const SLIP_FILTERS = {
  status: '',
  slipDate: '',
  batchOrderCodes: '',
  waxWeight: '',
  issueTotal: '',
}


function formatGram(value: string | null) {
  if (value == null || value === '') return '—'
  return formatQty(value)
}

export function CastingOrdersPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const dialog = useCrudDialog<CastingSlip>()
  const navigate = useNavigate()
  const { code: scannedCode } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const [createOpen, setCreateOpen] = useState(false)
  const [issueTarget, setIssueTarget] = useState<CastingSlip | null>(null)
  /** Phiếu đang mở hộp xem lại số liệu thợ đúc vừa nhập. */
  const [confirmTarget, setConfirmTarget] = useState<CastingSlip | null>(null)
  const [resultTarget, setResultTarget] = useState<CastingSlip | null>(null)
  const [editTarget, setEditTarget] = useState<CastingSlip | null>(null)
  // `?new=<id>`: mở từ nút "Lên lệnh đúc" trên một dòng Lệnh sản xuất.
  const preselectId = searchParams.get('new')
  /** `?issue=<mã phiếu>`: từ Lệnh sản xuất — sang Lệnh đúc và mở form cấp vật tư. */
  const issueCodeParam = searchParams.get('issue')
  /** `?cut=<mã phiếu>`: từ Lệnh sản xuất — mở form cắt cây thông. */
  const cutCodeParam = searchParams.get('cut')

  useEffect(() => {
    if (preselectId) setCreateOpen(true)
  }, [preselectId])

  const issueFromOrders = useQuery({
    queryKey: ['casting-slip', 'issue-param', issueCodeParam],
    queryFn: () => getCastingSlipByCodeApi(issueCodeParam!),
    enabled: Boolean(issueCodeParam),
    staleTime: 0,
  })
  useEffect(() => {
    if (!issueCodeParam || !issueFromOrders.data) return
    setIssueTarget(issueFromOrders.data)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('issue')
        return next
      },
      { replace: true },
    )
  }, [issueCodeParam, issueFromOrders.data, setSearchParams])
  useEffect(() => {
    if (issueFromOrders.error instanceof Error) toast.error(issueFromOrders.error.message)
  }, [issueFromOrders.error])

  useEffect(() => {
    if (cutCodeParam) navigate('/casting-cuts', { replace: true })
  }, [cutCodeParam, navigate])

  // `/casting/:code`: thợ đúc quét QR trên phiếu giấy → mở ngay phiếu đó (bước 8).
  const scanned = useQuery({
    queryKey: ['casting-slip', scannedCode],
    queryFn: () => getCastingSlipByCodeApi(scannedCode!),
    enabled: Boolean(scannedCode),
    staleTime: 0,
  })
  useEffect(() => {
    if (!scanned.data) return
    if (scanned.data.status === 'PENDING_ISSUE' && canConfirmIntakeWarehouse(user)) {
      setIssueTarget(scanned.data)
      navigate('/casting', { replace: true })
      return
    }
    dialog.openView(scanned.data)
  }, [scanned.data, dialog.openView, navigate, user])
  useEffect(() => {
    if (scanned.error instanceof Error) toast.error(scanned.error.message)
  }, [scanned.error])
  const table = useTableParams({ pageSize: 25, filters: SLIP_FILTERS })
  const { params } = table

  const list = useQuery({
    queryKey: [
      'casting-slips',
      params.status,
      params.page,
      params.pageSize,
      params.slipDate,
      params.batchOrderCodes,
      params.waxWeight,
      params.issueTotal,
    ],
    queryFn: () =>
      listCastingSlipsApi({
        status: params.status as CastingSlipStatus | '',
        slipDate: params.slipDate,
        batchOrderCodes: params.batchOrderCodes,
        waxWeight: params.waxWeight,
        issueTotal: params.issueTotal,
        page: params.page,
        pageSize: params.pageSize,
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })

  // Đổi trạng thái phiếu kéo theo trạng thái đơn tạo (G, H) nên làm mới cả hai danh sách.
  function afterSlipUpdated(updated: CastingSlip, message: string) {
    toast.success(message)
    applyCastingSlipUpdate(queryClient, updated)
    scheduleMyTicketsRefresh(queryClient)
    if (dialog.open && dialog.kind === 'view' && dialog.row?.id === updated.id) {
      dialog.openView(updated)
    }
  }
  const create = useMutation({
    mutationFn: (payload: CreateCastingSlipPayload) => createCastingSlipApi(payload),
    onSuccess: (slip) => {
      toast.success(
        `Đã lên phiếu đúc ${slip.code} (${slip.orders.length} đơn) — cân vật tư, bấm Cấp vật tư nhập thực xuất rồi in phiếu`,
      )
      closeCreate()
      applyCastingSlipCreated(queryClient, slip)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  function closeCreate() {
    setCreateOpen(false)
    if (preselectId) {
      searchParams.delete('new')
      setSearchParams(searchParams, { replace: true })
    }
  }
  function closeView() {
    dialog.close()
    if (scannedCode) navigate('/casting', { replace: true })
  }

  const issue = useMutation({
    mutationFn: (vars: {
      slip: CastingSlip
      images: CastingSlipImage[]
      issueS999Gram?: number
      issueMasterAlloyGram?: number
      issueS925Gram?: number
      issueGoldGram?: number
      issueCopperGram?: number
      issueS999MaterialId?: string
      issueMasterAlloyMaterialId?: string
      issueS925MaterialId?: string
      issueGoldMaterialId?: string
      issueCopperMaterialId?: string
    }) => {
      const { slip, ...payload } = vars
      // Chuyển nguyên payload của dialog — liệt kê tay từng trường từng làm rơi mất mã NVL xuất
      return issueCastingSlipApi(slip.id, payload)
    },
    onSuccess: (updated) => {
      setIssueTarget(null)
      toast.success(
        updated.isServiceCast || updated.startedByName === 'Đúc dịch vụ'
          ? `Phiếu ${updated.code}: đã cấp vật tư — ${updated.orders.length} đơn Đang đúc (dịch vụ)`
          : `Phiếu ${updated.code}: đã cấp vật tư — ${updated.orders.length} đơn sang Chờ đúc`,
      )
      applyCastingSlipUpdate(queryClient, updated)
      // Đã nhập thực xuất trong hệ thống — giờ mới in phiếu đúc.
      window.open(`/casting/${updated.code}/print`, '_blank')
    },
    onError: (error: Error) => toast.error(error.message),
  })
  // Thủ kho xác nhận số liệu thợ vừa nhập → Đúc xong. Cắt cây thông là bước sau.
  const confirm = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: { plasterMaterialId?: string } }) =>
      confirmCastingSlipApi(slip.id, payload),
    onMutate: ({ slip }) => {
      setConfirmTarget(null)
      applyCastingSlipUpdate(queryClient, {
        ...slip,
        status: 'DONE',
        confirmedAt: new Date().toISOString(),
      })
    },
    onSuccess: (updated) => {
      afterSlipUpdated(updated, `Phiếu ${updated.code}: đã xác nhận — Đúc xong`)
      // Thạch cao vừa xuất khỏi kho NVL tiêu hao.
      void queryClient.invalidateQueries({ queryKey: ['warehouse-stock', 'nvl-tieu-hao'] })
      void queryClient.invalidateQueries({ queryKey: ['casting-plaster-material-options'] })
    },
    onError: (error: Error, { slip }) => {
      applyCastingSlipUpdate(queryClient, slip)
      toast.error(error.message)
    },
  })
  const [rejectTarget, setRejectTarget] = useState<CastingSlip | null>(null)
  const rejectCast = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: RejectCastingSlipPayload }) =>
      rejectCastingSlipApi(slip.id, payload),
    onSuccess: (result, { slip: failedSlip }) => {
      toast.success(castFailToast(result.backToWax, result.partial))
      applyCastFailResult(queryClient, failedSlip, result)
      invalidateBtpStock(queryClient)
      invalidateNvlStock(queryClient)
      scheduleMyTicketsRefresh(queryClient)
      setRejectTarget(null)
      closeView()
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const submitResult = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: CastingSlipResultPayload }) =>
      submitCastingSlipResultApi(slip.id, payload),
    onSuccess: (updated) => {
      setResultTarget(null)
      invalidateBtpStock(queryClient)
      afterSlipUpdated(updated, `Phiếu ${updated.code}: đã nhập kết quả — chờ thủ kho kiểm tra`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const editSlip = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: UpdateCastingSlipPayload }) =>
      updateCastingSlipApi(slip.id, payload),
    onSuccess: (updated) => {
      setEditTarget(null)
      invalidateBtpStock(queryClient)
      invalidateNvlStock(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['casting-slip', 'edit', updated.id] })
      afterSlipUpdated(updated, `Đã sửa phiếu đúc ${updated.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const confirmingId = confirm.isPending ? confirm.variables?.slip.id : null
  const rejectingId = rejectCast.isPending ? rejectCast.variables?.slip.id : null
  const askRejectCast = useCallback((slip: CastingSlip) => setRejectTarget(slip), [])
  const canConfirm = canConfirmIntakeWarehouse(user)
  const canCast = can(user, Permission.PRODUCTION_CAST)
  const isAdmin = user?.roleCode === 'ADMIN' || Boolean(user?.extraRoles?.includes('ADMIN'))

  const renderSlipActions = useCallback(
    (row: CastingSlip) => (
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button size="small" variant="outlined" onClick={() => dialog.openView(row)}>
          Xem chi tiết
        </Button>
        {canConfirm && canPrintCastingSlip(row) ? (
          <Button
            size="small"
            variant="outlined"
            href={`/casting/${row.code}/print`}
            target="_blank"
          >
            {row.lastPrintedAt ? 'In lại phiếu' : 'In phiếu'}
          </Button>
        ) : null}
        {canConfirm && canEditCastingSlip(row, isAdmin) ? (
          <Button size="small" variant="outlined" onClick={() => setEditTarget(row)}>
            Sửa phiếu đúc
          </Button>
        ) : null}
        {row.status === 'PENDING_ISSUE' && canConfirm ? (
          <Button size="small" variant="contained" onClick={() => setIssueTarget(row)}>
            Cấp vật tư
          </Button>
        ) : null}
        {row.status === 'CASTING' && (canCast || (row.isServiceCast && canConfirm)) ? (
          <Button size="small" variant="contained" onClick={() => setResultTarget(row)}>
            Nhập kết quả đúc
          </Button>
        ) : null}
        {row.status === 'PENDING_CONFIRMATION' && canConfirm ? (
          <>
            <Button
              size="small"
              variant="contained"
              color="success"
              disabled={confirmingId === row.id || rejectingId === row.id}
              onClick={() => setConfirmTarget(row)}
            >
              Xác nhận
            </Button>
            <Button
              size="small"
              variant="contained"
              color="error"
              disabled={confirmingId === row.id || rejectingId === row.id}
              onClick={() => askRejectCast(row)}
            >
              Lỗi đúc
            </Button>
          </>
        ) : null}
        {row.status === 'DONE' && canConfirm && canReportCastFail(row) ? (
          <Button
            size="small"
            variant="outlined"
            color="error"
            disabled={rejectingId === row.id}
            onClick={() => askRejectCast(row)}
          >
            Lỗi đúc
          </Button>
        ) : null}
      </Stack>
    ),
    [
      askRejectCast,
      canCast,
      canConfirm,
      isAdmin,
      setConfirmTarget,
      confirmingId,
      dialog.openView,
      rejectingId,
    ],
  )

  const columns = useMemo<Column<CastingSlip, CastingSlip>[]>(
    () => [
      {
        key: 'code',
        header: 'Mã phiếu',
        width: 100,
        align: 'left',
        headSx: cellLeft,
        cellSx: { ...cellLeft, fontWeight: 700 },
        render: (row) => (
          <>
            {row.code}
            {(row.redos?.length ?? 0) > 0 ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
                {row.redos!.length} phiếu làm lại
              </Typography>
            ) : null}
          </>
        ),
        renderSub: (sub) => (
          <>
            {sub.code}
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
              Phiếu làm lại
            </Typography>
          </>
        ),
      },
      {
        key: 'status',
        header: 'Trạng thái',
        width: 190,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) => <SlipStatusChip status={row.status} />,
        renderSub: (sub) => <SlipStatusChip status={sub.status} />,
        filter: (
          <ColumnHeaderFilter
            valueId={params.status}
            options={SLIP_STATUS_OPTIONS}
            onChange={(status) => table.setFilter({ status })}
          />
        ),
      },
      {
        key: 'slipDate',
        header: 'Ngày',
        width: 110,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        filter: (
          <ColumnHeaderDate
            value={params.slipDate}
            onChange={(slipDate) => table.setFilter({ slipDate })}
          />
        ),
        renderSub: (sub) => sub.slipDate,
      },
      {
        key: 'batchOrderCodes',
        header: 'Đơn trong lô',
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        renderSub: (sub) => sub.batchOrderCodes,
        filter: (
          <ColumnHeaderSearch
            value={params.batchOrderCodes}
            onChange={(batchOrderCodes) => table.setFilter({ batchOrderCodes })}
            placeholder="Mã đơn…"
          />
        ),
      },
      {
        key: 'waxWeightGram',
        header: 'Sáp (g)',
        width: 90,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) => formatGram(row.waxWeightGram),
        renderSub: (sub) => formatGram(sub.waxWeightGram),
        filter: (
          <ColumnHeaderSearch
            value={params.waxWeight}
            onChange={(waxWeight) => table.setFilter({ waxWeight })}
            placeholder="Sáp…"
          />
        ),
      },
      {
        key: 'issueTotalGram',
        header: 'Tổng giao (g)',
        width: 110,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) => formatGram(row.issueTotalGram),
        renderSub: (sub) => formatGram(sub.issueTotalGram),
        filter: (
          <ColumnHeaderSearch
            value={params.issueTotal}
            onChange={(issueTotal) => table.setFilter({ issueTotal })}
            placeholder="Tổng giao…"
          />
        ),
      },
      {
        key: 'castLossGram',
        header: 'Hao hụt đúc (g)',
        width: 130,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) =>
          row.castLossGram != null
            ? `${formatGram(row.castLossGram)}${row.castLossPercent != null ? ` (${row.castLossPercent}%)` : ''}`
            : '—',
        renderSub: (sub) =>
          sub.castLossGram != null
            ? `${formatGram(sub.castLossGram)}${sub.castLossPercent != null ? ` (${sub.castLossPercent}%)` : ''}`
            : '—',
      },
      {
        key: 'actions',
        header: 'Hành động',
        width: 360,
        align: 'center',
        render: (row) => renderSlipActions(row),
        renderSub: (sub) => renderSlipActions(sub),
      },
    ],
    [
      renderSlipActions,
      params.status,
      params.batchOrderCodes,
      params.issueTotal,
      params.slipDate,
      params.waxWeight,
      table.setFilter,
    ],
  )

  return (
    <Stack
      spacing={1.25}
      sx={{ flex: { md: 1 }, minHeight: { md: 0 }, height: { md: '100%' }, overflow: { xs: 'visible', md: 'hidden' } }}
    >
      <PageHeader
        title="Lệnh đúc"
        subtitle="Thủ kho lọc đơn đã có sáp, lên một phiếu cho một lần đúc và in giao thợ đúc; thợ đúc quét QR để nhận."
        compactSubtitle
        actions={
          canConfirm ? (
            <Button variant="contained" disabled={create.isPending} onClick={() => setCreateOpen(true)}>
              Lên lệnh đúc
            </Button>
          ) : null
        }
      />
      <DataTable
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(row) => row.id}
        subRows={{
          get: (row) => row.redos ?? [],
          key: (sub) => sub.id,
          label: (count) => `${count} phiếu làm lại`,
        }}
        loading={list.isLoading && !list.data}
        errorText={list.error instanceof Error ? list.error.message : undefined}
        emptyText={table.hasFilters ? 'Không có phiếu đúc khớp bộ lọc.' : 'Chưa có phiếu đúc.'}
        variant="grid"
        fixedLayout
        minWidth={720}
        page={params.page}
        pageSize={params.pageSize}
        total={list.data?.total ?? 0}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        rowsLabel="phiếu"
        sx={{ flex: { md: 1 } }}
      />
      <CastingSlipViewDialog
        open={dialog.open && dialog.kind === 'view'}
        slip={dialog.row}
        canConfirm={canConfirm}
        canCast={canCast}
        busy={confirm.isPending}
        busyReject={rejectCast.isPending}
        onConfirm={(slip) => {
          closeView()
          setConfirmTarget(slip)
        }}
        onReject={askRejectCast}
        onEnterResult={setResultTarget}
        onClose={closeView}
      />
      <CastingSlipRejectDialog
        slip={rejectTarget}
        saving={rejectCast.isPending}
        onClose={() => setRejectTarget(null)}
        onSave={(payload) => rejectTarget && rejectCast.mutate({ slip: rejectTarget, payload })}
      />
      <CastingSlipResultDialog
        slip={resultTarget}
        saving={submitResult.isPending}
        onClose={() => setResultTarget(null)}
        onSave={(payload) => resultTarget && submitResult.mutate({ slip: resultTarget, payload })}
      />
      <CastingSlipEditDialog
        slip={editTarget}
        isAdmin={isAdmin}
        saving={editSlip.isPending}
        onClose={() => setEditTarget(null)}
        onSave={(payload) => editTarget && editSlip.mutate({ slip: editTarget, payload })}
      />
      <CastingSlipConfirmDialog
        slip={confirmTarget}
        saving={confirm.isPending}
        onClose={() => setConfirmTarget(null)}
        onConfirm={(payload) => confirmTarget && confirm.mutate({ slip: confirmTarget, payload })}
      />
      <CastingSlipIssueDialog
        slip={issueTarget}
        saving={issue.isPending}
        onClose={() => setIssueTarget(null)}
        onSave={(payload) => issueTarget && issue.mutate({ slip: issueTarget, ...payload })}
      />
      <CastingSlipCreateDialog
        open={createOpen}
        preselectId={preselectId}
        saving={create.isPending}
        onClose={closeCreate}
        onSave={(payload) => create.mutate(payload)}
      />
    </Stack>
  )
}

function slipImageThumbs(images: CastingSlipImage[], kind: 'PRODUCT' | 'CASTING_TREE' | 'CUT_BLANK') {
  return images.map((image, index) => ({
    kind,
    url: image.url,
    publicId: image.publicId,
    width: image.width,
    height: image.height,
    sortOrder: index,
  }))
}

function hasCutData(slip: CastingSlip) {
  return slip.restWeightGram != null || slip.orders.some((line) => line.blankQty != null)
}

/** Các trường đúng form cắt cây thông: số phôi, TL phôi, ảnh cân phôi, phần cây còn lại, ảnh cây còn lại. */
export function CastingSlipCutFields({ slip }: { slip: CastingSlip }) {
  // Phiếu lỗi đúc (từ 2026-11-23): cây hỏng thủ kho cân nhập về NVL lúc báo lỗi, không có phôi.
  if (slip.status === 'CAST_FAILED') {
    if (slip.restWeightGram == null) return null
    return (
      <Stack spacing={0.75}>
        <Typography variant="body2">
          <strong>Cây đúc lỗi nhập kho NVL:</strong> {formatCutRest(slip) ?? '—'}
        </Typography>
        {slip.restImages.length ? (
          <IntakeImageThumbs
            label="Ảnh cân cây đúc lỗi"
            images={slipImageThumbs(slip.restImages, 'CASTING_TREE')}
          />
        ) : null}
      </Stack>
    )
  }
  if (!hasCutData(slip)) {
    return (
      <Typography variant="body2" color="text.secondary">
        Chưa cắt cây thông.
      </Typography>
    )
  }
  return (
    <Stack spacing={2}>
      {slip.orders.map((line) => {
        const blankImages = line.blankImages ?? []
        const status = slipOrderStatus(line)
        return (
          <Stack
            key={line.intakeOrderId}
            spacing={0.75}
            sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="subtitle2">
                {line.code}
                {line.productName ? ` · ${line.productName}` : ''}
              </Typography>
              {status ? <StatusChip status={status} /> : null}
            </Stack>
            <Typography variant="body2">
              <strong>Số phôi:</strong> {line.blankQty ?? '—'}
            </Typography>
            {line.defectQty ? (
              <Typography variant="body2" color="error">
                <strong>Lỗi đúc:</strong> {line.defectQty} sp
                {line.reworkOrderCode
                  ? ` — lệnh bù ${line.reworkSxCode ?? line.reworkOrderCode} đi lại từ bước sáp`
                  : ''}
                {line.defectNote ? ` · ${line.defectNote}` : ''}
              </Typography>
            ) : null}
            <Typography variant="body2">
              <strong>Trọng lượng phôi:</strong>{' '}
              {line.blankWeightGram != null && line.blankWeightGram !== ''
                ? `${formatGram(line.blankWeightGram)} g`
                : '—'}
            </Typography>
            {blankImages.length ? (
              <IntakeImageThumbs label="Ảnh cân phôi" images={slipImageThumbs(blankImages, 'CUT_BLANK')} />
            ) : (
              <Typography variant="body2" color="text.secondary">
                Chưa có ảnh cân phôi.
              </Typography>
            )}
          </Stack>
        )
      })}
      <Stack spacing={0.75}>
        <Typography variant="body2">
          <strong>Phần cây còn lại:</strong>{' '}
          {formatCutRest(slip) ?? '—'}
        </Typography>
        {slip.restImages.length ? (
          <IntakeImageThumbs
            label="Ảnh cân phần cây còn lại"
            images={slipImageThumbs(slip.restImages, 'CASTING_TREE')}
          />
        ) : (
          <Typography variant="body2" color="text.secondary">
            Chưa có ảnh cân phần cây còn lại.
          </Typography>
        )}
      </Stack>
    </Stack>
  )
}

export function CastingSlipViewDialog({
  open,
  slip,
  canConfirm,
  canCast,
  busy,
  busyReject,
  onConfirm,
  onCut,
  onReject,
  onEnterResult,
  onClose,
  variant = 'full',
}: {
  open: boolean
  slip: CastingSlip | null
  canConfirm: boolean
  canCast: boolean
  busy: boolean
  busyReject: boolean
  onConfirm: (slip: CastingSlip) => void
  onCut?: (slip: CastingSlip) => void
  onReject: (slip: CastingSlip) => void
  onEnterResult: (slip: CastingSlip) => void
  onClose: () => void
  /** `cut` = chỉ số liệu form cắt cây thông (màn Cắt cây thông). */
  variant?: 'full' | 'cut'
}) {
  const fresh = useQuery({
    queryKey: ['casting-slip', slip?.id],
    queryFn: () => getCastingSlipApi(slip!.id),
    enabled: open && Boolean(slip?.id),
    staleTime: 30_000,
  })
  const view = fresh.data ?? slip
  const thumbs = useMemo(
    () =>
      (slip?.images ?? []).map((image, index) => ({
        kind: 'PRODUCT' as const,
        url: image.url,
        publicId: image.publicId,
        width: image.width,
        height: image.height,
        sortOrder: index,
      })),
    [slip?.images],
  )
  const resultThumbs = useMemo(
    () =>
      (slip?.resultImages ?? []).map((image, index) => ({
        kind: 'CASTING_TREE' as const,
        url: image.url,
        publicId: image.publicId,
        width: image.width,
        height: image.height,
        sortOrder: index,
      })),
    [slip?.resultImages],
  )

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ textAlign: 'center', fontWeight: 800 }}>
        {variant === 'cut' ? 'CẮT CÂY THÔNG' : 'PHIẾU ĐÚC'} — {view?.code ?? slip?.code ?? ''}
      </DialogTitle>
      <DialogContent>
        {view && variant === 'cut' ? (
          <Stack spacing={2}>
            <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
              {slipJourneyStatuses(view).length
                ? slipJourneyStatuses(view).map((status) => (
                    <StatusChip key={status} status={status} />
                  ))
                : <SlipStatusChip status={view.status} />}
              {fresh.isFetching && !fresh.data ? <CircularProgress size={16} /> : null}
            </Stack>
            <CastingSlipCutFields slip={view} />
          </Stack>
        ) : view ? (
          <Stack spacing={2}>
            <Box>
              <SlipStatusChip status={view.status} />
            </Box>
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1.5, columnGap: 2.5 }}>
              <Typography variant="body2">
                <strong>Ngày:</strong> {view.slipDate}
              </Typography>
              <Typography variant="body2">
                <strong>{view.isServiceCast ? 'Hình thức:' : 'Giao cho thợ:'}</strong>{' '}
                {view.isServiceCast ? 'Đúc dịch vụ' : (view.startedByName ?? '—')}
              </Typography>
              {view.createdByName ? (
                <Typography variant="body2">
                  <strong>Thủ kho lập:</strong> {view.createdByName}
                </Typography>
              ) : null}
            </Stack>
            <Table size="small" sx={{ '& td, & th': { px: 1 } }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>Đơn trong lô</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Mã SP</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Sản phẩm</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    SL
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    TL sáp (g)
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {view.orders.map((line) => (
                  <TableRow key={line.intakeOrderId}>
                    <TableCell sx={{ fontWeight: 700 }}>{line.code}</TableCell>
                    <TableCell>{line.trackingCode ?? '—'}</TableCell>
                    <TableCell>{line.productName || '—'}</TableCell>
                    <TableCell align="right">{line.qty}</TableCell>
                    <TableCell align="right">{formatGram(line.waxWeightGram)}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={4} align="right" sx={{ fontWeight: 700 }}>
                    Trọng lượng sáp (cây thông) giao
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {formatGram(view.waxWeightGram)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <CastingSlipMetalTable
              estimateS999Gram={view.estimateS999Gram}
              estimateMasterAlloyGram={view.estimateMasterAlloyGram}
              estimateS925Gram={view.estimateS925Gram}
              estimateGoldGram={view.estimateGoldGram}
              estimateTotalGram={view.estimateTotalGram}
              issueS999Gram={view.issueS999Gram}
              issueMasterAlloyGram={view.issueMasterAlloyGram}
              issueS925Gram={view.issueS925Gram}
              issueGoldGram={view.issueGoldGram}
              issueCopperGram={view.issueCopperGram}
              issueTotalGram={view.issueTotalGram}
              returnTotalGram={view.returnTotalGram}
              extraRows={
                view.castLossGram != null ? (
                  <>
                    <TableRow>
                      <TableCell>Trong đó: cây thông sau đúc</TableCell>
                      <TableCell colSpan={3}>{formatGram(view.castTreeWeightGram)}</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell>Trong đó: bạc giao chưa dùng (trả kho)</TableCell>
                      <TableCell colSpan={3}>{formatGram(view.leftoverGram)}</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700 }}>
                        Hao hụt đúc{view.startedByName ? ` — ${view.startedByName}` : ''}
                      </TableCell>
                      <TableCell colSpan={3} sx={{ fontWeight: 700, color: Number(view.castLossGram) < 0 ? 'error.main' : undefined }}>
                        {formatGram(view.castLossGram)} g
                        {view.castLossPercent != null ? ` (${view.castLossPercent}% bạc đã dùng)` : ''}
                      </TableCell>
                    </TableRow>
                  </>
                ) : null
              }
            />
            {thumbs.length ? (
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }} gutterBottom>
                  Ảnh
                </Typography>
                <IntakeImageThumbs label="Ảnh phiếu đúc" images={thumbs} />
              </Box>
            ) : null}
            {view.startedAt ? (
              <Typography variant="body2">
                <strong>Bắt đầu đúc:</strong> {formatDateTime(view.startedAt)}
                {view.startedByName ? ` · ${view.startedByName}` : ''}
              </Typography>
            ) : null}
            {view.castTreeWeightGram != null ? (
              <Stack spacing={0.75}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Kết quả sau đúc
                  {view.submittedByName ? ` (${view.submittedByName})` : ''}
                </Typography>
                <Typography variant="body2">
                  TL cây thông (trả): <strong>{formatGram(view.castTreeWeightGram)} g</strong>
                  {' '}· Bạc đã dùng:{' '}
                  <strong>{formatGram(view.silverUsedGram)} g</strong>
                  {view.isServiceCast ? (
                    <>
                      {' '}
                      · Đơn giá dịch vụ:{' '}
                      <strong>
                        {serviceCastPriceLines(view).length ? serviceCastPriceLines(view).join(' · ') : '—'}
                      </strong>
                    </>
                  ) : (
                    <>
                      {' '}
                      · Thạch cao đã dùng: <strong>{formatGram(view.plasterUsedGram)} g</strong>
                    </>
                  )}
                </Typography>
                {resultThumbs.length ? <IntakeImageThumbs label="Ảnh sau đúc" images={resultThumbs} /> : null}
              </Stack>
            ) : null}
            {view.confirmedAt ? (
              <Typography variant="body2">
                <strong>Thủ kho xác nhận:</strong> {formatDateTime(view.confirmedAt)}
                {view.confirmedByName ? ` · ${view.confirmedByName}` : ''}
              </Typography>
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onClose}>Đóng</Button>
        {view && canConfirm && variant !== 'cut' && canPrintCastingSlip(view) ? (
          <Button variant="outlined" href={`/casting/${view.code}/print`} target="_blank">
            {view.lastPrintedAt ? 'In lại phiếu' : 'In phiếu'}
          </Button>
        ) : null}
        {view?.status === 'CASTING' && (canCast || (view.isServiceCast && canConfirm)) ? (
          <Button variant="contained" onClick={() => onEnterResult(view)}>
            Nhập kết quả đúc
          </Button>
        ) : null}
        {view && canConfirm && variant === 'cut' && cutProductionOrderCodes([view]).length ? (
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            href={productionBatchPrintUrl(cutProductionOrderCodes([view]))}
            target="_blank"
            rel="noopener"
          >
            In phiếu SX ({cutProductionOrderCodes([view]).length} đơn)
          </Button>
        ) : null}
        {view?.status === 'DONE' && canConfirm && canReportCastFail(view) ? (
          <Button
            variant="outlined"
            color="error"
            disabled={busy || busyReject}
            onClick={() => onReject(view)}
          >
            Lỗi đúc
          </Button>
        ) : null}
        {view && canConfirm && onCut && canCutCastingSlip(view) ? (
          <Button variant="contained" onClick={() => onCut(view)}>
            Cắt cây thông
          </Button>
        ) : null}
        {view?.status === 'PENDING_CONFIRMATION' && canConfirm ? (
          <>
            <Button
              variant="contained"
              color="error"
              disabled={busy || busyReject}
              onClick={() => onReject(view)}
            >
              Lỗi đúc
            </Button>
            <Button variant="contained" disabled={busy || busyReject} onClick={() => onConfirm(view)}>
              Xác nhận
            </Button>
          </>
        ) : null}
      </DialogActions>
    </Dialog>
  )
}
