import { useState } from 'react'
import {
  Button,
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
  finishedGoodsAuditSheet,
  formatDay,
  repairAuditSheet,
  stockAuditSheet,
  toolAuditSheet,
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

/** Thủ kho (và admin) xuất file kiểm kê; chỉ gồm các kho tài khoản được xem. */
export function canExportAudit(user: PermissionUser | null | undefined) {
  return can(user, Permission.WAREHOUSE_KEEPER) && visibleWarehouses(user).length > 0
}

async function buildSheet(warehouse: WarehouseDef, period: WarehousePeriod, today: string): Promise<XlsxSheet> {
  const title = `KIỂM KÊ ${warehouse.name.toUpperCase()}`
  const name = warehouse.shortName.replace(/^Kho /, '')
  if (warehouse.code === THANH_PHAM_WAREHOUSE) {
    const data = await getFinishedGoodsStockApi('', period)
    return finishedGoodsAuditSheet({ name, title, period, items: data.items })
  }
  if (warehouse.code === TOOL_WAREHOUSE) {
    return toolAuditSheet({ name, title, today, items: await getToolAssetsApi() })
  }
  if (warehouse.code === REPAIR_WAREHOUSE) {
    return repairAuditSheet({ name, title, period, items: await getRepairItemsApi() })
  }
  const data = await getWarehouseStockApi(warehouse.code, { period })
  return stockAuditSheet({ name, title, period, profile: stockProfile(warehouse.code), items: data.items })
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
  const warehouses = visibleWarehouses(user)
  const [preset, setPreset] = useState<Preset>('thisMonth')
  const [period, setPeriod] = useState<WarehousePeriod>(() => presetPeriod('thisMonth'))
  const [selected, setSelected] = useState<Set<WarehouseCode>>(() => new Set(warehouses.map((w) => w.code)))
  const [busy, setBusy] = useState(false)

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

  const valid = isValidPeriod(period) && selected.size > 0

  const exportFile = async () => {
    if (!valid) return
    setBusy(true)
    try {
      const today = vnToday()
      // Giữ thứ tự kho như danh sách Kho.
      const chosen = warehouses.filter((w) => selected.has(w.code))
      const sheets = await Promise.all(chosen.map((w) => buildSheet(w, period, today)))
      downloadXlsx(`kiem-ke-kho-${period.from}_${period.to}`, sheets)
      toast.success(`Đã xuất file kiểm kê ${sheets.length} kho`)
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không xuất được file kiểm kê')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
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

          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Kho (mỗi kho một sheet)</Typography>
            {warehouses.map((warehouse) => (
              <CheckboxInput
                key={warehouse.code}
                label={warehouse.shortName}
                checked={selected.has(warehouse.code)}
                onChange={(checked) => toggle(warehouse.code, checked)}
                disabled={busy}
              />
            ))}
          </Stack>

          <Typography variant="body2" color="text.secondary">
            Kho NVL / BTP / thành phẩm: tồn đầu kỳ, nhập, xuất, tồn cuối kỳ trong kỳ — kèm cột Thực tế để điền
            khi đếm / cân, cột Chênh lệch tự tính. Kho dụng cụ là sổ tài sản hiện tại; kho sửa chữa là hàng có
            trong kho trong kỳ.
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
