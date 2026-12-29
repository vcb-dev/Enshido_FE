import { useMemo, useState, type ReactNode } from 'react'
import { Box, Button, Chip, IconButton, Link, Stack, Tooltip, Typography } from '@mui/material'
import EditNoteOutlined from '@mui/icons-material/EditNoteOutlined'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link as RouterLink, useNavigate } from 'react-router-dom'
import {
  approveIntakeOrderApi,
  approveSkipIntakeOrderApi,
  attachIntakeModel3dApi,
  rejectIntakeOrderApi,
  cancelIntakeOrderApi,
  intakeCanCancel,
  intakeCanSkipStages,
  submitIntakeProductSpecsApi,
  updateIntakeWaxWeightApi,
  getIntakePipelineListsApi,
  listIntakeOrdersApi,
  type ApproveIntakePayload,
  type ApproveSkipPayload,
  type IntakeOrder,
  type IntakeOrderSort,
  type IntakeOrderStatus,
} from '../api/intakeOrders'
import { ApproveIntakeDialog } from '../intake/ApproveIntakeDialog'
import { ApproveSkipIntakeDialog } from '../intake/ApproveSkipIntakeDialog'
import { RejectIntakeDialog } from '../intake/RejectIntakeDialog'
import { IntakeModel3dDialog } from '../intake/IntakeModel3dDialog'
import { IntakeProductSpecsDialog } from '../intake/IntakeProductSpecsDialog'
import type { StoneSpecsPayload } from '../intake/StoneSpecsFields'
import type { Model3dVariant } from '../intake/model3dVariants'
import { IntakeWaxWeightDialog } from '../intake/IntakeWaxWeightDialog'
import {
  intakeCanEditWaxWeight,
  intakeNeedsCastingSlip,
  intakeNeedsCastingTreeSpecs,
  intakeNeedsModel3d,
  intakeNeedsProductSpecs,
} from '../intake/intakeActions'
import { canConfirmIntakeWarehouse } from '../intake/intakeWarehouseAccess'
import { canInjectWax } from '../intake/intake3dAccess'
import { intakeDetailImages, intakeProductionStageColumn } from '../intake/intakeImages'
import { IntakeImageThumbs } from '../intake/IntakeImageThumbs'
import { IntakeOrderDetailDialog } from '../intake/IntakeOrderDetailDialog'
import {
  afterIntakeApproved,
  afterIntakeApprovedWithSkip,
  afterIntakeModel3dAttached,
  afterIntakeProductSpecsSubmitted,
  afterIntakeRejected,
  mergeIntakeQueueItems,
} from '../intake/intakeOrderCache'
import { IntakeStatusChip } from '../intake/IntakeStatusChip'
import { INTAKE_STATUS_META, INTAKE_STATUSES } from '../intake/catalog'
import { toast } from 'sonner'
import { useAuth } from '../auth/AuthContext'
import { can, Permission } from '../auth/permissions'
import {
  listProductionOrdersApi,
  updateProductionOrderNoteApi,
  type OrderImage,
  type ProductionOrderRow,
  type ReworkChild,
  type ProductionRequestType,
  type ProductionStatus,
  type SubTicketSummary,
} from '../api/productionOrders'
import { formatStockedDate } from '../api/inventory'
import {
  ColumnHeaderDate,
  ColumnHeaderFilter,
  ColumnHeaderSearch,
  DataTable,
  PageHeader,
  type Column,
} from '../components/ui'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useTableParams } from '../hooks/useTableParams'
import {
  formatDateTime,
  productionStatusLabel,
  REQUEST_TYPES,
  REQUEST_TYPE_META,
  STATUS_META,
  STATUS_TABS,
} from '../orders/catalog'
import { RequestTypeChip, StatusChip } from '../orders/OrderChips'
import { ProductionOrderViewDialog } from '../orders/ProductionOrderViewDialog'
import { OrderNoteDialog, type OrderNoteTarget } from '../orders/OrderNoteDialog'
import { deadlineWarning } from '../orders/deadline'
import {
  codeSortedProductionWindow,
  intakeCodeNumber,
  mergeCodeSortedPage,
  sortByOrderCode,
} from '../orders/orderCodeSort'

type ProductionListChild = SubTicketSummary | ReworkChild

type ProductionListRow =
  | { kind: 'intake'; row: IntakeOrder }
  | { kind: 'order'; row: ProductionOrderRow }

/** Nút Duyệt / Chuyển khâu của đơn chờ duyệt — cùng bề rộng 112 với các nút khác trong cột. */
const approveButtonSx = { minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5 }

const actionTextButtonSx = {
  minWidth: 0,
  maxWidth: '100%',
  width: 112,
  px: 0.5,
  py: 0.25,
  fontSize: '0.75rem',
  lineHeight: 1.35,
  whiteSpace: 'normal',
  textTransform: 'none',
} as const

const INTAKE_STATUS_FILTER_PREFIX = 'intake:'

const PRODUCTION_STATUS_FILTERS: ProductionStatus[] = STATUS_TABS.filter(
  (status) => status !== 'CASTING',
)

function parseIntakeStatusFilter(value: string): IntakeOrderStatus | null {
  if (value === 'INTAKE_PENDING') return 'PENDING_APPROVAL'
  if (!value.startsWith(INTAKE_STATUS_FILTER_PREFIX)) return null
  const status = value.slice(INTAKE_STATUS_FILTER_PREFIX.length) as IntakeOrderStatus
  return INTAKE_STATUSES.includes(status) ? status : null
}

function parseProductionStatusFilter(value: string): ProductionStatus | '' {
  return PRODUCTION_STATUS_FILTERS.includes(value as ProductionStatus)
    ? (value as ProductionStatus)
    : ''
}

function isCoolingStatusFilter(value: string) {
  return value === 'WAIT_FILING' || value === `${INTAKE_STATUS_FILTER_PREFIX}WAIT_COOLING`
}

const STATUS_COLUMN_FILTER_OPTIONS = (() => {
  const intakeOptions = INTAKE_STATUSES.filter((status) => status !== 'REJECTED').map((status) => ({
    id: `${INTAKE_STATUS_FILTER_PREFIX}${status}`,
    name: INTAKE_STATUS_META[status].label,
  }))
  const usedLabels = new Set(intakeOptions.map((item) => item.name))
  const productionOptions = PRODUCTION_STATUS_FILTERS.filter((status) => {
    if (status === 'WAIT_FILING') return false
    return !usedLabels.has(STATUS_META[status].label)
  }).map((status) => ({
    id: status,
    name: STATUS_META[status].label,
  }))
  return [...intakeOptions, ...productionOptions]
})()

