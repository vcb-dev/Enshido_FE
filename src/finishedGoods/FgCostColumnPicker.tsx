import { Box, Button, Stack, Typography } from '@mui/material'
import {
  getFinishedGoodsCostReportApi,
  type FgCostReportItem,
  type FinishedGoodsStockRow,
} from '../api/finishedGoods'
import { can, Permission, type PermissionUser } from '../auth/permissions'
import { CheckboxInput } from '../components/ui'
import type { XlsxSheet } from '../dashboard/xlsx'
import {
  buildFgCostSheet,
  exportsPerLine,
  FG_COST_ALL_KINDS,
  FG_COST_COLUMN_GROUPS,
  FG_COST_COLUMNS,
  FG_COST_DEFAULT_COLUMNS,
  FG_COST_KINDS,
  type FgCostKind,
} from './costExport'

/**
 * Sheet "Chi phí thành phẩm" trong hộp thoại Xuất Excel kiểm kê: tick có xuất không, cột nào, khoản
 * chi phí nào. Cột + khoản nhớ giữa các lần xuất; tick xuất thì không nhớ — mỗi lần mở hộp thoại luôn
 * tick sẵn (2026-12-14: kế toán xuất trên trình duyệt đã lưu bỏ tick nên mất sheet mà không biết).
 */
export type FgCostChoice = { enabled: boolean; columns: string[]; kinds: FgCostKind[] }

const STORAGE_KEY = 'enshido.fg-cost-export.v2'
/**
 * Bản trước 2026-12-11 (mỗi phiếu xuất một dòng): cột mặc định đã đổi (SL xuất / bổ sung / dùng, TL thu
 * hồi, Mã sản phẩm) nên chỉ giữ tick xuất + khoản chi phí, cột về mặc định mới.
 */
const LEGACY_STORAGE_KEY = 'enshido.fg-cost-export'

export const FG_COST_DEFAULT_CHOICE: FgCostChoice = {
  enabled: true,
  columns: FG_COST_DEFAULT_COLUMNS,
  kinds: FG_COST_ALL_KINDS,
}

/** Bỏ khoá cột / khoản không còn trong danh mục. Tick xuất luôn bật, bỏ qua giá trị đã lưu. */
export function loadFgCostChoice(): FgCostChoice {
  try {
    const current = localStorage.getItem(STORAGE_KEY)
    const legacy = current == null ? localStorage.getItem(LEGACY_STORAGE_KEY) : null
    const parsed = JSON.parse(current ?? legacy ?? 'null') as Partial<FgCostChoice> | null
    const saved = parsed && current == null ? { ...parsed, columns: undefined } : parsed
    const columns = (saved?.columns ?? []).filter((key) => FG_COST_COLUMNS.some((column) => column.key === key))
    const kinds = (saved?.kinds ?? []).filter((kind) => FG_COST_ALL_KINDS.includes(kind))
    return {
      enabled: true,
      columns: columns.length ? columns : FG_COST_DEFAULT_COLUMNS,
      kinds: kinds.length ? kinds : FG_COST_ALL_KINDS,
    }
  } catch {
    return FG_COST_DEFAULT_CHOICE
  }
}

/** Chỉ lưu cột + khoản; bỏ tick chỉ có tác dụng cho lần xuất đó. */
export function saveFgCostChoice(choice: FgCostChoice) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ columns: choice.columns, kinds: choice.kinds }))
}

/** Có tick cột nhưng không chọn khoản chi phí nào thì không xuất được. */
export function fgCostChoiceError(choice: FgCostChoice) {
  if (!choice.columns.length) return 'Chi phí thành phẩm chưa có cột nào để xuất.'
  if (exportsPerLine(choice.columns) && !choice.kinds.length) return 'Chi phí thành phẩm: chọn ít nhất một khoản chi phí.'
  return null
}

/** Báo cáo chi phí có tiền công — chỉ thủ kho và kế toán (cùng admin), khớp quyền phía BE. */
export function canExportFgCost(user: PermissionUser | null | undefined) {
  return can(user, Permission.WAREHOUSE_KEEPER) || can(user, Permission.ACCOUNTING_APPROVE)
}

/** BE nhận tối đa 3000 mã một lần. */
const REPORT_CHUNK = 1000

