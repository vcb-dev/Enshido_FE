import { useState } from 'react'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import { toast } from 'sonner'
import { getFinishedGoodsCostReportApi, type FinishedGoodsStockRow } from '../api/finishedGoods'
import { useAuth } from '../auth/AuthContext'
import { can, Permission, type PermissionUser } from '../auth/permissions'
import { CheckboxInput } from '../components/ui'
import { downloadXlsx } from '../dashboard/xlsx'
import type { WarehousePeriod } from '../warehouses/warehousePeriod'
import {
  buildFgCostSheet,
  excelDay,
  exportsPerLine,
  FG_COST_ALL_KINDS,
  FG_COST_COLUMN_GROUPS,
  FG_COST_COLUMNS,
  FG_COST_DEFAULT_COLUMNS,
  FG_COST_KINDS,
  type FgCostKind,
} from './costExport'

const STORAGE_KEY = 'enshido.fg-cost-export'

type Choice = { columns: string[]; kinds: FgCostKind[] }

const DEFAULT_CHOICE: Choice = { columns: FG_COST_DEFAULT_COLUMNS, kinds: FG_COST_ALL_KINDS }

/** Lần xuất trước tick cột nào thì lần sau giữ nguyên; bỏ khoá cột không còn trong danh mục. */
function loadChoice(): Choice {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Choice> | null
    const columns = (saved?.columns ?? []).filter((key) => FG_COST_COLUMNS.some((column) => column.key === key))
    const kinds = (saved?.kinds ?? []).filter((kind) => FG_COST_ALL_KINDS.includes(kind))
    return columns.length ? { columns, kinds: kinds.length ? kinds : FG_COST_ALL_KINDS } : DEFAULT_CHOICE
  } catch {
    return DEFAULT_CHOICE
  }
}

/** Báo cáo chi phí có tiền công — chỉ thủ kho và kế toán (cùng admin), khớp quyền phía BE. */
export function canExportFgCost(user: PermissionUser | null | undefined) {
  return can(user, Permission.WAREHOUSE_KEEPER) || can(user, Permission.ACCOUNTING_APPROVE)
}