export function ProductionOrdersPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [approveTarget, setApproveTarget] = useState<IntakeOrder | null>(null)
  const [approveSkipTarget, setApproveSkipTarget] = useState<IntakeOrder | null>(null)
  const [rejectTarget, setRejectTarget] = useState<IntakeOrder | null>(null)
  const [cancelTarget, setCancelTarget] = useState<IntakeOrder | null>(null)
  const [model3dTarget, setModel3dTarget] = useState<IntakeOrder | null>(null)
  const [productSpecsTarget, setProductSpecsTarget] = useState<IntakeOrder | null>(null)
  const [waxWeightTarget, setWaxWeightTarget] = useState<IntakeOrder | null>(null)
  const [intakeViewTarget, setIntakeViewTarget] = useState<IntakeOrder | null>(null)
  const [orderViewTarget, setOrderViewTarget] = useState<ProductionOrderRow | null>(null)
  const [noteTarget, setNoteTarget] = useState<OrderNoteTarget | null>(null)
  const table = useTableParams({
    pageSize: 25,
    filters: {
      status: '',
      requestType: '',
      dueDate: '',
      orderCode: '',
    },
  })
  const { params } = table
  const intakeStatusFilter = parseIntakeStatusFilter(params.status)
  const isCoolingView = isCoolingStatusFilter(params.status)
  const isIntakeOnlyView = intakeStatusFilter != null && !isCoolingView
  const isAllView = params.status === ''
  const isMergedView = isAllView || isCoolingView
  const statusTab: ProductionStatus | '' = isCoolingView
    ? 'WAIT_FILING'
    : parseProductionStatusFilter(params.status)
  const statusFilterValue = isCoolingView
    ? `${INTAKE_STATUS_FILTER_PREFIX}WAIT_COOLING`
    : params.status === 'INTAKE_PENDING'
      ? `${INTAKE_STATUS_FILTER_PREFIX}PENDING_APPROVAL`
      : params.status
  const search = useDebouncedValue(params.search, 300)
  const orderCode = params.orderCode.trim()
  // Bảng có đơn tạo chỉ sắp được theo mã đơn hàng — hai nguồn cùng thứ tự DH… nên ghép đúng được.
  const codeSortOnly = isMergedView || isIntakeOnlyView
  const codeSort = useMemo<IntakeOrderSort | undefined>(
    () => (params.sort === 'code' ? { key: 'code', dir: params.dir } : undefined),
    [params.sort, params.dir],
  )
  const listSort = codeSortOnly ? (codeSort ? 'code' : '') : params.sort

  const listBaseParams = {
    groupReworks: isAllView,
    status: statusTab,
    requestType: params.requestType as ProductionRequestType | '',
    search,
    orderCode,
    dueDate: params.dueDate,
    sort: listSort || undefined,
    dir: listSort ? params.dir : undefined,
  }

  const intakePipelineLists = useQuery({
    queryKey: [
      'intake-orders',
      'pipeline-lists',
      search,
      orderCode,
      params.requestType,
      { rootsOnly: true },
      codeSort,
    ],
    queryFn: () =>
      getIntakePipelineListsApi({
        rootsOnly: true,
        requestType: params.requestType as ProductionRequestType | '',
        search,
        orderCode,
        pageSize: 120,
        sort: codeSort,
      }),
    placeholderData: keepPreviousData,
    enabled: isAllView,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })

  const pendingTotal = intakePipelineLists.data?.PENDING_APPROVAL?.total ?? 0
  const pendingItems = intakePipelineLists.data?.PENDING_APPROVAL?.items ?? []
  const approvedTotal = intakePipelineLists.data?.APPROVED?.total ?? 0
  const approvedItems = intakePipelineLists.data?.APPROVED?.items ?? []
  const readyTotal = intakePipelineLists.data?.READY_FOR_PRODUCTION?.total ?? 0
  const readyItems = intakePipelineLists.data?.READY_FOR_PRODUCTION?.items ?? []
  const warehousePendingTotal = intakePipelineLists.data?.PENDING_WAREHOUSE_CONFIRMATION?.total ?? 0
  const warehousePendingItems = intakePipelineLists.data?.PENDING_WAREHOUSE_CONFIRMATION?.items ?? []
  const waxTotal = intakePipelineLists.data?.WAX_PRINTED?.total ?? 0
  const waxItems = intakePipelineLists.data?.WAX_PRINTED?.items ?? []
  const waxConfirmedTotal = intakePipelineLists.data?.WAX_CONFIRMED?.total ?? 0
  const waxConfirmedItems = intakePipelineLists.data?.WAX_CONFIRMED?.items ?? []
  const waitCastingTotal = intakePipelineLists.data?.WAIT_CASTING?.total ?? 0
  const waitCastingItems = intakePipelineLists.data?.WAIT_CASTING?.items ?? []
  const castingTotal = intakePipelineLists.data?.CASTING?.total ?? 0
  const castingItems = intakePipelineLists.data?.CASTING?.items ?? []
  const castPendingTotal = intakePipelineLists.data?.CAST_PENDING_CONFIRMATION?.total ?? 0
  const castPendingItems = intakePipelineLists.data?.CAST_PENDING_CONFIRMATION?.items ?? []
  const castDoneTotal = intakePipelineLists.data?.CAST_DONE?.total ?? 0
  const castDoneItems = intakePipelineLists.data?.CAST_DONE?.items ?? []
  const waitCoolingTotal = intakePipelineLists.data?.WAIT_COOLING?.total ?? 0
  const waitCoolingItems = intakePipelineLists.data?.WAIT_COOLING?.items ?? []
  const intakeQueueItems = useMemo(() => {
    const items = mergeIntakeQueueItems(
      pendingItems,
      approvedItems,
      readyItems,
      warehousePendingItems,
      waxItems,
      waxConfirmedItems,
      waitCastingItems,
      castingItems,
      castPendingItems,
      castDoneItems,
      waitCoolingItems,
    )
    return codeSort ? sortByOrderCode(items, (row) => intakeCodeNumber(row.code), codeSort.dir) : items
  }, [
    codeSort,
    pendingItems,
    approvedItems,
    readyItems,
    warehousePendingItems,
    waxItems,
    waxConfirmedItems,
    waitCastingItems,
    castingItems,
    castPendingItems,
    castDoneItems,
    waitCoolingItems,
  ])
  const intakeQueueTotal =
    pendingTotal +
    approvedTotal +
    readyTotal +
    warehousePendingTotal +
    waxTotal +
    waxConfirmedTotal +
    waitCastingTotal +
    castingTotal +
    castPendingTotal +
    castDoneTotal +
    waitCoolingTotal
  const intakeListStatus: IntakeOrderStatus | null = isCoolingView
    ? 'WAIT_COOLING'
    : intakeStatusFilter
  const intakeStatusList = useQuery({
    queryKey: [
      'intake-orders',
      'status-list',
      intakeListStatus,
      isCoolingView ? 1 : params.page,
      isCoolingView ? 120 : params.pageSize,
      search,
      orderCode,
      params.requestType,
      codeSort,
    ],
    queryFn: () =>
      listIntakeOrdersApi({
        status: intakeListStatus!,
        unlinkedOnly: true,
        requestType: params.requestType as ProductionRequestType | '',
        search,
        orderCode,
        page: isCoolingView ? 1 : params.page,
        pageSize: isCoolingView ? 120 : params.pageSize,
        sort: codeSort,
      }),
    placeholderData: keepPreviousData,
    enabled: isIntakeOnlyView || isCoolingView,
    staleTime: 15_000,
  })
  const mergeIntakeItems = useMemo(
    () => (isCoolingView ? (intakeStatusList.data?.items ?? []) : intakeQueueItems),
    [isCoolingView, intakeStatusList.data?.items, intakeQueueItems],
  )
  const mergeSlice = useMemo(
    () =>
      codeSort
        ? {
            pendingOnPage: [],
            ...codeSortedProductionWindow(params.page, params.pageSize, mergeIntakeItems.length),
          }
        : sliceMergedPage(
            params.page,
            params.pageSize,
            mergeIntakeItems,
            isCoolingView ? (intakeStatusList.data?.total ?? 0) : intakeQueueTotal,
          ),
    [
      codeSort,
      isCoolingView,
      intakeStatusList.data?.total,
      params.page,
      params.pageSize,
      mergeIntakeItems,
      intakeQueueTotal,
    ],
  )

  const productionListParams = useMemo(() => {
    if (isIntakeOnlyView) return null
    if (!isMergedView) {
      return {
        ...listBaseParams,
        page: params.page,
        pageSize: params.pageSize,
      }
    }
    if (mergeSlice.prodTake <= 0) return null
    return {
      ...listBaseParams,
      page: 1,
      pageSize: mergeSlice.prodTake,
      offset: mergeSlice.prodStart,
    }
  }, [
    isIntakeOnlyView,
    isMergedView,
    listBaseParams,
    mergeSlice.prodStart,
    mergeSlice.prodTake,
    params.page,
    params.pageSize,
  ])

  const list = useQuery({
    queryKey: ['production-orders', productionListParams],
    queryFn: () =>
      listProductionOrdersApi({ ...productionListParams!, includeCounts: false }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    enabled: !isIntakeOnlyView && productionListParams !== null,
  })
  const isIntakeWarehouseKeeper = canConfirmIntakeWarehouse(user)
  const approveIntake = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ApproveIntakePayload }) => approveIntakeOrderApi(id, payload),
    onSuccess: (order) => {
      setApproveTarget(null)
      afterIntakeApproved(queryClient, order)
      toast.success(`Đã duyệt đơn ${order.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const approveSkipIntake = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ApproveSkipPayload; approving: boolean }) =>
      approveSkipIntakeOrderApi(id, payload),
    onSuccess: (order, { payload, approving }) => {
      setApproveSkipTarget(null)
      afterIntakeApprovedWithSkip(queryClient, order, payload.target !== 'WAX')
      const done = `Đã ${approving ? 'duyệt' : 'chuyển khâu'} đơn ${order.code}`
      toast.success(
        payload.target === 'WAX'
          ? `${done}, bỏ dựng 3D`
          : payload.target === 'FINISHED'
            ? `${done} — chờ thủ kho nhập kho thành phẩm`
            : `${done} — chuyển vào Lệnh SX`,
      )
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const attachModel3d = useMutation({
    mutationFn: ({
      id,
      ...payload
    }: {
      id: string
      model3dUrl: string
      images: OrderImage[]
      variants: Model3dVariant[]
    }) => attachIntakeModel3dApi(id, payload),
    onSuccess: (order) => {
      setModel3dTarget(null)
      afterIntakeModel3dAttached(queryClient, order)
      toast.success(`Đã cập nhật 3D — ${order.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const saveNote = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => updateProductionOrderNoteApi(id, note),
    onSuccess: () => {
      const label = noteTarget?.label ?? ''
      setNoteTarget(null)
      // Ghi chú nằm trên cùng bản ghi cho cả dòng đơn tạo lẫn lệnh SX — làm mới cả hai danh sách.
      void queryClient.invalidateQueries({ queryKey: ['production-orders'] })
      void queryClient.invalidateQueries({ queryKey: ['intake-orders'] })
      toast.success(`Đã lưu ghi chú ${label}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const rejectIntake = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      rejectIntakeOrderApi(id, { reason }),
    onSuccess: (order) => {
      setRejectTarget(null)
      afterIntakeRejected(queryClient, order)
      toast.success(`Đã từ chối đơn ${order.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const cancelIntake = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      cancelIntakeOrderApi(id, { reason }),
    onSuccess: (order) => {
      setCancelTarget(null)
      afterIntakeRejected(queryClient, order)
      void queryClient.invalidateQueries({ queryKey: ['intake-orders'] })
      void queryClient.invalidateQueries({ queryKey: ['production-orders'] })
      toast.success(`Đã huỷ đơn ${order.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const submitProductSpecs = useMutation({
    mutationFn: ({
      id,
      productWeightGram,
      produceQty,
      images,
      stoneCount3dPerPiece,
      stoneWeight3dPerPieceGram,
    }: {
      id: string
      productWeightGram: number
      produceQty?: number
      images: IntakeOrder['images']
    } & StoneSpecsPayload) =>
      submitIntakeProductSpecsApi(id, {
        productWeightGram,
        produceQty,
        images,
        stoneCount3dPerPiece,
        stoneWeight3dPerPieceGram,
      }),
    onSuccess: (order) => {
      setProductSpecsTarget(null)
      afterIntakeProductSpecsSubmitted(queryClient, order)
      toast.success(
        order.status === 'READY_FOR_PRODUCTION'
          ? `Đã cập nhật sáp — còn ${order.remainingQty ?? 0} đơn (${order.code})`
          : `${order.hasMold ? 'Đã bơm sáp' : 'Đã in sáp'} — ${order.code}`,
      )
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const updateWaxWeight = useMutation({
    mutationFn: ({ id, ...payload }: { id: string; productWeightGram: number; images: OrderImage[] }) =>
      updateIntakeWaxWeightApi(id, payload),
    onSuccess: (order) => {
      setWaxWeightTarget(null)
      afterIntakeProductSpecsSubmitted(queryClient, order)
      void queryClient.invalidateQueries({ queryKey: ['intake-orders', 'wax-images', order.id] })
      toast.success(`Đã sửa TL / ảnh sáp — ${order.code}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })
  function goCastingIssue(order: IntakeOrder) {
    const code = order.castingSlip?.code
    if (!code) return
    navigate(`/casting?issue=${encodeURIComponent(code)}`)
  }

  const requestTypeOptions = useMemo(
    () => REQUEST_TYPES.map((type) => ({ id: type, name: REQUEST_TYPE_META[type].label })),
    [],
  )

  const columns = useMemo(
    () =>
      orderColumns(
        {
          onView: (row) => {
            if (row.status === 'WAIT_FILING') setOrderViewTarget(row)
            else navigate(`/orders/${row.code}`)
          },
          onNoteEdit: setNoteTarget,
          onIntakeApprove: (row) => setApproveTarget(row),
          onIntakeApproveSkip: (row) => setApproveSkipTarget(row),
          onIntakeReject: (row) => setRejectTarget(row),
          onIntakeCancel: (row) => setCancelTarget(row),
          onIntakeUpdate: (row) => setModel3dTarget(row),
          onIntakeProductSpecs: (row) => setProductSpecsTarget(row),
          onIntakeWaxWeight: (row) => setWaxWeightTarget(row),
          onIntakeCastingSlipIssue: goCastingIssue,
          onIntakeView: (row) => setIntakeViewTarget(row),
          can: {
            approve: can(user, Permission.INTAKE_APPROVE),
            model3d: can(user, Permission.PRODUCTION_MODEL3D),
            wax: can(user, Permission.PRODUCTION_WAX),
            waxInject: canInjectWax(user),
            keeper: isIntakeWarehouseKeeper,
            cast: can(user, Permission.PRODUCTION_CAST),
            qc: can(user, Permission.PRODUCTION_QC),
          },
        },
        {
          search: (
            <ColumnHeaderSearch
              value={params.search}
              onChange={table.setSearch}
              placeholder="Tìm mã SX, mã đơn, mô tả…"
            />
          ),
          orderCode: (
            <ColumnHeaderSearch
              value={params.orderCode}
              onChange={(value) => table.setFilter({ orderCode: value })}
              placeholder="Lọc mã đơn…"
            />
          ),
          status: {
            valueId: statusFilterValue,
            options: STATUS_COLUMN_FILTER_OPTIONS,
            onChange: (id) => table.setFilter({ status: id }),
          },
          requestType: {
            valueId: params.requestType,
            options: requestTypeOptions,
            onChange: (id) => table.setFilter({ requestType: id }),
          },
          dueDate: (
            <ColumnHeaderDate
              value={params.dueDate}
              onChange={(value) => table.setFilter({ dueDate: value })}
            />
          ),
        },
        codeSortOnly,
      ),
    [
      codeSortOnly,
      isIntakeWarehouseKeeper,
      user,
      navigate,
      params.dueDate,
      params.orderCode,
      params.requestType,
      params.search,
      statusFilterValue,
      requestTypeOptions,
      table.setSearch,
      table.setFilter,
    ],
  )
  const prodPageItems = useMemo(() => {
    if (!isMergedView) return list.data?.items ?? []
    if (productionListParams === null || !list.data?.items) return []
    if (mergeSlice.prodTake <= 0) return []
    return list.data.items
  }, [isMergedView, list.data?.items, mergeSlice.prodTake, productionListParams])
  const tableRows: ProductionListRow[] = useMemo(() => {
    if (isIntakeOnlyView) {
      return (intakeStatusList.data?.items ?? []).map((row) => ({ kind: 'intake' as const, row }))
    }
    if (!isMergedView) return (list.data?.items ?? []).map((row) => ({ kind: 'order' as const, row }))
    const productionIds = new Set(prodPageItems.map((row) => row.id))
    if (codeSort) {
      return mergeCodeSortedPage({
        page: params.page,
        pageSize: params.pageSize,
        dir: codeSort.dir,
        intake: mergeIntakeItems,
        intakeKey: (row) => intakeCodeNumber(row.code),
        production: prodPageItems,
        productionKey: (row) => intakeCodeNumber(row.intakeOrderCode),
        prodStart: mergeSlice.prodStart,
      }).filter((item) => item.kind === 'order' || !productionIds.has(item.row.id))
    }
    return [
      ...mergeSlice.pendingOnPage
        .filter((row) => !productionIds.has(row.id))
        .map((row) => ({ kind: 'intake' as const, row })),
      ...prodPageItems.map((row) => ({ kind: 'order' as const, row })),
    ]
  }, [
    codeSort,
    isIntakeOnlyView,
    isMergedView,
    intakeStatusList.data?.items,
    list.data?.items,
    mergeIntakeItems,
    mergeSlice.pendingOnPage,
    mergeSlice.prodStart,
    params.page,
    params.pageSize,
    prodPageItems,
  ])
  const tableTotal = isIntakeOnlyView
    ? (intakeStatusList.data?.total ?? 0)
    : isMergedView
      ? (isCoolingView ? (intakeStatusList.data?.total ?? 0) : intakeQueueTotal) +
        (list.data?.total ?? 0)
      : (list.data?.total ?? 0)
  const columnFiltered = Boolean(
    params.status ||
      params.requestType ||
      params.search.trim() ||
      params.dueDate,
  )

  return (
    <Stack
      spacing={1.25}
      sx={{ flex: { md: 1 }, minHeight: { md: 0 }, height: { md: '100%' }, overflow: { xs: 'visible', md: 'hidden' } }}
    >
      <PageHeader
        title="Lệnh sản xuất"
        subtitle="Lên đơn, theo dõi trạng thái và in phiếu cho thợ."
        compactSubtitle
      />

      <DataTable
        columns={columns}
        rows={tableRows}
        rowKey={(row) => row.row.id}
        onRowClick={(row) =>
          row.kind === 'intake'
            ? row.row.productionOrderCode
              ? navigate(`/orders/${row.row.productionOrderCode}`)
              : setIntakeViewTarget(row.row)
            : navigate(`/orders/${row.row.code}`)
        }
        onSubRowClick={(sub) => {
          if ('intake' in sub) {
            if (sub.intake.productionOrderCode) navigate(`/orders/${sub.orderCode}`)
            else setIntakeViewTarget(sub.intake)
          } else navigate(`/tickets/${sub.code}`)
        }}
        subRows={{
          get: (row): ProductionListChild[] => {
            if (row.kind === 'intake') return []
            const tickets = row.row.subTickets.length < 2 ? [] : row.row.subTickets
            return [
              ...(statusTab ? tickets.filter((sub) => subTicketListStatus(sub) === statusTab) : tickets),
              ...(isAllView ? row.row.reworks ?? [] : []),
            ]
          },
          key: (sub) => 'intake' in sub ? sub.intake.id : sub.code,
          label: (count) => `${count} phiếu con`,
          autoExpandKey: statusTab || 'all',
        }}
        loading={
          (list.isLoading && !list.data) ||
          (isAllView && intakePipelineLists.isLoading && !intakePipelineLists.data) ||
          ((isIntakeOnlyView || isCoolingView) &&
            intakeStatusList.isLoading &&
            !intakeStatusList.data)
        }
        errorText={
          (list.error ?? intakePipelineLists.error ?? intakeStatusList.error) instanceof Error
            ? (list.error ?? intakePipelineLists.error ?? intakeStatusList.error)!.message
            : undefined
        }
        emptyText={columnFiltered ? 'Không có đơn khớp bộ lọc.' : 'Chưa có lệnh sản xuất.'}
        variant="grid"
        fixedLayout
        minWidth={1596}
        sort={codeSortOnly && !codeSort ? undefined : table.sortState}
        onSortChange={table.toggleSort}
        page={params.page}
        pageSize={params.pageSize}
        total={tableTotal}
        onPageChange={table.setPage}
        onPageSizeChange={table.setPageSize}
        rowsLabel="đơn"
        sx={{ flex: { md: 1 } }}
        toolbar={
          columnFiltered ? (
            <Button
              size="small"
              onClick={() => {
                table.setSearch('')
                table.setFilter({
                  status: '',
                  requestType: '',
                  dueDate: '',
                })
              }}
            >
              Xóa lọc
            </Button>
          ) : null
        }
      />

      <ApproveIntakeDialog
        order={approveTarget}
        saving={approveIntake.isPending}
        onClose={() => setApproveTarget(null)}
        onConfirm={(payload) => {
          if (!approveTarget) return
          void approveIntake.mutateAsync({ id: approveTarget.id, payload })
        }}
      />
      <ApproveSkipIntakeDialog
        order={approveSkipTarget}
        saving={approveSkipIntake.isPending}
        onClose={() => setApproveSkipTarget(null)}
        onConfirm={(payload) => {
          if (!approveSkipTarget) return
          void approveSkipIntake.mutateAsync({
            id: approveSkipTarget.id,
            payload,
            approving: approveSkipTarget.status === 'PENDING_APPROVAL',
          })
        }}
      />
      <OrderNoteDialog
        target={noteTarget}
        saving={saveNote.isPending}
        onClose={() => setNoteTarget(null)}
        onConfirm={(note) => {
          if (!noteTarget) return
          void saveNote.mutateAsync({ id: noteTarget.id, note })
        }}
      />
      <RejectIntakeDialog
        order={cancelTarget}
        mode="cancel"
        saving={cancelIntake.isPending}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => {
          if (!cancelTarget) return
          void cancelIntake.mutateAsync({ id: cancelTarget.id, reason: reason || undefined })
        }}
      />
      <RejectIntakeDialog
        order={rejectTarget}
        saving={rejectIntake.isPending}
        onClose={() => setRejectTarget(null)}
        onConfirm={(reason) => {
          if (!rejectTarget) return
          void rejectIntake.mutateAsync({ id: rejectTarget.id, reason: reason || undefined })
        }}
      />
      <IntakeModel3dDialog
        order={model3dTarget}
        saving={attachModel3d.isPending}
        onClose={() => setModel3dTarget(null)}
        onSave={(payload) => {
          if (!model3dTarget) return
          void attachModel3d.mutateAsync({ id: model3dTarget.id, ...payload })
        }}
      />
      <IntakeProductSpecsDialog
        order={productSpecsTarget}
        saving={submitProductSpecs.isPending}
        onClose={() => setProductSpecsTarget(null)}
        onSave={(payload) => {
          if (!productSpecsTarget) return
          void submitProductSpecs.mutateAsync({ id: productSpecsTarget.id, ...payload })
        }}
      />
      <IntakeWaxWeightDialog
        order={waxWeightTarget}
        saving={updateWaxWeight.isPending}
        onClose={() => setWaxWeightTarget(null)}
        onSave={(payload) => {
          if (!waxWeightTarget) return
          void updateWaxWeight.mutateAsync({ id: waxWeightTarget.id, ...payload })
        }}
      />
      <IntakeOrderDetailDialog
        order={intakeViewTarget}
        onClose={() => setIntakeViewTarget(null)}
      />
      <ProductionOrderViewDialog
        row={orderViewTarget}
        onClose={() => setOrderViewTarget(null)}
      />
    </Stack>
  )
}

/** Bước kế tiếp của đơn, kèm nút sửa TL / ảnh sáp, chuyển khâu và huỷ đơn khi còn làm được. */
function renderIntakeWorkflowAction(order: IntakeOrder, actions: Parameters<typeof renderIntakeWorkflowStep>[1]) {
  const step = renderIntakeWorkflowStep(order, actions)
  const canEdit = intakeCanEditWaxWeight(order) && (order.hasMold ? actions.can.wax : actions.can.model3d)
  // Khách huỷ khi đơn mới ở bước 3D / sáp (chưa lên phiếu đúc) — thủ kho / admin.
  const canCancel = actions.can.approve && intakeCanCancel(order)
  // Lỡ bấm Duyệt thường: chưa lên phiếu đúc thì vẫn chuyển khâu được — thủ kho / admin.
  const canSkip = actions.can.approve && intakeCanSkipStages(order)
  if (!canEdit && !canCancel && !canSkip) return step
  return (
    <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
      {step}
      {canEdit ? (
        <Button size="small" variant="text" onClick={() => actions.onIntakeWaxWeight(order)} sx={actionTextButtonSx}>
          Sửa TL / ảnh sáp
        </Button>
      ) : null}
      {canSkip ? (
        <Button size="small" variant="text" onClick={() => actions.onIntakeApproveSkip(order)} sx={actionTextButtonSx}>
          Chuyển khâu
        </Button>
      ) : null}
      {canCancel ? (
        <Button
          size="small"
          variant="text"
          color="error"
          onClick={() => actions.onIntakeCancel(order)}
          sx={actionTextButtonSx}
        >
          Huỷ đơn
        </Button>
      ) : null}
    </Stack>
  )
}

function renderIntakeWorkflowStep(
  order: IntakeOrder,
  actions: {
    onIntakeApprove: (row: IntakeOrder) => void
    onIntakeApproveSkip: (row: IntakeOrder) => void
    onIntakeReject: (row: IntakeOrder) => void
    onIntakeCancel: (row: IntakeOrder) => void
    onIntakeUpdate: (row: IntakeOrder) => void
    onIntakeProductSpecs: (row: IntakeOrder) => void
    onIntakeWaxWeight: (row: IntakeOrder) => void
    onIntakeCastingSlipIssue: (row: IntakeOrder) => void
    /** Quyền theo việc của người đang đăng nhập — không có quyền thì chỉ hiện "Chờ …". */
    can: { approve: boolean; model3d: boolean; wax: boolean; waxInject: boolean; keeper: boolean; cast: boolean; qc: boolean }
  },
) {
  // Chưa đến lượt người này: nói rõ đang chờ vai trò nào thay vì hiện nút bấm sẽ bị BE từ chối.
  const waiting = (role: string) => (
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ whiteSpace: 'normal', lineHeight: 1.35, display: 'block', maxWidth: 112, mx: 'auto', textAlign: 'center' }}
    >
      Chờ {role}
    </Typography>
  )
  if (order.status === 'PENDING_APPROVAL') {
    if (!actions.can.approve) return waiting('thủ kho duyệt')
    return (
      // Cùng bề rộng với các nút khác trong cột; Duyệt là thao tác chính, Từ chối chỉ là chữ như "Xem chi tiết".
      <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
        <Button size="small" variant="contained" onClick={() => actions.onIntakeApprove(order)} sx={approveButtonSx}>
          Duyệt
        </Button>
        <Button size="small" variant="outlined" onClick={() => actions.onIntakeApproveSkip(order)} sx={approveButtonSx}>
          Chuyển khâu
        </Button>
        <Button
          size="small"
          variant="text"
          color="error"
          onClick={() => actions.onIntakeReject(order)}
          sx={actionTextButtonSx}
        >
          Từ chối
        </Button>
      </Stack>
    )
  }
  if (intakeNeedsModel3d(order)) {
    if (!actions.can.model3d) return waiting('thợ 3D')
    return (
      <Button size="small" variant="outlined" onClick={() => actions.onIntakeUpdate(order)}>
        Cập nhật link 3D
      </Button>
    )
  }
  if (intakeNeedsProductSpecs(order)) {
    // Không khuôn = in sáp (thợ 3D); có khuôn = bơm sáp (thợ sáp hoặc thợ đúc).
    if (order.hasMold ? !actions.can.waxInject : !actions.can.model3d) {
      return waiting(order.hasMold ? 'thợ sáp / thợ đúc' : 'thợ 3D')
    }
    return (
      <Button
        size="small"
        variant="outlined"
        onClick={() => actions.onIntakeProductSpecs(order)}
        sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5 }}
      >
        <Typography
          variant="caption"
          component="span"
          sx={{ whiteSpace: 'normal', lineHeight: 1.35, display: 'block', textAlign: 'center' }}
        >
          {(order.waxReleasedQty ?? 0) > 0
            ? order.hasMold
              ? 'Cập nhật số liệu bơm sáp bổ sung'
              : 'Cập nhật số liệu sáp bổ sung'
            : order.hasMold
              ? 'Cập nhật số liệu bơm sáp'
              : 'Cập nhật số liệu sáp'}
        </Typography>
      </Button>
    )
  }
  if (intakeNeedsCastingTreeSpecs(order)) {
    if (!actions.can.wax) return waiting('thợ sáp')
    const castingReady = order.requestType === 'BULK' && (order.waxReleasedQty ?? 0) > 0
    return (
      <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
        <Button
          size="small"
          variant="outlined"
          component={RouterLink}
          to="/wax-tree"
          sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
        >
          {(order.waxReleasedQty ?? 0) > 0 ? 'Cấy cây thông bổ sung' : 'Vào mục “Cấy cây thông”'}
        </Button>
        {castingReady ? (
          <Button
            size="small"
            variant="contained"
            component={RouterLink}
            to="/casting"
            sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
          >
            Vào mục “Lệnh đúc”
          </Button>
        ) : null}
      </Stack>
    )
  }
  if (
    order.status === 'READY_FOR_PRODUCTION' &&
    order.requestType === 'BULK' &&
    (order.remainingQty ?? order.qty) === 0
  ) {
    return (
      <Button
        size="small"
        variant="outlined"
        component={RouterLink}
        to="/wax-tree"
        sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
      >
        Vào mục “Cấy cây thông”
      </Button>
    )
  }
  if (order.status === 'WAX_PRINTED' && (order.remainingQty ?? order.qty) === 0) {
    return (
      <Button
        size="small"
        variant="outlined"
        component={RouterLink}
        to="/casting"
        sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
      >
        Xem Lệnh đúc
      </Button>
    )
  }
  if (intakeNeedsCastingSlip(order) && order.castingSlip) {
    // Đã lên + in phiếu — chuyển sang màn Lệnh đúc và mở form cấp vật tư.
    if (!actions.can.keeper) return waiting('thủ kho cấp vật tư')
    return (
      <Button
        size="small"
        variant="outlined"
        onClick={() => actions.onIntakeCastingSlipIssue(order)}
        sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
      >
        Phiếu {order.castingSlip.code} · chờ cấp vật tư
      </Button>
    )
  }
  if (intakeNeedsCastingSlip(order)) {
    if (!actions.can.keeper) return waiting('thủ kho lên phiếu đúc')
    return (
      <Button
        size="small"
        variant="contained"
        component={RouterLink}
        to={`/casting?new=${order.id}`}
        sx={{
          minWidth: 0,
          maxWidth: '100%',
          width: 112,
          px: 0.75,
          py: 0.5,
          whiteSpace: 'normal',
          lineHeight: 1.35,
        }}
      >
        Vào mục “Lệnh đúc”
      </Button>
    )
  }
  if (
    order.status === 'WAIT_CASTING' ||
    order.status === 'CASTING' ||
    order.status === 'CAST_PENDING_CONFIRMATION'
  ) {
    if (!actions.can.cast && !actions.can.keeper) return waiting('thợ đúc')
    return (
      <Button
        size="small"
        variant="outlined"
        component={RouterLink}
        to="/casting"
        sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
      >
        Xem Lệnh đúc
      </Button>
    )
  }
  if (order.status === 'CAST_DONE') {
    if (!actions.can.keeper) return waiting('thủ kho cắt cây thông')
    return (
      <Button
        size="small"
        variant="contained"
        component={RouterLink}
        to="/casting-cuts"
        sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
      >
        Vào mục “Cắt cây thông” cập nhật số liệu
      </Button>
    )
  }
  if (order.status === 'WAIT_COOLING') {
    if (order.productionOrderCode) {
      return (
        <Button
          size="small"
          variant="outlined"
          component={RouterLink}
          to={`/orders/${order.productionOrderCode}`}
          sx={{ minWidth: 0, maxWidth: '100%', width: 112, px: 0.75, py: 0.5, whiteSpace: 'normal', lineHeight: 1.35 }}
        >
          Xem lệnh SX
        </Button>
      )
    }
    return (
      <Typography variant="caption" color="text.secondary">
        Chờ nguội
      </Typography>
    )
  }
  return (
    <Typography variant="caption" color="text.secondary">
      —
    </Typography>
  )
}

