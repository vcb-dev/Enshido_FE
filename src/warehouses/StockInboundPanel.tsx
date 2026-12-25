import { useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Box, Button, Dialog, Paper, Stack, Autocomplete, TextField } from '@mui/material'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFieldArray, useWatch, Controller } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import type { Control, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import {
  createWarehouseInboundApi,
  formatMoney,
  formatQty,
  formatQtyOrDash,
  formatCt,
  ctToGram,
  gramToCt,
  isStoneMaterial,
  isWeightUnit,
  formatInboundDateTime,
  getInventoryLookupsApi,
  getWarehouseInboundsApi,
  getWarehouseStockApi,
  moneyDigitsFromApi,
  qtyFromApi,
  updateWarehouseInboundApi,
  type CreateInboundPayload,
  type InboundResponse,
  type InboundRow,
  type LookupItem,
  type StockRow,
} from '../api/inventory'
import { listCatalogsApi } from '../api/catalogs'
import { getLocationsApi } from '../api/locations'
import {
  ColumnHeaderFilter,
  ColumnHeaderSearch,
  CrudDialogShell,
  DataTable,
  FormMoneyField,
  FormQtyField,
  FormRow,
  FormSearchSelect,
  FormTextField,
  RowActions,
  TextInput,
} from '../components/ui'
import { useIsMobile } from '../hooks/useBreakpoint'
import { useCrudDialog } from '../hooks/useCrudDialog'
import { isTempId, newTempId, registerTempId, rejectTempId, resolveRowId, resolveTempId } from '../hooks/pendingRowId'
import { useOperatorName } from '../hooks/useOperatorName'
import { paginate, sortRows, useTableParams } from '../hooks/useTableParams'
import { InboundView } from './MovementView'
import { LineActions } from './LineActions'
import { MaterialField } from './MaterialField'
import { lineIsStone, matchStockMaterial, type StockMaterialOption } from './MaterialNameField'
import type { SearchSelectOption } from './SearchSelect'
import { catalogColumnsAfterAmount, catalogColumnsBeforeName } from './catalogMoveColumns'
import { CONSUMABLE_CATEGORIES, consumableCategoryIdOf, stockProfile, unitsForProfile, withFallback } from './catalog'
import {
  CATALOG_FILTER_DEFAULTS,
  hasActiveCatalogFilters,
  headerTotal,
  matchesCatalogFilters,
  replaceMoveId,
  sumMoveTotals,
  uniqueFilterOptions,
  upsertMoveList,
} from './stockFilters'
import { inPeriod, useWarehousePeriod, vnDayOf } from './warehousePeriod'
import { useCatalogFilterOptions } from './useCatalogFilterOptions'
import { BTP_WAREHOUSE_CODE } from '../orders/btpStock'

/** Cột STT do DataTable tự chèn khi `showIndex`. */
const INDEX_COL_WIDTH = 44
/** Chỗ tối thiểu cho cột tên NVL — tên đá dài tới ~50 ký tự nên cần rộng hơn các cột khác. */
const NAME_COL_MIN_WIDTH = 460

export function StockInboundPanel({ warehouseCode }: { warehouseCode: string }) {
  const profile = stockProfile(warehouseCode)
  const inboundProfile = useMemo(() => {
    const hidden = { showLocation: false }
    if (warehouseCode === 'nvl-chinh') {
      return {
        ...profile,
        ...hidden,
        showShapeColor: false,
        showType: false,
        showNvlCategory: false,
      }
    }
    if (warehouseCode === 'btp-cho-vao-da') {
      return {
        ...profile,
        ...hidden,
        showBtpCategory: false,
        showBodyMetal: false,
        showProductKind: false,
      }
    }
    if (warehouseCode === 'nvl-tieu-hao') {
      return { ...profile, ...hidden, showType: false }
    }
    return { ...profile, ...hidden }
  }, [profile, warehouseCode])
  const showUnit = false
  const operatorName = useOperatorName()
  const queryClient = useQueryClient()
  const dialog = useCrudDialog<InboundRow>()
  // Tách sẵn các callback ổn định để useMemo cột không chạy lại mỗi render.
  const { openView, openEdit, openCreate } = dialog
  // Bấm "Nhập tồn BTP" ở tab Tồn sang đây thì mở sẵn form; xoá state để tải lại / quay lại không mở nữa.
  const location = useLocation()
  const navigate = useNavigate()
  const openFormRequested = Boolean((location.state as { openInboundForm?: boolean } | null)?.openInboundForm)
  useEffect(() => {
    if (!openFormRequested) return
    openCreate()
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [openFormRequested, openCreate, navigate, location.pathname, location.search])
  const table = useTableParams({
    pageSize: 8,
    filters: { ...CATALOG_FILTER_DEFAULTS, supplierId: '', enteredBy: '', unit: '', color: '' },
  })
  const { params } = table
  const catalogFilterParams = useMemo(() => {
    if (warehouseCode === 'nvl-chinh') {
      return { ...params, shape: '', stone: '', kind: '', color: '', location: '' }
    }
    if (warehouseCode === 'btp-cho-vao-da') {
      return { ...params, location: '', kind: '', bodyMetal: '', productKind: '' }
    }
    if (warehouseCode === 'nvl-tieu-hao') {
      return { ...params, location: '', stone: '' }
    }
    return { ...params, location: '' }
  }, [params, warehouseCode])

  const inbounds = useQuery({
    queryKey: ['warehouse-inbounds', warehouseCode],
    queryFn: () => getWarehouseInboundsApi(warehouseCode),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })
  const lookups = useQuery({
    queryKey: ['inventory-lookups'],
    queryFn: getInventoryLookupsApi,
    staleTime: 30 * 60_000,
  })
  const btpCatalogs = useQuery({
    queryKey: ['catalogs', 'OTHER'],
    queryFn: () => listCatalogsApi('OTHER'),
    enabled: profile.showBtpCategory || profile.showBodyMetal || profile.showProductKind,
    staleTime: 5 * 60_000,
  })
  const stock = useQuery({
    queryKey: ['warehouse-stock', warehouseCode],
    queryFn: () => getWarehouseStockApi(warehouseCode),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    enabled: dialog.open,
  })
  const locationSlots = useQuery({
    queryKey: ['warehouse-locations', warehouseCode],
    queryFn: () => getLocationsApi(warehouseCode),
    staleTime: 60_000,
    enabled: profile.showLocation,
  })

  // Kho dụng cụ chỉ chọn cái / bộ — lọc ngay nguồn đơn vị nên dòng mới mặc định đơn vị đầu danh sách.
  const units = useMemo(() => unitsForProfile(profile, lookups.data?.units ?? []), [profile, lookups.data?.units])
  const suppliers = useMemo(() => lookups.data?.suppliers ?? [], [lookups.data?.suppliers])
  const materials: StockMaterialOption[] = useMemo(
    () =>
      (stock.data?.items ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        unitId: item.unitId,
        unit: item.unit,
        metalKind: item.metalKind,
        locationCode: item.locationCode,
        otherClassId: consumableCategoryIdOf(
          item,
          lookups.data?.consumableCategories,
          lookups.data?.materialTypes,
        ) || item.otherClassId,
      })),
    [stock.data?.items, lookups.data?.consumableCategories, lookups.data?.materialTypes],
  )
  const stockById = useMemo(() => {
    const map = new Map<string, StockRow>()
    for (const item of stock.data?.items ?? []) map.set(item.id, item)
    return map
  }, [stock.data?.items])

  const period = useWarehousePeriod()
  const items = useMemo(() => inbounds.data?.items ?? [], [inbounds.data?.items])
  const stockItems = useMemo(() => stock.data?.items ?? [], [stock.data?.items])
  const catalogFilters = useCatalogFilterOptions(profile, lookups.data, btpCatalogs.data, stockItems)

  const supplierOptions = useMemo(
    () => suppliers.map((item) => ({ id: item.id, name: item.name })),
    [suppliers],
  )
  const enteredByOptions = useMemo(
    () => uniqueFilterOptions(items.map((row) => row.enteredBy)),
    [items],
  )
  const unitOptions = useMemo(() => uniqueFilterOptions(items.map((row) => row.unit)), [items])
  const locationOptions = useMemo(() => {
    const names = new Set<string>()
    for (const slot of locationSlots.data?.items ?? []) names.add(slot.code)
    for (const row of stock.data?.items ?? []) {
      const loc = row.locationCode?.trim()
      if (loc) names.add(loc)
    }
    return [...names]
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((name) => ({ id: name, name }))
  }, [locationSlots.data?.items, stock.data?.items])

  // Kho BTP chỉ còn BTP S925 / S999 — bỏ cột tên, ghi chú rộng đứng cạnh mã (giống tab Xuất).
  const isBtp = warehouseCode === BTP_WAREHOUSE_CODE
  const rows = useMemo(() => {
    const nameQuery = params.search.trim().toLocaleLowerCase('vi')
    return items.filter((row) => {
      if (!inPeriod(vnDayOf(row.receivedAt), period)) return false
      const catalog = row.materialId ? stockById.get(row.materialId) : undefined
      // Kho BTP: ô tìm nằm trên cột Ghi chú, tìm theo ghi chú.
      const searchText = isBtp ? (row.note ?? '') : row.name
      if (nameQuery && !searchText.toLocaleLowerCase('vi').includes(nameQuery)) return false
      if (showUnit && params.unit && row.unit !== params.unit && row.unitId !== params.unit) return false
      if (
        inboundProfile.showShapeColor &&
        params.color &&
        catalog?.colorId !== params.color &&
        catalog?.color !== params.color
      ) {
        return false
      }
      if (!matchesCatalogFilters(catalog, catalogFilterParams, inboundProfile)) return false
      if (params.supplierId && row.supplierId !== params.supplierId) return false
      if (params.enteredBy && (row.enteredBy ?? '').trim() !== params.enteredBy) return false
      return true
    })
  }, [catalogFilterParams, isBtp, items, params, inboundProfile, showUnit, stockById, period])

  const pageCount = Math.max(1, Math.ceil(rows.length / params.pageSize))
  const page = Math.min(params.page, pageCount)
  const indexOffset = (page - 1) * params.pageSize
  const filtering =
    Boolean(
      params.search.trim() ||
        params.supplierId ||
        params.enteredBy ||
        (showUnit && params.unit) ||
        (inboundProfile.showShapeColor && params.color),
    ) || hasActiveCatalogFilters(catalogFilterParams)
  // Luôn lọc theo kỳ nên tổng cộng từ các dòng đang hiện.
  const totals = sumMoveTotals(rows)

  const inboundKey = ['warehouse-inbounds', warehouseCode] as const

  const save = useMutation({
    mutationFn: async ({ id, payload }: { id?: string; payload: CreateInboundPayload }) =>
      id
        ? updateWarehouseInboundApi(warehouseCode, await resolveRowId(id), payload)
        : createWarehouseInboundApi(warehouseCode, payload),
    onMutate: (input) => {
      dialog.close()
      toast.success(
        input.id ? `Đã cập nhật ${profile.noun} nhập kho` : `Đã thêm ${profile.noun}`,
      )
      void queryClient.cancelQueries({ queryKey: inboundKey })
      const previous = queryClient.getQueryData<InboundResponse>(inboundKey)
      const tempId = input.id ?? newTempId()
      if (!input.id) registerTempId(tempId)
      const optimistic = inboundOptimisticRow(input.payload, {
        id: tempId,
        stt: input.id
          ? (previous?.items.find((item) => item.id === input.id)?.stt ?? 0)
          : (previous?.items.length ?? 0) + 1,
        enteredBy: operatorName,
        unit:
          input.payload.unitName ||
          units.find((unit) => unit.id === input.payload.unitId)?.name ||
          '',
        supplierName:
          suppliers.find((item) => item.id === input.payload.supplierId)?.name ?? null,
      })
      queryClient.setQueryData(inboundKey, (current: InboundResponse | undefined) =>
        upsertMoveList(current, optimistic, Boolean(input.id)),
      )
      if (!input.id) table.setPage(Math.ceil((rows.length + 1) / params.pageSize))
      return { previous, tempId }
    },
    onSuccess: (row, _input, ctx) => {
      if (ctx?.tempId && isTempId(ctx.tempId)) resolveTempId(ctx.tempId, row.id)
      queryClient.setQueryData(inboundKey, (current: InboundResponse | undefined) =>
        replaceMoveId(current, ctx?.tempId ?? row.id, row),
      )
      void queryClient.invalidateQueries({ queryKey: ['warehouse-stock', warehouseCode] })
    },
    onError: (error: Error, _input, ctx) => {
      if (ctx?.tempId && isTempId(ctx.tempId)) rejectTempId(ctx.tempId, error)
      if (ctx?.previous) queryClient.setQueryData(inboundKey, ctx.previous)
      toast.error(error.message)
    },
  })
  const saveMany = useMutation({
    mutationFn: async (payloads: CreateInboundPayload[]) => {
      const rows: InboundRow[] = []
      for (const payload of payloads) {
        rows.push(await createWarehouseInboundApi(warehouseCode, payload))
      }
      return rows
    },
    onSuccess: (rows) => {
      toast.success(`Đã thêm ${rows.length} ${profile.noun}`)
      void queryClient.invalidateQueries({ queryKey: inboundKey })
      void queryClient.invalidateQueries({ queryKey: ['warehouse-stock', warehouseCode] })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const columns = useMemo(() => {
    const stockOf = (row: InboundRow) =>
      row.materialId ? stockById.get(row.materialId) : undefined
    const noteColumn = {
      key: 'note',
      header: 'Ghi chú',
      width: 120,
      ellipsis: true,
      render: (row: InboundRow) => row.note ?? '—',
    }
    // Kho BTP: tên luôn là "BTP S925" nên bỏ cột tên; ghi chú (phôi / BTP đã nguội… của đơn nào)
    // đứng cạnh mã, rộng và xuống dòng, kèm ô tìm.
    const wideNoteColumn = {
      ...noteColumn,
      card: 'title' as const,
      width: 460,
      ellipsis: false,
      cellSx: { whiteSpace: 'normal', wordBreak: 'break-word' } as const,
      filter: <ColumnHeaderSearch value={params.search} onChange={table.setSearch} placeholder="Tìm ghi chú…" />,
    }
    return [
      {
        key: 'receivedAt',
        card: 'meta' as const,
        header: 'Ngày nhập',
        width: 158,
        sortable: true,
        render: (row: InboundRow) => formatInboundDateTime(row.receivedAt),
      },
      ...catalogColumnsBeforeName(inboundProfile, stockOf, (row) => row.sku ?? stockOf(row)?.sku, {
        location: inboundProfile.showLocation
          ? { valueId: params.location, options: locationOptions, onChange: (id) => table.setFilter({ location: id }) }
          : undefined,
        shape: inboundProfile.showShapeColor
          ? { valueId: params.shape, options: catalogFilters.shapeOptions, onChange: (id) => table.setFilter({ shape: id }) }
          : undefined,
        color: inboundProfile.showShapeColor
          ? { valueId: params.color, options: catalogFilters.colorOptions, onChange: (id) => table.setFilter({ color: id }) }
          : undefined,
      }),
      ...(isBtp
        ? [wideNoteColumn]
        : [
            {
              key: 'name',
              card: 'title' as const,
              header: profile.nameLabel,
              // Tên đá dài hơn bề ngang cột nên cho xuống dòng, cắt bớt thì không đọc được đủ tên.
              cellSx: { whiteSpace: 'normal', wordBreak: 'break-word' } as const,
              sortable: true,
              filter: <ColumnHeaderSearch value={params.search} onChange={table.setSearch} />,
            },
          ]),
      ...(showUnit
        ? [
            {
              key: 'unit',
              header: 'Đơn vị tính',
              width: 88,
              filter: (
                <ColumnHeaderFilter
                  valueId={params.unit}
                  options={unitOptions}
                  onChange={(id) => table.setFilter({ unit: id })}
                />
              ),
            },
          ]
        : []),
      {
        key: 'qty',
        header: headerTotal('Số lượng', totals?.qty, formatQty),
        width: 120,
        numeric: true,
        sortable: true,
        // Mã gram / ct không ghi Số lượng (null) — chỉ có TL.
        render: (row: InboundRow) => formatQtyOrDash(row.qty, row.gramQty),
      },
      ...(warehouseCode === 'nvl-chinh' || profile.showGramQty
        ? [
            {
              key: 'gramQty',
              header: 'TL',
              width: 110,
              numeric: true,
              render: (row: InboundRow) =>
                !row.gramQty
                  ? '—'
                  : isStoneMaterial({ unit: row.unit, metalKind: stockOf(row)?.metalKind })
                    ? formatCt(row.gramQty)
                    : `${formatQty(row.gramQty)} g`,
            },
          ]
        : []),
      {
        key: 'unitPrice',
        header: 'Đơn giá',
        width: 108,
        numeric: true,
        sortable: true,
        render: (row: InboundRow) =>
          formatMoney(Number(row.unitPrice) ? row.unitPrice : row.stockUnitPrice),
      },
      {
        key: 'amount',
        header: headerTotal('Thành tiền', totals?.amount, formatMoney),
        width: 130,
        numeric: true,
        sortable: true,
        cellSx: { fontWeight: 700 },
        render: (row: InboundRow) => formatMoney(row.amount),
      },
      ...catalogColumnsAfterAmount(inboundProfile, stockOf, {
        kind:
          inboundProfile.showNvlCategory || inboundProfile.showBtpCategory
            ? { valueId: params.kind, options: catalogFilters.kindFilterOptions, onChange: (id) => table.setFilter({ kind: id }) }
            : undefined,
        type: inboundProfile.showType
          ? { valueId: params.stone, options: catalogFilters.typeFilterOptions, onChange: (id) => table.setFilter({ stone: id }) }
          : undefined,
        bodyMetal: inboundProfile.showBodyMetal
          ? {
              valueId: params.bodyMetal,
              options: catalogFilters.bodyMetalOptions,
              onChange: (id) => table.setFilter({ bodyMetal: id }),
            }
          : undefined,
        productKind: inboundProfile.showProductKind
          ? {
              valueId: params.productKind,
              options: catalogFilters.productKindOptions,
              onChange: (id) => table.setFilter({ productKind: id }),
            }
          : undefined,
      }),
      ...(isBtp ? [] : [noteColumn]),
      {
        key: 'enteredBy',
        header: 'Người nhập',
        width: 110,
        ellipsis: true,
        sortable: true,
        filter: (
          <ColumnHeaderFilter
            valueId={params.enteredBy}
            options={enteredByOptions}
            onChange={(id) => table.setFilter({ enteredBy: id })}
          />
        ),
        render: (row: InboundRow) => row.enteredBy ?? '—',
      },
      // Kho dụng cụ không ghi NCC.
      ...(profile.hideSupplier
        ? []
        : [
            {
              key: 'supplierSku',
              header: 'Mã hàng NCC',
              width: 100,
              ellipsis: true,
              render: (row: InboundRow) => row.supplierSku ?? '—',
            },
            {
              key: 'supplierName',
              card: 'meta' as const,
              header: 'NCC',
              width: 92,
              ellipsis: true,
              filter: (
                <ColumnHeaderFilter
                  valueId={params.supplierId}
                  options={supplierOptions}
                  onChange={(id) => table.setFilter({ supplierId: id })}
                />
              ),
              render: (row: InboundRow) => row.supplierName ?? '—',
            },
          ]),
      {
        key: 'actions',
        card: 'actions' as const,
        header: 'Hành động',
        width: 120,
        align: 'center' as const,
        cellSx: { overflow: 'visible' },
        render: (row: InboundRow) => (
          <RowActions
            onView={() => openView(row)}
            onEdit={() => openEdit(row)}
            editDisabled={Boolean(row.sourceWarehouseCode)}
            titles={
              row.sourceWarehouseCode
                ? { edit: 'Phiếu chuyển kho — không sửa tại đây' }
                : undefined
            }
          />
        ),
      },
    ]
  }, [
    catalogFilters,
    enteredByOptions,
    isBtp,
    locationOptions,
    openEdit,
    openView,
    params.bodyMetal,
    params.color,
    params.enteredBy,
    params.kind,
    params.location,
    params.productKind,
    params.search,
    params.shape,
    params.stone,
    params.supplierId,
    params.unit,
    inboundProfile,
    profile,
    showUnit,
    stockById,
    supplierOptions,
    table.setFilter,
    table.setSearch,
    totals?.amount,
    totals?.qty,
    unitOptions,
  ])

  const pagedRows = useMemo(
    () => paginate(sortRows(rows, params.sort, params.dir), page, params.pageSize),
    [page, params.dir, params.pageSize, params.sort, rows],
  )

  // Cột tên cố tình không đặt width để ăn hết phần dư. Số cột đổi theo từng kho nên
  // cộng bề ngang các cột cố định (kèm 44px cột STT) rồi chừa chỗ cho tên, hẹp hơn thì trượt ngang.
  const tableMinWidth = useMemo(
    () =>
      columns.reduce(
        (sum, column) => sum + (typeof column.width === 'number' ? column.width : 0),
        INDEX_COL_WIDTH + NAME_COL_MIN_WIDTH,
      ),
    [columns],
  )

  return (
    <Stack spacing={1.25} sx={{ flex: { md: 1 }, minHeight: { md: 0 }, overflow: { xs: 'visible', md: 'hidden' } }}>
      <DataTable
        columns={columns}
        rows={pagedRows}
        rowKey={(row) => row.id}
        loading={inbounds.isLoading}
        errorText={inbounds.error instanceof Error ? inbounds.error.message : undefined}
        emptyText={
          filtering ? 'Không có dòng nhập khớp bộ lọc.' : 'Không có dòng nhập kho trong kỳ đang chọn.'
        }
        variant="grid"
        minWidth={tableMinWidth}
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
            <Button variant="contained" onClick={dialog.openCreate}>
              {profile.inboundLabel}
            </Button>
          </>
        }
      />

      <InboundDialog
        open={dialog.open}
        kind={dialog.kind}
        row={dialog.row}
        readOnly={dialog.readOnly}
        saving={false}
        units={units}
        suppliers={suppliers}
        materials={materials}
        materialsLoading={stock.isFetching}
        warehouseCode={warehouseCode}
        operatorName={operatorName}
        onClose={dialog.close}
        onExited={dialog.clear}
        onSave={(payloads) => {
          const id = dialog.kind === 'edit' ? dialog.row?.id : undefined
          dialog.close()
          if (id) {
            save.mutate({ id, payload: payloads[0] })
            return
          }
          if (payloads.length === 1) {
            save.mutate({ payload: payloads[0] })
            return
          }
          saveMany.mutate(payloads)
        }}
      />
    </Stack>
  )
}

/** Mã gram / ct không ghi Số lượng: ô nhập chính là TL theo đơn vị mã. */
const qtyLabel = (unitName: string | undefined) =>
  !isWeightUnit(unitName)
    ? 'Số lượng'
    : unitName?.trim().toLowerCase() === 'ct'
      ? 'TL (ct)'
      : 'TL (g)'


type InboundLineValues = {
  name: string
  sku: string
  materialId: string | null
  unitId: string
  otherClassId: string
  qty: string
  /** Kho NVL chính: trọng lượng nhập (g) — mã tính theo gram thì lấy bằng SL. */
  gramQty: string
  unitPrice: string
}

type InboundFormValues = {
  receivedAt: string
  note: string
  supplierSku: string
  supplierId: string
  lines: InboundLineValues[]
  editReason?: string
}

const EMPTY_INBOUND_LINE: InboundLineValues = {
  name: '',
  sku: '',
  materialId: null,
  unitId: '',
  otherClassId: '',
  qty: '',
  gramQty: '',
  unitPrice: '',
}

const EMPTY_INBOUND: InboundFormValues = {
  receivedAt: '',
  note: '',
  supplierSku: '',
  supplierId: '',
  lines: [EMPTY_INBOUND_LINE],
}

function InboundDialog({
  open,
  kind,
  row,
  readOnly,
  saving,
  units,
  suppliers,
  materials,
  warehouseCode,
  operatorName,
  materialsLoading,
  onClose,
  onExited,
  onSave,
}: {
  open: boolean
  kind: 'create' | 'edit' | 'view'
  row: InboundRow | null
  readOnly: boolean
  saving: boolean
  units: LookupItem[]
  suppliers: LookupItem[]
  materials: StockMaterialOption[]
  materialsLoading?: boolean
  warehouseCode: string
  operatorName: string
  onClose: () => void
  onExited: () => void
  onSave: (payloads: CreateInboundPayload[]) => void
}) {
  const form = useAppForm<InboundFormValues>({ defaultValues: EMPTY_INBOUND })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const watchedLines = useWatch({ control: form.control, name: 'lines' }) ?? []
  const profile = stockProfile(warehouseCode)
  const nvlCatalogs = useQuery({
    queryKey: ['catalogs', 'CATALOG'],
    queryFn: () => listCatalogsApi('CATALOG'),
    enabled: open && Boolean(profile.typeCodes),
    staleTime: 5 * 60_000,
  })
  const lookups = useQuery({
    queryKey: ['inventory-lookups'],
    queryFn: getInventoryLookupsApi,
    enabled: open && Boolean(profile.typeCodes),
    staleTime: 30 * 60_000,
  })

  useEffect(() => {
    if (!open) return
    form.reset(
      row
        ? {
            receivedAt: row.receivedAt.slice(0, 10),
            note: row.note ?? '',
            supplierSku: row.supplierSku ?? '',
            supplierId: row.supplierId ?? '',
            lines: [
              {
                name: row.name,
                sku:
                  row.sku ??
                  materials.find((item) => item.id === row.materialId)?.sku ??
                  '',
                materialId: row.materialId,
                unitId:
                  row.unitId ??
                  units.find((item) => item.name === row.unit)?.id ??
                  units[0]?.id ??
                  '',
                otherClassId:
                  materials.find((item) => item.id === row.materialId)?.otherClassId ?? '',
                qty: qtyFromApi(row.stockQty),
                gramQty: !row.gramQty
                  ? ''
                  : isStoneMaterial({
                        unit: row.unit,
                        metalKind: materials.find((item) => item.id === row.materialId)?.metalKind,
                      })
                    ? gramToCt(row.gramQty)
                    : qtyFromApi(row.gramQty),
                unitPrice: moneyDigitsFromApi(
                  Number(row.unitPrice) ? row.unitPrice : row.stockUnitPrice,
                ),
              },
            ],
          }
        : {
            ...EMPTY_INBOUND,
            receivedAt: todayYmd(),
            lines: [{ ...EMPTY_INBOUND_LINE, unitId: units[0]?.id ?? '' }],
          },
    )
  }, [open, row, units, materials, form])

  const unitOptions: SearchSelectOption[] = units.map((unit) => ({
    id: unit.id,
    name: unit.name,
  }))
  const supplierOptions: SearchSelectOption[] = suppliers.map((item) => ({
    id: item.id,
    name: item.name,
  }))

  const consumableOptions = withFallback(
    lookups.data?.consumableCategories,
    CONSUMABLE_CATEGORIES.flatMap((item) => {
      const hit = nvlCatalogs.data?.find((row) => row.code === item.code && !row.parentId)
      return hit ? [{ id: hit.id, code: hit.code, name: hit.name }] : []
    }),
  )

  const fullScreen = useIsMobile()

  function submit(values: InboundFormValues) {
    if (readOnly) return
    const payloads = values.lines
      .filter((line) => line.name.trim())
      .map((line) => ({
        receivedAt: todayYmd(),
        name: line.name.trim(),
        sku: line.sku.trim() || matchStockMaterial(materials, line.name)?.sku || undefined,
        materialId: line.materialId ?? matchStockMaterial(materials, line.name)?.id ?? null,
        unitId: line.unitId || undefined,
        unitName: units.find((unit) => unit.id === line.unitId)?.name,
        qty: line.qty,
        gramQty:
          warehouseCode === 'nvl-chinh'
            ? (lineIsStone(line, materials, units) ? ctToGram(line.gramQty) : line.gramQty) || null
            : profile.showGramQty
              ? line.gramQty || null
              : undefined,
        stockUnitPrice: '0',
        unitPrice: line.unitPrice || '0',
        amount: String(Math.round((Number(line.qty) || 0) * (Number(line.unitPrice) || 0))),
        note: values.note.trim() || undefined,
        supplierSku: values.supplierSku.trim() || undefined,
        supplierId: values.supplierId || undefined,
        applyToStock: !row,
        otherClassId: line.otherClassId || null,
        editReason: values.editReason?.trim() || undefined,
      }))
    if (!payloads.length) return
    onSave(payloads)
  }

  if (readOnly && row) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        fullWidth
        fullScreen={fullScreen}
        maxWidth="md"
        slotProps={{ transition: { onExited } }}
      >
        <InboundView row={row} profile={profile} onClose={onClose} />
      </Dialog>
    )
  }

  return (
    <CrudDialogShell<InboundFormValues>
      open={open}
      kind={kind}
      titles={{
        create: profile.inboundLabel,
        edit: `Chỉnh sửa ${profile.noun}`,
        view: `Chi tiết ${profile.noun}`,
      }}
      form={form}
      onSubmit={submit}
      saving={saving}
      submitLabel={kind === 'create' ? profile.inboundLabel : undefined}
      onClose={onClose}
      onExited={onExited}
      editLog={row ? { entityType: 'inbound', entityId: row.id } : undefined}
    >
      <FormRow columns={1} sx={{ mt: 1 }}>
        <TextInput
          label="Người nhập"
          value={row?.enteredBy || operatorName || '—'}
          readOnly
        />
      </FormRow>

      <Stack spacing={1.25}>
        {lines.fields.map((field, index) => {
          const line = watchedLines[index]
          const lineAmount = String(
            Math.round((Number(line?.qty) || 0) * (Number(line?.unitPrice) || 0)),
          )
          return (
            <Paper key={field.id} variant="outlined" sx={{ p: 1.5 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <FormRow>
                    {profile.showBtpCategory || profile.pickByCode ? (
                      <>
                        <Controller
                          name={`lines.${index}.materialId`}
                          control={form.control}
                          rules={{ required: `Chọn ${profile.skuLabel.toLowerCase()} từ Tồn` }}
                          render={({ field, fieldState }) => (
                            <ProductCodeField
                              label={profile.skuLabel}
                              noOptionsText={
                                profile.pickByCode
                                  ? `Chưa có ${profile.noun} khớp. ${profile.noun[0].toUpperCase()}${profile.noun.slice(1)} mới thì bấm Thêm tài sản ở tab Tồn.`
                                  : undefined
                              }
                              materials={materials}
                              materialId={field.value}
                              fallbackSku={line?.sku}
                              readOnly={readOnly}
                              loading={materialsLoading}
                              errorText={fieldState.error?.message}
                              onBlur={field.onBlur}
                              onSelect={(material) => {
                                field.onChange(material?.id ?? null)
                                bindInboundMaterial(form, index, kind, material)
                                form.setValue(`lines.${index}.name`, material?.name ?? '', {
                                  shouldDirty: true,
                                })
                              }}
                            />
                          )}
                        />
                        <TextInput label={profile.nameLabel} value={line?.name || '—'} readOnly />
                      </>
                    ) : (
                      <>
                        <MaterialField
                          control={form.control as unknown as Control<any>}
                          name={`lines.${index}.name`}
                          kind={kind}
                          readOnly={readOnly}
                          materials={materials}
                          loading={materialsLoading}
                          noun={profile.noun}
                          nameLabel={profile.nameLabel}
                          createLabel={profile.createLabel}
                          allowCreate={Boolean(profile.typeCodes)}
                          onSelect={(material) => bindInboundMaterial(form, index, kind, material)}
                        />
                        <TextInput label={profile.skuLabel} value={line?.sku || '—'} readOnly />
                      </>
                    )}
                  </FormRow>
                  {profile.typeCodes ? (
                    <FormSearchSelect<InboundFormValues>
                      name={`lines.${index}.otherClassId`}
                      label="Danh mục"
                      options={consumableOptions}
                      required={!line?.materialId}
                      readOnly={readOnly || Boolean(line?.materialId)}
                      placeholder="Chọn danh mục…"
                      rules={{
                        validate: (value) =>
                          Boolean(form.getValues(`lines.${index}.materialId`) || value) ||
                          'Vui lòng chọn danh mục',
                      }}
                    />
                  ) : null}
                  <FormRow columns={4}>
                    <FormSearchSelect<InboundFormValues>
                      name={`lines.${index}.unitId`}
                      label="Đơn vị tính"
                      options={unitOptions}
                      required
                      // Kho dụng cụ nhập thêm vào mã đã có: đơn vị theo đúng tài sản, không chọn lại.
                      readOnly={readOnly || Boolean(profile.pickByCode && line?.materialId)}
                      displayValue={
                        profile.pickByCode && line?.materialId
                          ? materials.find((item) => item.id === line.materialId)?.unit
                          : index === 0
                            ? row?.unit
                            : undefined
                      }
                      placeholder="Tìm đơn vị…"
                    />
                    <FormQtyField<InboundFormValues>
                      name={`lines.${index}.qty`}
                      label={qtyLabel(units.find((unit) => unit.id === line?.unitId)?.name)}
                      required
                      readOnly={readOnly}
                      rules={{
                        validate: (value) => (Number(value) || 0) > 0 || 'Phải lớn hơn 0',
                      }}
                    />
                    <FormMoneyField<InboundFormValues>
                      name={`lines.${index}.unitPrice`}
                      label="Đơn giá"
                      readOnly={readOnly}
                    />
                    <TextInput
                      label="Thành tiền"
                      value={Number(lineAmount) ? formatMoney(lineAmount) : ''}
                      readOnly
                    />
                  </FormRow>
                  {(warehouseCode === 'nvl-chinh' || profile.showGramQty) &&
                  !isWeightUnit(units.find((unit) => unit.id === line?.unitId)?.name) ? (
                    <FormRow columns={4}>
                      <FormQtyField<InboundFormValues>
                        name={`lines.${index}.gramQty`}
                        label={lineIsStone(line, materials, units) ? 'TL (ct)' : 'TL (g)'}
                        required={warehouseCode === 'nvl-chinh'}
                        readOnly={readOnly}
                        placeholder="Cân cả lô nhập…"
                        helperText="Cộng vào TL tồn của mã"
                        rules={{
                          validate: (value) =>
                            warehouseCode !== 'nvl-chinh' ||
                            (Number(value) || 0) > 0 ||
                            'Trọng lượng phải lớn hơn 0',
                        }}
                      />
                    </FormRow>
                  ) : null}
                </Box>
                {kind === 'create' ? (
                  <LineActions
                    addLabel={`Thêm ${profile.noun}`}
                    removeLabel={`Xóa ${profile.noun}`}
                    onAdd={() =>
                      lines.insert(
                        index + 1,
                        {
                          ...EMPTY_INBOUND_LINE,
                          unitId: form.getValues('lines.0.unitId') || units[0]?.id || '',
                        },
                        { shouldFocus: false },
                      )
                    }
                    onRemove={() => {
                      if (lines.fields.length <= 1) {
                        form.setValue('lines', [
                          { ...EMPTY_INBOUND_LINE, unitId: units[0]?.id ?? '' },
                        ])
                        return
                      }
                      lines.remove(index)
                    }}
                    removeDisabled={lines.fields.length <= 1 && !line?.name}
                  />
                ) : null}
              </Stack>
            </Paper>
          )
        })}
      </Stack>

      {profile.hideSupplier ? null : (
        <FormRow>
          <FormSearchSelect<InboundFormValues>
            name="supplierId"
            label="NCC"
            options={supplierOptions}
            allowClear
            readOnly={readOnly}
            displayValue={row?.supplierName ?? undefined}
            placeholder="Tìm NCC…"
          />
          <FormTextField<InboundFormValues>
            name="supplierSku"
            label="Mã hàng NCC"
            readOnly={readOnly}
          />
        </FormRow>
      )}

      <FormTextField<InboundFormValues>
        name="note"
        label="Ghi chú"
        readOnly={readOnly}
        multiline
        minRows={2}
        maxRows={6}
        sx={{
          '& textarea': {
            overflowWrap: 'anywhere',
            wordBreak: 'break-all',
            whiteSpace: 'pre-wrap',
            overflowX: 'hidden',
          },
        }}
      />
    </CrudDialogShell>
  )
}

function ProductCodeField({
  label = 'Mã sản phẩm',
  noOptionsText,
  materials,
  materialId,
  fallbackSku,
  readOnly,
  loading,
  errorText,
  onBlur,
  onSelect,
}: {
  label?: string
  noOptionsText?: string
  materials: StockMaterialOption[]
  materialId: string | null
  fallbackSku?: string
  readOnly: boolean
  loading?: boolean
  errorText?: string
  onBlur?: () => void
  onSelect: (material: StockMaterialOption | null) => void
}) {
  const current = materials.find((item) => item.id === materialId)
  if (readOnly) {
    return <TextInput label={label} value={current?.sku || fallbackSku || '—'} readOnly />
  }
  const selected =
    current ??
    (materialId
      ? ({
          id: materialId,
          name: '',
          sku: fallbackSku ?? '',
          unitId: '',
          unit: '',
        } satisfies StockMaterialOption)
      : null)

  return (
    <Autocomplete
      forcePopupIcon
      options={materials}
      value={selected}
      onBlur={onBlur}
      loading={loading}
      getOptionLabel={(option) => option.sku || option.name}
      isOptionEqualToValue={(option, next) => option.id === next.id}
      filterOptions={(options, state) => {
        const q = state.inputValue.trim().toLowerCase()
        const matched = !q
          ? options
          : options.filter(
              (item) =>
                (item.sku ?? '').toLowerCase().includes(q) ||
                item.name.toLowerCase().includes(q),
            )
        return matched.slice(0, 50)
      }}
      onChange={(_, next) => onSelect(next)}
      noOptionsText={loading ? 'Đang tải…' : (noOptionsText ?? 'Chưa có mã sản phẩm. Nhập BTP ở Tồn.')}
      renderOption={(props, option) => {
        const { key, ...rest } = props
        return (
          <li key={key} {...rest}>
            <Box component="span" sx={{ fontWeight: 700, mr: 1 }}>
              {option.sku || '—'}
            </Box>
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {option.name}
            </Box>
          </li>
        )
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder="Gõ mã hoặc tên…"
          required
          error={Boolean(errorText)}
          helperText={errorText}
        />
      )}
    />
  )
}

function bindInboundMaterial(
  form: UseFormReturn<InboundFormValues>,
  index: number,
  kind: 'create' | 'edit' | 'view',
  material: StockMaterialOption | null,
) {
  if (!material) {
    if (kind !== 'edit') form.setValue(`lines.${index}.materialId`, null)
    form.setValue(`lines.${index}.sku`, '')
    void form.trigger(`lines.${index}.name`)
    return
  }
  form.setValue(`lines.${index}.materialId`, material.id, {
    shouldDirty: true,
    shouldValidate: true,
  })
  form.setValue(`lines.${index}.sku`, material.sku ?? '')
  if (material.unitId) form.setValue(`lines.${index}.unitId`, material.unitId)
  form.setValue(`lines.${index}.otherClassId`, material.otherClassId ?? '')
  void form.trigger(`lines.${index}.name`)
}

function todayYmd() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function inboundOptimisticAt(ymd: string) {
  const day = ymd.slice(0, 10)
  const now = new Date()
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${day}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
}

function inboundOptimisticRow(
  payload: CreateInboundPayload,
  extra: {
    id: string
    stt: number
    enteredBy: string
    unit: string
    supplierName: string | null
  },
): InboundRow {
  return {
    id: extra.id,
    stt: extra.stt,
    receivedAt: payload.receivedAt.includes('T')
      ? payload.receivedAt
      : inboundOptimisticAt(payload.receivedAt),
    name: payload.name,
    sku: payload.sku ?? null,
    unit: extra.unit,
    unitId: payload.unitId ?? null,
    qty: isWeightUnit(extra.unit) ? null : payload.qty,
    stockQty: payload.qty,
    gramQty: !isWeightUnit(extra.unit)
      ? (payload.gramQty ?? null)
      : extra.unit.trim().toLowerCase() === 'ct'
        ? ctToGram(payload.qty)
        : payload.qty,
    stockUnitPrice: payload.stockUnitPrice ?? '0',
    unitPrice: payload.unitPrice ?? '0',
    amount: payload.amount ?? '0',
    note: payload.note ?? null,
    enteredBy: extra.enteredBy,
    supplierSku: payload.supplierSku ?? null,
    supplierId: payload.supplierId ?? null,
    supplierName: extra.supplierName,
    materialId: payload.materialId ?? null,
  }
}