/** Lấy bảng giá vốn các thành phẩm rồi dựng sheet theo cột / khoản đã chọn. */
export async function fgCostSheet(rows: FinishedGoodsStockRow[], choice: FgCostChoice): Promise<XlsxSheet> {
  const codes = rows.map((row) => row.orderCode)
  const report: FgCostReportItem[] = []
  for (let i = 0; i < codes.length; i += REPORT_CHUNK) {
    const { items } = await getFinishedGoodsCostReportApi(codes.slice(i, i + REPORT_CHUNK))
    report.push(...items)
  }
  return buildFgCostSheet({ rows, report, columnKeys: choice.columns, kinds: choice.kinds })
}

export function FgCostColumnPicker({
  choice,
  disabled,
  onChange,
}: {
  choice: FgCostChoice
  disabled: boolean
  onChange: (next: FgCostChoice) => void
}) {
  const picked = new Set(choice.columns)
  const perLine = exportsPerLine(choice.columns)

  const setColumns = (keys: string[], checked: boolean) => {
    const next = new Set(choice.columns)
    for (const key of keys) {
      if (checked) next.add(key)
      else next.delete(key)
    }
    // Giữ thứ tự danh mục.
    onChange({ ...choice, columns: FG_COST_COLUMNS.map((column) => column.key).filter((key) => next.has(key)) })
  }
  const toggleKind = (kind: FgCostKind, checked: boolean) =>
    onChange({
      ...choice,
      kinds: FG_COST_ALL_KINDS.filter((value) => (value === kind ? checked : choice.kinds.includes(value))),
    })
  const grid = {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)', md: 'repeat(4, 1fr)' },
    columnGap: 1,
  }

  return (
    <Stack spacing={1} sx={{ ml: { xs: 0, sm: 3.5 }, mt: 0.5, mb: 1.5, p: 1.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', columnGap: 1, '& .MuiButton-root': { whiteSpace: 'nowrap' } }}>
        <Button
          size="small"
          onClick={() => onChange({ ...choice, columns: FG_COST_COLUMNS.map((column) => column.key) })}
          disabled={disabled}
        >
          Chọn tất cả
        </Button>
        <Button
          size="small"
          onClick={() => onChange({ ...choice, columns: FG_COST_DEFAULT_COLUMNS, kinds: FG_COST_ALL_KINDS })}
          disabled={disabled}
        >
          Về mặc định
        </Button>
        <Button size="small" onClick={() => onChange({ ...choice, columns: [] })} disabled={disabled}>
          Bỏ hết
        </Button>
      </Stack>

      {FG_COST_COLUMN_GROUPS.map((group) => {
        const keys = FG_COST_COLUMNS.filter((column) => column.group === group.key).map((column) => column.key)
        const all = keys.every((key) => picked.has(key))
        const some = keys.some((key) => picked.has(key))
        return (
          <Stack key={group.key} spacing={0.25}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              sx={{ alignItems: { xs: 'flex-start', sm: 'center' }, columnGap: 1 }}
            >
              <CheckboxInput
                label={<Typography variant="subtitle2">{group.label}</Typography>}
                checked={all}
                indeterminate={some && !all}
                onChange={(checked) => setColumns(keys, checked)}
                disabled={disabled}
              />
              {group.key === 'cost' ? (
                <Typography variant="caption" color="text.secondary" sx={{ pl: { xs: 4, sm: 0 } }}>
                  Có tick cột nhóm này thì mỗi khoản chi phí một dòng
                </Typography>
              ) : null}
            </Stack>
            <Box sx={{ ...grid, pl: 3 }}>
              {FG_COST_COLUMNS.filter((column) => column.group === group.key).map((column) => (
                <CheckboxInput
                  key={column.key}
                  label={<Typography variant="body2">{column.label}</Typography>}
                  checked={picked.has(column.key)}
                  onChange={(checked) => setColumns([column.key], checked)}
                  disabled={disabled}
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
                    disabled={disabled || !perLine}
                  />
                ))}
              </Stack>
            ) : null}
          </Stack>
        )
      })}

      <Typography variant="body2" color="text.secondary">
        {perLine
          ? 'Mỗi khoản chi phí một dòng; thông tin thành phẩm lặp lại trên từng dòng.'
          : 'Không tick cột nhóm Chi phí: mỗi thành phẩm một dòng.'}{' '}
        Chi phí theo giá vốn của đơn (NVL xuất gắn đơn − thu hồi + tiền công + chi phí khác), tính cho cả SL đơn.
      </Typography>
    </Stack>
  )
}