function orderColumns(
  actions: {
    onView: (row: ProductionOrderRow) => void
    onNoteEdit: (target: OrderNoteTarget) => void
    onIntakeApprove: (row: IntakeOrder) => void
    onIntakeApproveSkip: (row: IntakeOrder) => void
    onIntakeReject: (row: IntakeOrder) => void
    onIntakeCancel: (row: IntakeOrder) => void
    onIntakeUpdate: (row: IntakeOrder) => void
    onIntakeProductSpecs: (row: IntakeOrder) => void
    onIntakeWaxWeight: (row: IntakeOrder) => void
    onIntakeCastingSlipIssue: (row: IntakeOrder) => void
    onIntakeView: (row: IntakeOrder) => void
    can: { approve: boolean; model3d: boolean; wax: boolean; waxInject: boolean; keeper: boolean; cast: boolean; qc: boolean }
  },
  filters: {
    search: ReactNode
    orderCode: ReactNode
    status: {
      valueId: string
      options: Array<{ id: string; name: string }>
      onChange: (id: string) => void
    }
    requestType: {
      valueId: string
      options: Array<{ id: string; name: string }>
      onChange: (id: string) => void
    }
    dueDate: ReactNode
  },
  /** Bảng có đơn tạo: chỉ cột Mã đơn hàng bấm sắp xếp được. */
  codeSortOnly: boolean,
): Column<ProductionListRow, ProductionListChild>[] {
  const columns: Column<ProductionListRow, SubTicketSummary>[] = [
    {
      key: 'sxCode',
      header: 'Mã SX',
      width: 104,
      card: 'title',
      cellSx: { fontWeight: 700 },
      filter: filters.search,
      render: (row) => {
        if (row.kind === 'intake') {
          const productionCode = row.row.productionOrderCode
          if (row.row.status === 'WAIT_COOLING' && productionCode) {
            return (
              <Link
                component={RouterLink}
                to={`/orders/${productionCode}`}
                underline="hover"
                color="inherit"
                sx={{ fontWeight: 700 }}
                onClick={(event) => event.stopPropagation()}
              >
                {row.row.sxCode}
              </Link>
            )
          }
          return row.row.sxCode
        }
        const order = row.row
        const displayCode = order.intakeSxCode || order.code
        const childCount = (order.subTickets.length > 1 ? order.subTickets.length : 0) + (order.reworks?.length ?? 0)
        const body = childCount > 0 ? (
          <>
            {displayCode}
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
              {childCount} phiếu con
            </Typography>
          </>
        ) : (
          displayCode
        )
        return (
          <Link
            component={RouterLink}
            to={`/orders/${order.code}`}
            underline="hover"
            color="inherit"
            sx={{ fontWeight: 700 }}
            onClick={(event) => event.stopPropagation()}
          >
            {body}
          </Link>
        )
      },
      renderSub: (sub) => (
        <>
          <Link
            component={RouterLink}
            to={`/tickets/${sub.code}`}
            underline="none"
            color="inherit"
            sx={{ fontWeight: 600 }}
          >
            {sub.code}
          </Link>
          {sub.workerName ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>
              thợ {sub.workerName}
            </Typography>
          ) : null}
        </>
      ),
    },
    {
      key: 'code',
      header: 'Mã đơn hàng',
      width: 104,
      sortable: true,
      cellSx: { fontWeight: 600 },
      filter: filters.orderCode,
      // Đơn lên thẳng (không qua Tạo đơn) chưa có mã DH.
      render: (row) =>
        row.kind === 'intake' ? row.row.code : row.row.intakeOrderCode?.trim() || '—',
    },
    {
      key: 'detailImages',
      header: 'Ảnh chi tiết',
      width: 120,
      render: (row) =>
        row.kind === 'intake' ? (
          <IntakeImageThumbs
            label="Ảnh chi tiết"
            images={intakeDetailImages(row.row.images)}
          />
        ) : (
          '—'
        ),
    },
    {
      key: 'createdAt',
      header: 'Ngày tạo',
      width: 136,
      sortable: true,
      card: 'meta',
      render: (row) => formatDateTime(row.row.createdAt),
      renderSub: (sub) => formatDateTime(sub.createdAt),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: 220,
      sortable: true,
      card: 'meta',
      filter: <ColumnHeaderFilter {...filters.status} />,
      render: (row) =>
        row.kind === 'intake' ? (
          <IntakeStatusChip status={row.row.status} />
        ) : (
          <OrderStatus row={row.row} />
        ),
      renderSub: (sub) => <SubTicketStatus sub={sub} />,
    },
    {
      key: 'productName',
      header: 'Tên sản phẩm',
      width: 180,
      ellipsis: true,
      render: (row) => row.row.productName?.trim() || '—',
    },
    {
      key: 'requestType',
      header: 'Yêu cầu làm hàng',
      width: 148,
      filter: <ColumnHeaderFilter {...filters.requestType} />,
      render: (row) => <RequestTypeChip type={row.row.requestType} />,
    },
    {
      key: 'qty',
      header: 'SL cần làm',
      width: 128,
      numeric: true,
      sortable: true,
      render: (row) => {
        if (row.kind !== 'intake') {
          return `${row.row.qty}${row.row.qtyUnit ? ` ${row.row.qtyUnit}` : ''}`
        }
        const released = row.row.waxReleasedQty ?? 0
        return (
          <Stack spacing={0} sx={{ alignItems: 'flex-end', lineHeight: 1.25 }}>
            <span>{row.row.qty}</span>
            {released > 0 ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                {row.row.status === 'READY_FOR_PRODUCTION'
                  ? `${row.row.hasMold ? 'Đã bơm sáp' : 'Đã in sáp'} ${released} sp`
                  : `Đang đúc ${released} sp`}
              </Typography>
            ) : null}
          </Stack>
        )
      },
      renderSub: (sub, row) => {
        if (row.kind === 'intake') return null
        const order = row.row
        return (
          <>
            {sub.qty}
            {order.qtyUnit ? ` ${order.qtyUnit}` : ''}
          </>
        )
      },
    },
    {
      key: 'returnedQty',
      header: 'Đã trả',
      width: 68,
      numeric: true,
      render: (row) => (row.kind === 'intake' ? '—' : row.row.returnedQty),
    },
    {
      key: 'trackingCode',
      header: 'Mã sản phẩm',
      width: 96,
      ellipsis: true,
      render: (row) => row.row.trackingCode?.trim() || '—',
    },
    {
      key: 'customerCode',
      header: 'Mã khách hàng',
      width: 110,
      ellipsis: true,
      render: (row) => row.row.customerCode?.trim() || '—',
    },
    {
      key: 'customerName',
      header: 'Khách hàng',
      width: 110,
      ellipsis: true,
      render: (row) => row.row.customerName?.trim() || '—',
    },
    {
      key: 'closedBy',
      header: 'Người chốt',
      width: 120,
      ellipsis: true,
      sortable: true,
      render: (row) => (row.kind === 'intake' ? row.row.placedBy : row.row.closedBy),
    },
    {
      key: 'description',
      header: 'Yêu cầu khác',
      width: 260,
      ellipsis: true,
      render: (row) => row.row.description || '—',
      renderSub: (sub) => sub.note,
    },
    {
      key: 'note',
      header: 'Ghi chú',
      width: 200,
      card: 'meta',
      render: (row) => {
        const note = row.row.note?.trim() || null
        const label = row.kind === 'intake' ? row.row.sxCode : row.row.intakeSxCode || row.row.code
        return (
          <Stack direction="row" spacing={0.5} sx={{ minWidth: 0, alignItems: 'center' }}>
            <Typography
              variant="body2"
              color={note ? 'text.primary' : 'text.secondary'}
              title={note ?? undefined}
              sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {note ?? '—'}
            </Typography>
            <Tooltip title={note ? 'Sửa ghi chú' : 'Thêm ghi chú'}>
              <IconButton
                size="small"
                aria-label="Sửa ghi chú"
                onClick={(event) => {
                  event.stopPropagation()
                  actions.onNoteEdit({ id: row.row.id, label, note })
                }}
              >
                <EditNoteOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        )
      },
    },
    {
      key: 'stageImages',
      header: 'Ảnh công đoạn',
      width: 120,
      render: (row) => {
        if (row.kind !== 'intake') return '—'
        const stage = intakeProductionStageColumn(row.row)
        return (
          <IntakeImageThumbs label={stage.label} images={stage.images} />
        )
      },
    },
    {
      key: 'dueDate',
      header: 'Ngày cần trả',
      width: 156,
      filter: filters.dueDate,
      render: (row) =>
        row.kind === 'intake' ? (
          formatStockedDate(row.row.dueDate)
        ) : (
          <DeadlineCell row={row.row} />
        ),
    },
    {
      key: 'actions',
      header: 'Hành động',
      width: 152,
      align: 'center',
      card: 'actions',
      cellSx: { overflow: 'visible' },
      render: (row) => (
        <Box onClick={(event) => event.stopPropagation()}>
          {row.kind === 'intake' ? (
            <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
              {renderIntakeWorkflowAction(row.row, actions)}
              <Button
                size="small"
                variant="text"
                onClick={() => actions.onIntakeView(row.row)}
                sx={actionTextButtonSx}
              >
                Xem chi tiết
              </Button>
            </Stack>
          ) : (
            <Button
              size="small"
              variant="text"
              onClick={() => actions.onView(row.row)}
              sx={actionTextButtonSx}
            >
              Xem chi tiết
            </Button>
          )}
        </Box>
      ),
      renderSub: (sub) => (
        <Button
          size="small"
          variant="text"
          component={RouterLink}
          to={`/tickets/${sub.code}`}
          sx={actionTextButtonSx}
        >
          Xem chi tiết
        </Button>
      ),
    },
  ]
  return columns.map((column) => ({
    ...column,
    sortable: column.sortable && (!codeSortOnly || column.key === 'code'),
    renderSub: (sub: ProductionListChild, parent: ProductionListRow) => {
      if (!('intake' in sub)) return column.renderSub?.(sub, parent)
      const intake = sub.intake
      const production = Boolean(intake.productionOrderCode)
      const open = () => actions.onIntakeView(intake)
      switch (column.key) {
        case 'sxCode':
          return <Stack>
            {production ? (
              <Link component={RouterLink} to={`/orders/${sub.orderCode}`} sx={{ fontWeight: 600 }}>{sub.orderCode}</Link>
            ) : <Button size="small" onClick={open}>{sub.orderCode}</Button>}
            <Typography variant="caption">
              Bù cho {sub.reworkOfCode && sub.reworkOfCode !== parent.row.code ? sub.reworkOfCode : intake.code}
            </Typography>
          </Stack>
        case 'code': return intake.code
        case 'createdAt': return formatDateTime(intake.createdAt)
        case 'status': return production
          ? <StatusChip status={sub.productionStatus} />
          : <IntakeStatusChip status={intake.status} />
        case 'qty': return intake.qty
        case 'description': return intake.description
        case 'actions':
          return <Stack spacing={0.5} onClick={(event) => event.stopPropagation()}>
            {!production ? renderIntakeWorkflowAction(intake, actions) : null}
            {production ? (
              <Button size="small" component={RouterLink} to={`/orders/${sub.orderCode}`}>Xem phiếu bù</Button>
            ) : <Button size="small" onClick={open}>Xem phiếu bù</Button>}
          </Stack>
        default: return null
      }
    },
  }))
}