export function FgCostExportButton({
  rows,
  period,
}: {
  /** Thành phẩm đang hiện trên bảng Tồn (đã theo kỳ và bộ lọc) — đúng thứ tự trên bảng. */
  rows: FinishedGoodsStockRow[]
  period: WarehousePeriod
}) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  if (!canExportFgCost(user)) return null
  return (
    <>
      <Button
        variant="outlined"
        startIcon={<FileDownloadOutlinedIcon />}
        onClick={() => setOpen(true)}
        disabled={!rows.length}
        sx={{ whiteSpace: 'nowrap' }}
      >
        Xuất Excel chi phí
      </Button>
      {open ? <FgCostExportDialog rows={rows} period={period} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function FgCostExportDialog({
  rows,
  period,
  onClose,
}: {
  rows: FinishedGoodsStockRow[]
  period: WarehousePeriod
  onClose: () => void
}) {
  const [choice, setChoice] = useState<Choice>(loadChoice)
  const [busy, setBusy] = useState(false)
  const picked = new Set(choice.columns)
  const perLine = exportsPerLine(choice.columns)

  const setColumns = (keys: string[], checked: boolean) =>
    setChoice((current) => {
      const next = new Set(current.columns)
      for (const key of keys) {
        if (checked) next.add(key)
        else next.delete(key)
      }
      // Giữ thứ tự danh mục.
      return { ...current, columns: FG_COST_COLUMNS.map((column) => column.key).filter((key) => next.has(key)) }
    })
  const toggleKind = (kind: FgCostKind, checked: boolean) =>
    setChoice((current) => ({
      ...current,
      kinds: FG_COST_ALL_KINDS.filter((value) => (value === kind ? checked : current.kinds.includes(value))),
    }))

  const valid = choice.columns.length > 0 && (!perLine || choice.kinds.length > 0)

  const exportFile = async () => {
    if (!valid) return
    setBusy(true)
    try {
      const { items } = await getFinishedGoodsCostReportApi(rows.map((row) => row.orderCode))
      const sheet = buildFgCostSheet({ rows, report: items, columnKeys: choice.columns, kinds: choice.kinds })
      downloadXlsx(`chi-phi-thanh-pham-${period.from}_${period.to}`, [sheet])
      localStorage.setItem(STORAGE_KEY, JSON.stringify(choice))
      toast.success(`Đã xuất ${rows.length} thành phẩm — ${sheet.rows.length - 1} dòng`)
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không xuất được báo cáo chi phí')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md">
      <DialogTitle>Xuất Excel chi phí thành phẩm</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Xuất {rows.length} thành phẩm đang hiện trên bảng Tồn — kỳ {excelDay(period.from)} – {excelDay(period.to)} và
            bộ lọc đang chọn. Chi phí lấy đúng giá vốn của từng đơn (NVL xuất gắn đơn − thu hồi + tiền công + chi phí
            khác), tính cho cả SL đơn.
          </Typography>

          {FG_COST_COLUMN_GROUPS.map((group) => {
            const keys = FG_COST_COLUMNS.filter((column) => column.group === group.key).map((column) => column.key)
            const all = keys.every((key) => picked.has(key))
            const some = keys.some((key) => picked.has(key))
            return (
              <Stack key={group.key} spacing={0.5}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, columnGap: 1 }}
                >
                  <CheckboxInput
                    label={<Typography variant="subtitle2">{group.label}</Typography>}
                    checked={all}
                    indeterminate={some && !all}
                    onChange={(checked) => setColumns(keys, checked)}
                    disabled={busy}
                  />
                  {group.key === 'cost' ? (
                    <Typography variant="caption" color="text.secondary" sx={{ pl: { xs: 4, sm: 0 } }}>
                      Có tick cột nhóm này thì mỗi khoản chi phí một dòng
                    </Typography>
                  ) : null}
                </Stack>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)' },
                    columnGap: 1,
                    pl: 3,
                  }}
                >
                  {FG_COST_COLUMNS.filter((column) => column.group === group.key).map((column) => (
                    <CheckboxInput
                      key={column.key}
                      label={<Typography variant="body2">{column.label}</Typography>}
                      checked={picked.has(column.key)}
                      onChange={(checked) => setColumns([column.key], checked)}
                      disabled={busy}
                    />
                  ))}
                </Box>
                {group.key === 'cost' ? (
                  <Stack direction="row" sx={{ pl: 3, flexWrap: 'wrap', columnGap: 2, alignItems: 'center' }}>
                    <Typography variant="body2" color="text.secondary" sx={{ mr: 1 }}>
                      Khoản đưa vào:
                    </Typography>
                    {FG_COST_KINDS.map((kind) => (
                      <CheckboxInput
                        key={kind.value}
                        label={<Typography variant="body2">{kind.label}</Typography>}
                        title={kind.hint}
                        checked={choice.kinds.includes(kind.value)}
                        onChange={(checked) => toggleKind(kind.value, checked)}
                        disabled={busy || !perLine}
                      />
                    ))}
                  </Stack>
                ) : null}
                <Divider sx={{ pt: 1 }} />
              </Stack>
            )
          })}

          <Typography variant="body2" color={valid ? 'text.secondary' : 'error'}>
            {!choice.columns.length
              ? 'Tick ít nhất một cột để xuất.'
              : perLine && !choice.kinds.length
                ? 'Chọn ít nhất một khoản chi phí.'
                : perLine
                  ? `Mỗi khoản chi phí một dòng — ${choice.columns.length} cột; thông tin thành phẩm lặp lại trên từng dòng.`
                  : `Mỗi thành phẩm một dòng — ${choice.columns.length} cột.`}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setChoice(DEFAULT_CHOICE)} disabled={busy} sx={{ mr: 'auto' }}>
          Về cột mặc định
        </Button>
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
