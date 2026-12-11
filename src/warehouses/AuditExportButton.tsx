import { useState } from 'react'
import {
  Box,
  Button,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { toast } from 'sonner'
import { useAuth } from '../auth/AuthContext'
import { can, Permission, type PermissionUser } from '../auth/permissions'
import { visibleWarehouses } from '../auth/screens'
import { CheckboxInput, DateField } from '../components/ui'
import { getWarehouseStockApi } from '../api/inventory'
import { getFinishedGoodsStockApi } from '../api/finishedGoods'
import { getToolAssetsApi } from '../api/tools'
import { getRepairItemsApi } from '../api/repairs'
import { downloadXlsx, type XlsxSheet } from '../dashboard/xlsx'
import { FG_COST_COLUMNS } from '../finishedGoods/costExport'
import {
  canExportFgCost,
  FgCostColumnPicker,
  fgCostChoiceError,
  fgCostSheet,
  loadFgCostChoice,
  saveFgCostChoice,
  type FgCostChoice,
} from '../finishedGoods/FgCostColumnPicker'
import {
  REPAIR_WAREHOUSE,
  THANH_PHAM_WAREHOUSE,
  TOOL_WAREHOUSE,
  stockProfile,
  type WarehouseCode,
  type WarehouseDef,
} from './catalog'
import {
  currentMonthPeriod,
  isValidPeriod,
  monthPeriod,
  shiftDay,
  shiftMonth,
  vnToday,
  weekPeriod,
  type WarehousePeriod,
} from './warehousePeriod'
import {
  activeAuditColumns,
  auditColumnsFor,
  defaultAuditKeys,
  fgAuditRows,
  finishedGoodsAuditSheet,
  formatDay,
  repairAuditSheet,
  restorePickedKeys,
  stockAuditSheet,
  toolAuditSheet,
  type AnyAuditColumn,
} from './auditExport'

type Preset = 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom'

const PRESETS: Array<{ value: Preset; label: string }> = [
  { value: 'thisWeek', label: 'Tuần này' },
  { value: 'lastWeek', label: 'Tuần trước' },
  { value: 'thisMonth', label: 'Tháng này' },
  { value: 'lastMonth', label: 'Tháng trước' },
  { value: 'custom', label: 'Tự chọn' },
]

function presetPeriod(preset: Exclude<Preset, 'custom'>): WarehousePeriod {
  const today = vnToday()
  if (preset === 'thisWeek') return weekPeriod(today)
  if (preset === 'lastWeek') return weekPeriod(shiftDay(today, -7))
  if (preset === 'thisMonth') return currentMonthPeriod()
  return monthPeriod(shiftMonth(today.slice(0, 7), -1))
}

/** Thủ kho xuất sheet kiểm kê các kho được xem. */
function canExportWarehouses(user: PermissionUser | null | undefined) {
  return can(user, Permission.WAREHOUSE_KEEPER) && visibleWarehouses(user).length > 0
}

/** Thủ kho (và admin) xuất kiểm kê; kế toán vào được để xuất sheet Chi phí thành phẩm. */
export function canExportAudit(user: PermissionUser | null | undefined) {
  return canExportWarehouses(user) || canExportFgCost(user)
}

type FgStockLoader = () => ReturnType<typeof getFinishedGoodsStockApi>

async function buildSheet(
  warehouse: WarehouseDef,
  period: WarehousePeriod,
  today: string,
  picked: readonly string[],
  loadFgStock: FgStockLoader,
): Promise<XlsxSheet> {
  const title = `KIỂM KÊ ${warehouse.name.toUpperCase()}`
  const name = warehouse.shortName.replace(/^Kho /, '')
  if (warehouse.code === THANH_PHAM_WAREHOUSE) {
    const data = await loadFgStock()
    return finishedGoodsAuditSheet({ name, title, period, items: data.items, picked })
  }
  if (warehouse.code === TOOL_WAREHOUSE) {
    return toolAuditSheet({ name, title, today, items: await getToolAssetsApi(), picked })
  }
  if (warehouse.code === REPAIR_WAREHOUSE) {
    return repairAuditSheet({ name, title, period, items: await getRepairItemsApi(), picked })
  }
  const data = await getWarehouseStockApi(warehouse.code, { period })
  return stockAuditSheet({ name, title, period, profile: stockProfile(warehouse.code), items: data.items, picked })
}

const COLUMNS_STORAGE_KEY = 'enshido.audit-export-columns'
/** Mọi cột có trong danh mục lúc lưu, theo kho — cột thêm sau đó mặc định bật cho người đã lưu. */
const COLUMNS_SEEN_STORAGE_KEY = 'enshido.audit-export-columns-seen'

type PickedColumns = Partial<Record<WarehouseCode, string[]>>

function readColumns(key: string): PickedColumns {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? '{}') as PickedColumns) ?? {}
  } catch {
    return {}
  }
}