function sliceMergedPage(
  page: number,
  pageSize: number,
  pendingItems: IntakeOrder[],
  pendingTotal: number,
): { pendingOnPage: IntakeOrder[]; prodStart: number; prodTake: number } {
  const slotStart = (page - 1) * pageSize
  const slotEnd = page * pageSize
  const pendingStart = Math.min(slotStart, pendingTotal)
  const pendingEnd = Math.min(slotEnd, pendingTotal)
  const pendingOnPage = pendingItems.slice(pendingStart, pendingEnd)
  const prodTake = pageSize - pendingOnPage.length
  const prodStart = Math.max(0, slotStart - pendingTotal)
  return { pendingOnPage, prodStart, prodTake }
}

/** Danh sách chỉ hiện trạng thái sản xuất; các bước thao tác nằm trong chi tiết lệnh. */
function SubTicketStatus({ sub, platingSkipped }: { sub: SubTicketSummary; platingSkipped?: boolean }) {
  return <StatusChip status={subTicketListStatus(sub)} platingSkipped={platingSkipped} />
}

function OrderStatus({ row }: { row: ProductionOrderRow }) {
  if (row.subTickets.length === 1) return <SubTicketStatus sub={row.subTickets[0]} platingSkipped={row.platingSkipped} />
  if (row.subTickets.length > 1) {
    const counts = new Map<ProductionStatus, number>()
    for (const ticket of row.subTickets) {
      const status = subTicketListStatus(ticket)
      counts.set(status, (counts.get(status) ?? 0) + 1)
    }
    if (counts.size) {
      return (
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
          {[...counts.entries()].map(([status, count]) => (
            <StatusChip
              key={status}
              status={status}
              label={`${productionStatusLabel(status, row.platingSkipped)} · ${count}`}
            />
          ))}
        </Stack>
      )
    }
  }
  return <StatusChip status={row.status} platingSkipped={row.platingSkipped} />
}

