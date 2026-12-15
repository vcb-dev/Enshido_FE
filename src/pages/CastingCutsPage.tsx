import { useCallback, useMemo, useState } from 'react'
import { Button, Stack, Typography } from '@mui/material'
import PrintIcon from '@mui/icons-material/Print'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  confirmCastingSlipApi,
  cutCastingSlipApi,
  cutCastingSlipsApi,
  type CutCastingSlipItem,
  listCastingSlipsApi,
  rejectCastingSlipApi,
  type CastingSlip,
  type ConfirmCastingSlipPayload,
  type RejectCastingSlipPayload,
} from '../api/castingSlips'
import { useAuth } from '../auth/AuthContext'
import { formatQty } from '../api/inventory'
import { ColumnHeaderDate, ColumnHeaderSearch, DataTable, PageHeader, type Column } from '../components/ui'
import { useCrudDialog } from '../hooks/useCrudDialog'
import { useTableParams } from '../hooks/useTableParams'
import { formatDateTime } from '../orders/catalog'
import { CastingSlipConfirmDialog } from '../intake/CastingSlipConfirmDialog'
import { CastingSlipCutDialog, CastingSlipsCutDialog } from '../intake/CastingSlipCutDialog'
import { CastingCutSelectionDialog } from '../intake/CastingCutSelectionDialog'
import { CastingCutPrintDialog } from '../intake/CastingCutPrintDialog'
import { CastingSlipRejectDialog } from '../intake/CastingSlipRejectDialog'
import { canConfirmIntakeWarehouse } from '../intake/intakeWarehouseAccess'
import { applyCastFailResult, applyCastingSlipUpdate, castFailToast } from '../casting/castingSlipsCache'
import { scheduleMyTicketsRefresh } from '../orders/myTicketsRefresh'
import { invalidateBtpStock } from '../orders/btpStock'
import { invalidateNvlWarehouse } from '../orders/nvlStock'
import { LIVE_REFRESH_MS, liveRefresh } from '../hooks/liveRefresh'
import { StatusChip } from '../orders/OrderChips'
import { CastingSlipViewDialog, SlipStatusChip } from './CastingOrdersPage'

import {
  canCutCastingSlip,
  canReportCastFail,
  cutProductionOrderCodes,
  getCastingSlipCutBlockedReason,
  productionBatchPrintUrl,
  slipJourneyStatuses,
} from '../casting/castingCuts'

const cellLeft = { textAlign: 'left', paddingLeft: '10px' } as const

const CUT_FILTERS = {
  slipDate: '',
  batchOrderCodes: '',
}

function formatGram(value: string | null) {
  if (value == null || value === '') return '—'
  return formatQty(value)
}

function renderCutStatus(slip: CastingSlip) {
  if (canCutCastingSlip(slip)) {
    return <SlipStatusChip status={slip.status} />
  }
  const journey = slipJourneyStatuses(slip)
  if (journey.length) {
    return (
      <Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
        {journey.map((status) => (
          <StatusChip key={status} status={status} />
        ))}
      </Stack>
    )
  }
  return <>
    <SlipStatusChip status={slip.status} />
    {slip.status === 'DONE' && getCastingSlipCutBlockedReason(slip) ? (
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {getCastingSlipCutBlockedReason(slip)}
      </Typography>
    ) : null}
  </>
}

/**
 * Màn "Cắt cây thông": thủ kho xử lý phiếu đúc đã đúc xong — cân phôi từng đơn + phần cây
 * còn lại (hộp `CastingSlipCutDialog`), sinh lệnh SX chờ Nguội; hoặc báo lỗi đúc.
 * Dùng chung API phiếu đúc, không có bảng riêng.
 */