/** Cột đã tick lần xuất trước, theo từng kho; bỏ khoá cột không còn trong danh mục, thêm cột mới. */
function loadPickedColumns(warehouses: WarehouseDef[], period: WarehousePeriod): PickedColumns {
  const saved = readColumns(COLUMNS_STORAGE_KEY)
  const seen = readColumns(COLUMNS_SEEN_STORAGE_KEY)
  const result: PickedColumns = {}
  for (const warehouse of warehouses) {
    const columns = auditColumnsFor(warehouse.code, period)
    result[warehouse.code] = restorePickedKeys(columns, saved[warehouse.code], seen[warehouse.code])
  }
  return result
}

function savePickedColumns(picked: PickedColumns, warehouses: WarehouseDef[], period: WarehousePeriod) {
  const seen = readColumns(COLUMNS_SEEN_STORAGE_KEY)
  for (const warehouse of warehouses) {
    const keys = auditColumnsFor(warehouse.code, period).map((column) => column.key)
    seen[warehouse.code] = Array.from(new Set([...(seen[warehouse.code] ?? []), ...keys]))
  }
  localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(picked))
  localStorage.setItem(COLUMNS_SEEN_STORAGE_KEY, JSON.stringify(seen))
}

export function AuditExportButton() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  if (!canExportAudit(user)) return null
  return (
    <>
      <Button
        variant="outlined"
        size="small"
        startIcon={<FileDownloadOutlinedIcon />}
        onClick={() => setOpen(true)}
        sx={{ whiteSpace: 'nowrap' }}
      >
        Xuất Excel kiểm kê
      </Button>
      {open ? <AuditExportDialog onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function AuditExportDialog({ onClose }: { onClose: () => void }) {
  const { user } = useAuth()
  const warehouses = canExportWarehouses(user) ? visibleWarehouses(user) : []
  const showCost = canExportFgCost(user)
  const [preset, setPreset] = useState<Preset>('thisMonth')
  const [period, setPeriod] = useState<WarehousePeriod>(() => presetPeriod('thisMonth'))
  const [selected, setSelected] = useState<Set<WarehouseCode>>(() => new Set(warehouses.map((w) => w.code)))
  const [busy, setBusy] = useState(false)
  // Danh mục cột không phụ thuộc kỳ nên đọc một lần lúc mở hộp thoại.
  const [picked, setPicked] = useState<PickedColumns>(() => loadPickedColumns(warehouses, period))
  const [expanded, setExpanded] = useState<WarehouseCode | 'cost' | null>(null)
  const [cost, setCost] = useState<FgCostChoice>(() => {
    const saved = loadFgCostChoice()
    // Tài khoản chỉ xuất được chi phí (kế toán) thì tick sẵn — không còn sheet nào khác.
    return warehouses.length ? saved : { ...saved, enabled: true }
  })
  const costOn = showCost && cost.enabled
  const costError = costOn ? fgCostChoiceError(cost) : null
  const pickedOf = (code: WarehouseCode) => picked[code] ?? []
  const columnsOf = (code: WarehouseCode) => auditColumnsFor(code, period)
  const activeCount = (code: WarehouseCode) => activeAuditColumns(columnsOf(code), pickedOf(code)).length

  const choosePreset = (next: Preset | null) => {
    if (!next) return
    setPreset(next)
    if (next !== 'custom') setPeriod(presetPeriod(next))
  }

  const toggle = (code: WarehouseCode, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(code)
      else next.delete(code)
      return next
    })

  const noColumns = warehouses.filter((w) => selected.has(w.code) && activeCount(w.code) === 0)
  const valid = isValidPeriod(period) && (selected.size > 0 || costOn) && noColumns.length === 0 && !costError

  const exportFile = async () => {
    if (!valid) return
    setBusy(true)
    try {
      const today = vnToday()
      // Sheet kiểm kê thành phẩm và sheet chi phí dùng chung một lần tải tồn thành phẩm.
      let fgStock: ReturnType<FgStockLoader> | null = null
      const loadFgStock: FgStockLoader = () => (fgStock ??= getFinishedGoodsStockApi('', period))
      // Giữ thứ tự kho như danh sách Kho; sheet chi phí đứng ngay sau sheet thành phẩm (hoặc cuối).
      const chosen = warehouses.filter((w) => selected.has(w.code))
      const jobs: Array<Promise<XlsxSheet>> = []
      for (const warehouse of chosen) {
        jobs.push(buildSheet(warehouse, period, today, pickedOf(warehouse.code), loadFgStock))
        if (costOn && warehouse.code === THANH_PHAM_WAREHOUSE) {
          jobs.push(loadFgStock().then((data) => fgCostSheet(fgAuditRows(data.items), cost)))
        }
      }
      if (costOn && !chosen.some((w) => w.code === THANH_PHAM_WAREHOUSE)) {
        jobs.push(loadFgStock().then((data) => fgCostSheet(fgAuditRows(data.items), cost)))
      }
      const sheets = await Promise.all(jobs)
      const onlyCost = costOn && chosen.length === 0
      downloadXlsx(`${onlyCost ? 'chi-phi-thanh-pham' : 'kiem-ke-kho'}-${period.from}_${period.to}`, sheets)
      savePickedColumns(picked, warehouses, period)
      if (showCost) saveFgCostChoice(cost)
      toast.success(onlyCost ? 'Đã xuất file chi phí thành phẩm' : `Đã xuất file kiểm kê ${sheets.length} sheet`)
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không xuất được file kiểm kê')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>Xuất Excel kiểm kê kho</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <Stack spacing={1}>
            <Typography variant="subtitle2">Kỳ kiểm kê</Typography>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={preset}
              onChange={(_, next: Preset | null) => choosePreset(next)}
              sx={{ flexWrap: 'wrap' }}
            >
              {PRESETS.map((option) => (
                <ToggleButton key={option.value} value={option.value} sx={{ px: 1.5 }}>
                  {option.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
              <DateField
                size="small"
                label="Từ ngày"
                value={period.from}
                onChange={(from) => {
                  if (!from) return
                  setPreset('custom')
                  setPeriod((p) => ({ from, to: from > p.to ? from : p.to }))
                }}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ width: 170 }}
              />
              <DateField
                size="small"
                label="Đến ngày"
                value={period.to}
                onChange={(to) => {
                  if (!to) return
                  setPreset('custom')
                  setPeriod((p) => ({ from: to < p.from ? to : p.from, to }))
                }}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: period.from } }}
                sx={{ width: 170 }}
              />
            </Stack>
            {isValidPeriod(period) ? (
              <Typography variant="body2" color="text.secondary">
                Từ {formatDay(period.from)} đến {formatDay(period.to)}
              </Typography>
            ) : null}
          </Stack>

          {warehouses.length ? (
            <Stack spacing={0.5}>
              <Typography variant="subtitle2">Kho (mỗi kho một sheet) và cột xuất</Typography>
              {warehouses.map((warehouse) => {
                const columns = columnsOf(warehouse.code)
                const open = expanded === warehouse.code
                const count = activeCount(warehouse.code)
                return (
                  <Box key={warehouse.code}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <CheckboxInput
                        label={warehouse.shortName}
                        checked={selected.has(warehouse.code)}
                        onChange={(checked) => toggle(warehouse.code, checked)}
                        disabled={busy}
                      />
                      <Button
                        size="small"
                        color={count === 0 && selected.has(warehouse.code) ? 'error' : 'primary'}
                        endIcon={
                          <ExpandMoreIcon sx={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
                        }
                        onClick={() => setExpanded(open ? null : warehouse.code)}
                        disabled={busy || !selected.has(warehouse.code)}
                        aria-expanded={open}
                        sx={{ whiteSpace: 'nowrap' }}
                      >
                        Chọn cột ({count}/{columns.length})
                      </Button>
                    </Stack>
                    <Collapse in={open && selected.has(warehouse.code)} unmountOnExit>
                      <AuditColumnPicker
                        columns={columns}
                        picked={pickedOf(warehouse.code)}
                        disabled={busy}
                        onChange={(keys) => setPicked((current) => ({ ...current, [warehouse.code]: keys }))}
                      />
                    </Collapse>
                  </Box>
                )
              })}
              {noColumns.length ? (
                <Typography variant="body2" color="error">
                  {noColumns.map((w) => w.shortName).join(', ')} chưa có cột nào để xuất.
                </Typography>
              ) : null}
            </Stack>
          ) : null}

          {showCost ? (
            <Stack spacing={0.5}>
              <Typography variant="subtitle2">Báo cáo chi phí (đưa lên phần mềm kế toán)</Typography>
              <Box>
                <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <CheckboxInput
                    label="Chi phí thành phẩm — mã NVL, số lượng, ĐVT, giá trị…"
                    checked={cost.enabled}
                    onChange={(enabled) => setCost((current) => ({ ...current, enabled }))}
                    disabled={busy}
                  />
                  <Button
                    size="small"
                    color={costError ? 'error' : 'primary'}
                    endIcon={
                      <ExpandMoreIcon
                        sx={{ transform: expanded === 'cost' ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }}
                      />
                    }
                    onClick={() => setExpanded(expanded === 'cost' ? null : 'cost')}
                    disabled={busy || !cost.enabled}
                    aria-expanded={expanded === 'cost'}
                    sx={{ whiteSpace: 'nowrap' }}
                  >
                    Chọn cột ({cost.columns.length}/{FG_COST_COLUMNS.length})
                  </Button>
                </Stack>
                <Collapse in={expanded === 'cost' && cost.enabled} unmountOnExit>
                  <FgCostColumnPicker choice={cost} disabled={busy} onChange={setCost} />
                </Collapse>
              </Box>
              {costError ? (
                <Typography variant="body2" color="error">
                  {costError}
                </Typography>
              ) : null}
            </Stack>
          ) : null}

          <Typography variant="body2" color="text.secondary">
            Kho NVL / BTP / thành phẩm: tồn đầu kỳ, nhập, xuất, tồn cuối kỳ trong kỳ — kèm cột Thực tế để điền
            khi đếm / cân, cột Chênh lệch tự tính. Kho dụng cụ là sổ tài sản hiện tại; kho sửa chữa là hàng có
            trong kho trong kỳ. Chi phí thành phẩm là sheet riêng: thành phẩm có tồn hoặc phát sinh trong kỳ, dòng
            đầu là tiêu đề cột để nhập phần mềm kế toán.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Huỷ
        </Button>
        <Button variant="contained" onClick={exportFile} disabled={!valid || busy}>
          {busy ? 'Đang xuất…' : 'Xuất Excel'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/**
 * Ô tick cột của một kho: cột có sẵn, trường thêm, rồi từng nhóm số (Tồn đầu kỳ: SL / TL / Thành
 * tiền…). Chênh lệch là công thức nên chỉ tick được khi có cột Thực tế và Tồn cuối kỳ tương ứng.
 */
function AuditColumnPicker({
  columns,
  picked,
  disabled,
  onChange,
}: {
  columns: AnyAuditColumn[]
  picked: string[]
  disabled: boolean
  onChange: (keys: string[]) => void
}) {
  const has = new Set(picked)
  const set = (keys: string[], checked: boolean) => {
    const next = new Set(picked)
    for (const key of keys) {
      if (checked) next.add(key)
      else next.delete(key)
    }
    // Giữ thứ tự danh mục.
    onChange(columns.map((column) => column.key).filter((key) => next.has(key)))
  }
  const missing = (column: AnyAuditColumn) => (column.requires ?? []).some((key) => !has.has(key))
  const labelOf = (key: string) => {
    const column = columns.find((item) => item.key === key)
    if (!column) return key
    return column.group ? `${column.group} – ${column.label}` : column.label
  }
  const box = (column: AnyAuditColumn, label = column.label) => {
    const blocked = missing(column)
    return (
      <CheckboxInput
        key={column.key}
        label={<Typography variant="body2">{label}</Typography>}
        checked={has.has(column.key) && !blocked}
        onChange={(checked) => set([column.key], checked)}
        disabled={disabled || blocked}
        title={blocked ? `Cần tick ${(column.requires ?? []).map(labelOf).join(' và ')}` : undefined}
      />
    )
  }
  const plain = columns.filter((column) => !column.group)
  const base = plain.filter((column) => column.defaultOn !== false)
  const extras = plain.filter((column) => column.defaultOn === false)
  const groups = Array.from(new Set(columns.flatMap((column) => (column.group ? [column.group] : []))))
  const grid = {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)' },
    columnGap: 1,
  }

  return (
    <Stack spacing={1} sx={{ ml: { xs: 0, sm: 3.5 }, mt: 0.5, mb: 1.5, p: 1.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', columnGap: 1, '& .MuiButton-root': { whiteSpace: 'nowrap' } }}>
        <Button size="small" onClick={() => set(columns.map((column) => column.key), true)} disabled={disabled}>
          Chọn tất cả
        </Button>
        <Button size="small" onClick={() => onChange(defaultAuditKeys(columns))} disabled={disabled}>
          Về mặc định
        </Button>
        <Button size="small" onClick={() => onChange([])} disabled={disabled}>
          Bỏ hết
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Cột có sẵn
      </Typography>
      <Box sx={grid}>{base.map((column) => box(column))}</Box>
      {extras.length ? (
        <>
          <Typography variant="caption" color="text.secondary">
            Trường thêm
          </Typography>
          <Box sx={grid}>{extras.map((column) => box(column))}</Box>
        </>
      ) : null}
      {groups.length ? (
        <>
          <Typography variant="caption" color="text.secondary">
            Số liệu
          </Typography>
          {groups.map((group) => (
            <Stack
              key={group}
              direction={{ xs: 'column', sm: 'row' }}
              sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, columnGap: 2 }}
            >
              <Typography variant="body2" sx={{ width: { sm: 140 }, flexShrink: 0, fontWeight: 600 }}>
                {group}
              </Typography>
              <Stack direction="row" sx={{ flexWrap: 'wrap', columnGap: 2 }}>
                {columns.filter((column) => column.group === group).map((column) => box(column))}
              </Stack>
            </Stack>
          ))}
        </>
      ) : null}
    </Stack>
  )
}