function subTicketListStatus(sub: SubTicketSummary): ProductionStatus {
  // Phiếu đạt: U Đã xi xong / V Sản xuất xong do BE tính theo kho thành phẩm.
  if (sub.state === 'FINISH') return sub.status === 'FINISHING' ? 'FINISHING' : 'PLATED'
  if (sub.state === 'DEFECT') return 'DEFECT'
  return sub.status
}

const DEADLINE_TONE = {
  overdue: { bg: '#fdecea', fg: '#b3261e', border: '#ef9a9a' },
  today: { bg: '#ffebee', fg: '#b71c1c', border: '#e57373' },
  soon: { bg: '#fff4d6', fg: '#8a6100', border: '#f0c36d' },
} as const

function DeadlineCell({ row }: { row: ProductionOrderRow }) {
  const warning = deadlineWarning(row.dueDate, row.status)
  if (!row.dueDate) return '—'
  const tone = warning ? DEADLINE_TONE[warning.tone] : null
  return (
    <Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
      <Typography variant="body2" sx={{ fontWeight: warning ? 700 : 400, color: tone?.fg }}>
        {formatStockedDate(row.dueDate)}
      </Typography>
      {warning && tone ? (
        <Chip
          size="small"
          label={warning.label}
          sx={{
            height: 22,
            bgcolor: tone.bg,
            color: tone.fg,
            border: '1px solid',
            borderColor: tone.border,
            fontWeight: 700,
            '& .MuiChip-label': { px: 0.75 },
          }}
        />
      ) : null}
    </Stack>
  )
}