export function CastingCutsPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const dialog = useCrudDialog<CastingSlip>()
  const [confirmTarget, setConfirmTarget] = useState<CastingSlip | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [bulkTargets, setBulkTargets] = useState<CastingSlip[]>([])
  const [cutTarget, setCutTarget] = useState<CastingSlip | null>(null)
  /** Phiếu vừa cắt xong — hộp mời in phiếu SX ngay. */
  const [justCut, setJustCut] = useState<CastingSlip[]>([])
  const table = useTableParams({ pageSize: 25, filters: CUT_FILTERS })
  const { params } = table
  const status = 'DONE' as const
  const canConfirm = canConfirmIntakeWarehouse(user)

  const list = useQuery({
    queryKey: ['casting-slips', 'cuts', status, params.page, params.pageSize, params.slipDate, params.batchOrderCodes],
    queryFn: () =>
      listCastingSlipsApi({
        status,
        slipDate: params.slipDate,
        batchOrderCodes: params.batchOrderCodes,
        page: params.page,
        pageSize: params.pageSize,
      }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    // Thợ đúc báo xong trên máy khác — phiếu chờ cắt phải tự hiện.
    ...liveRefresh(LIVE_REFRESH_MS.list),
  })

  const confirm = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: { plasterMaterialId?: string } }) =>
      confirmCastingSlipApi(slip.id, payload),
    onSuccess: (updated) => {
      // Thạch cao vừa xuất khỏi kho NVL tiêu hao.
      void queryClient.invalidateQueries({ queryKey: ['warehouse-stock', 'nvl-tieu-hao'] })
      void queryClient.invalidateQueries({ queryKey: ['casting-plaster-material-options'] })
      setConfirmTarget(null)
      dialog.close()
      toast.success(`Phiếu ${updated.code}: đã xác nhận — Đúc xong`)
      applyCastingSlipUpdate(queryClient, updated)
      scheduleMyTicketsRefresh(queryClient)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const cut = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: ConfirmCastingSlipPayload }) =>
      cutCastingSlipApi(slip.id, payload),
    onSuccess: (updated) => {
      setCutTarget(null)
      dialog.close()
      setJustCut([updated])
      applyCastingSlipUpdate(queryClient, updated)
      scheduleMyTicketsRefresh(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['production-orders'], refetchType: 'none' })
      invalidateBtpStock(queryClient)
      invalidateNvlWarehouse(queryClient)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const cutMany = useMutation({
    mutationFn: (items: CutCastingSlipItem[]) => cutCastingSlipsApi(items),
    onSuccess: (updated) => {
      setBulkTargets([])
      setJustCut(updated)
      for (const slip of updated) applyCastingSlipUpdate(queryClient, slip)
      scheduleMyTicketsRefresh(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['production-orders'], refetchType: 'none' })
      invalidateBtpStock(queryClient)
      invalidateNvlWarehouse(queryClient)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const [rejectTarget, setRejectTarget] = useState<CastingSlip | null>(null)
  const rejectCast = useMutation({
    mutationFn: ({ slip, payload }: { slip: CastingSlip; payload: RejectCastingSlipPayload }) =>
      rejectCastingSlipApi(slip.id, payload),
    onSuccess: (result, { slip: failedSlip }) => {
      toast.success(castFailToast(result.backToWax, result.partial))
      applyCastFailResult(queryClient, failedSlip, result)
      invalidateBtpStock(queryClient)
      invalidateNvlWarehouse(queryClient)
      scheduleMyTicketsRefresh(queryClient)
      setRejectTarget(null)
      dialog.close()
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const confirmingId = confirm.isPending ? confirm.variables?.slip.id : null
  const rejectingId = rejectCast.isPending ? rejectCast.variables?.slip.id : null

  const askRejectCast = useCallback((slip: CastingSlip) => setRejectTarget(slip), [])

  const renderActions = useCallback(
    (row: CastingSlip) => (
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button size="small" variant="outlined" onClick={() => dialog.openView(row)}>
          Xem chi tiết
        </Button>
        {row.status === 'PENDING_CONFIRMATION' && canConfirm ? (
          <>
            <Button
              size="small"
              variant="contained"
              color="success"
              disabled={confirmingId === row.id || rejectingId === row.id}
              onClick={() => setConfirmTarget(row)}
            >
              Xác nhận đúc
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
        {canConfirm && cutProductionOrderCodes([row]).length ? (
          <Button
            size="small"
            variant="contained"
            startIcon={<PrintIcon fontSize="small" />}
            href={productionBatchPrintUrl(cutProductionOrderCodes([row]))}
            target="_blank"
            rel="noopener"
          >
            In phiếu SX
          </Button>
        ) : null}
      </Stack>
    ),
    [askRejectCast, canConfirm, confirmingId, dialog.openView, rejectingId],
  )

  const columns = useMemo<Column<CastingSlip, CastingSlip>[]>(
    () => [
      {
        key: 'code',
        header: 'Mã phiếu đúc',
        width: 110,
        align: 'left',
        headSx: cellLeft,
        cellSx: { ...cellLeft, fontWeight: 700 },
        render: (row) => row.code,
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
        render: renderCutStatus,
        renderSub: renderCutStatus,
      },
      {
        key: 'slipDate',
        header: 'Ngày đúc',
        width: 110,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        renderSub: (sub) => sub.slipDate,
        filter: <ColumnHeaderDate value={params.slipDate} onChange={(slipDate) => table.setFilter({ slipDate })} />,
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
        key: 'startedByName',
        header: 'Thợ đúc',
        width: 130,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) => (row.isServiceCast ? 'Đúc dịch vụ' : (row.startedByName ?? '—')),
        renderSub: (sub) => (sub.isServiceCast ? 'Đúc dịch vụ' : (sub.startedByName ?? '—')),
      },
      {
        key: 'castTreeWeightGram',
        header: 'Cây thông sau đúc (g)',
        width: 150,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) => formatGram(row.castTreeWeightGram),
        renderSub: (sub) => formatGram(sub.castTreeWeightGram),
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
        key: 'confirmedAt',
        header: 'Xác nhận đúc',
        width: 170,
        align: 'left',
        headSx: cellLeft,
        cellSx: cellLeft,
        render: (row) =>
          row.confirmedAt ? (
            <>
              {formatDateTime(row.confirmedAt)}
              {row.confirmedByName ? (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {row.confirmedByName}
                </Typography>
              ) : null}
            </>
          ) : (
            '—'
          ),
        renderSub: (sub) => (sub.confirmedAt ? formatDateTime(sub.confirmedAt) : '—'),
      },
      {
        key: 'actions',
        header: 'Hành động',
        width: 300,
        align: 'center',
        render: (row) => renderActions(row),
        renderSub: (sub) => renderActions(sub),
      },
    ],
    [renderActions, params.slipDate, params.batchOrderCodes, table.setFilter],
  )

  return (
    <Stack
      spacing={1.25}
      sx={{ flex: { md: 1 }, minHeight: { md: 0 }, height: { md: '100%' }, overflow: { xs: 'visible', md: 'hidden' } }}
    >
      <PageHeader
        title="Cắt cây thông"
        subtitle="Chọn phiếu Đúc xong để cắt. Phiếu đã cắt vẫn hiện ở đây, trạng thái theo lộ trình đơn từ Chờ nguội trở đi."
        compactSubtitle
        actions={canConfirm ? <Button variant="contained" disabled={cut.isPending || cutMany.isPending}
          onClick={() => setSelecting(true)}>
          Cắt cây thông
        </Button> : null}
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
        emptyText="Chưa có phiếu Đúc xong."
        variant="grid"
        fixedLayout
        minWidth={900}
        page={params.page}
        pageSize={params.pageSize}
        total={list.data?.total ?? 0}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        rowsLabel="phiếu"
        sx={{ flex: { md: 1 } }}
        onRowClick={(row) => dialog.openView(row)}
      />
      <CastingSlipViewDialog
        open={dialog.open && dialog.kind === 'view'}
        slip={dialog.row}
        variant="cut"
        canConfirm={canConfirm}
        canCast={false}
        busy={confirm.isPending || cut.isPending}
        busyReject={rejectCast.isPending}
        onConfirm={(slip) => setConfirmTarget(slip)}
        onCut={(slip) => setCutTarget(slip)}
        onReject={askRejectCast}
        onEnterResult={dialog.close}
        onClose={dialog.close}
      />
      <CastingSlipConfirmDialog
        slip={confirmTarget}
        saving={confirm.isPending}
        onClose={() => setConfirmTarget(null)}
        onConfirm={(payload) => confirmTarget && confirm.mutate({ slip: confirmTarget, payload })}
      />
      <CastingSlipsCutDialog
        slips={bulkTargets}
        saving={cutMany.isPending}
        onClose={() => setBulkTargets([])}
        onSave={(items) => cutMany.mutate(items)}
      />
      {selecting ? <CastingCutSelectionDialog
        initialSelection={[]}
        onClose={() => setSelecting(false)}
        onSelect={(slips) => {
          setBulkTargets(slips)
          setSelecting(false)
        }}
      /> : null}
      <CastingSlipCutDialog
        slip={cutTarget}
        saving={cut.isPending}
        onClose={() => setCutTarget(null)}
        onSave={(payload) => cutTarget && cut.mutate({ slip: cutTarget, payload })}
      />
      <CastingSlipRejectDialog
        slip={rejectTarget}
        saving={rejectCast.isPending}
        onClose={() => setRejectTarget(null)}
        onSave={(payload) => rejectTarget && rejectCast.mutate({ slip: rejectTarget, payload })}
      />
      <CastingCutPrintDialog slips={justCut} onClose={() => setJustCut([])} />
    </Stack>
  )
}
