import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createMetalTypeApi,
  deleteMetalTypeApi,
  COPPER_RECOVERED_NAME,
  METAL_KIND_LABEL,
  METAL_TYPES_KEY,
  updateMetalTypeApi,
  useMetalTypes,
  type MetalKind,
  type MetalType,
  type MetalTypePayload,
} from '../api/metalTypes'
import { DataTable, RowActions, type Column } from '../components/ui'
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog'

/** Cách tính hiện trong bảng: bạc theo mã BTP, vàng theo tuổi. */
function specText(row: Pick<MetalType, 'kind' | 'btpMetal' | 'karat'>) {
  if (row.kind === 'GOLD') return `Tuổi ${row.karat ?? '—'}K · thu hồi “Vàng ${row.karat}K thu hồi”`
  if (row.kind === 'COPPER') return `BTP Đồng · thu hồi “${COPPER_RECOVERED_NAME}”`
  return `BTP ${row.btpMetal}`
}

/**
 * Loại vàng/bạc (màn Danh mục, 2026-12-03): danh sách chọn ở form Tạo đơn. Nhóm / mã BTP / tuổi
 * vàng quyết định kho BTP, kim loại thu hồi và báo cáo hao hụt nên khoá khi đã có đơn dùng; loại đã
 * có đơn không xoá được, chỉ ngừng dùng.
 */
export function MetalTypesTab() {
  const queryClient = useQueryClient()
  const metalTypes = useMetalTypes()
  const [editing, setEditing] = useState<MetalType | null>(null)
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState<MetalType | null>(null)

  const refresh = () => void queryClient.invalidateQueries({ queryKey: METAL_TYPES_KEY })

  const remove = useMutation({
    mutationFn: (row: MetalType) => deleteMetalTypeApi(row.code),
    onSuccess: (_data, row) => {
      toast.success(`Đã xoá ${row.name}`)
      setDeleting(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const columns = useMemo<Column<MetalType>[]>(
    () => [
      {
        key: 'name',
        header: 'Tên loại',
        card: 'title',
        render: (row) => <Typography sx={{ fontWeight: 700, fontSize: 'inherit' }}>{row.name}</Typography>,
      },
      { key: 'kind', header: 'Nhóm', width: 90, render: (row) => METAL_KIND_LABEL[row.kind] },
      { key: 'spec', header: 'Cách tính', render: (row) => specText(row) },
      { key: 'orders', header: 'Số đơn', width: 90, numeric: true, render: (row) => row.orderCount },
      {
        key: 'status',
        header: 'Trạng thái',
        width: 120,
        render: (row) =>
          row.isActive ? (
            <Chip size="small" color="success" variant="outlined" label="Đang dùng" />
          ) : (
            <Chip size="small" variant="outlined" label="Ngừng dùng" />
          ),
      },
      {
        key: 'actions',
        header: '',
        width: 90,
        card: 'actions',
        render: (row) => (
          <RowActions
            onEdit={() => {
              setEditing(row)
              setOpen(true)
            }}
            onDelete={() => setDeleting(row)}
            deleteDisabled={row.orderCount > 0}
            titles={{
              edit: 'Sửa',
              delete: row.orderCount > 0 ? 'Đã có đơn — sửa để Ngừng dùng thay vì xoá' : 'Xoá loại',
            }}
          />
        ),
      },
    ],
    [],
  )

  return (
    <Stack spacing={1} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="body2" color="text.secondary">
        Danh sách ô Loại vàng/bạc khi tạo đơn. Nhóm, mã BTP và tuổi vàng quyết định kho BTP, mã nhận kim loại thu hồi và báo
        cáo hao hụt Bạc / Vàng / Đồng — khoá khi đã có đơn dùng. Loại đã có đơn không xoá được, chỉ Ngừng dùng (ẩn khỏi form tạo đơn).
      </Typography>
      <DataTable
        columns={columns}
        rows={metalTypes.data ?? []}
        rowKey={(row) => row.code}
        loading={metalTypes.isLoading}
        errorText={metalTypes.error instanceof Error ? metalTypes.error.message : undefined}
        emptyText="Chưa có loại nào. Bấm Thêm loại."
        variant="grid"
        toolbar={
          <>
            <Stack sx={{ flex: 1 }} />
            <Button
              variant="contained"
              onClick={() => {
                setEditing(null)
                setOpen(true)
              }}
            >
              Thêm loại
            </Button>
          </>
        }
      />
      <MetalTypeDialog open={open} metal={editing} onClose={() => setOpen(false)} onSaved={refresh} />
      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        title="Xoá loại vàng/bạc?"
        description={deleting ? `Xoá “${deleting.name}” khỏi danh sách?` : ''}
        deleting={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Stack>
  )
}

type Draft = { name: string; kind: MetalKind; btpMetal: 'S925' | 'S999'; karat: string; isActive: boolean }

function MetalTypeDialog({
  open,
  metal,
  onClose,
  onSaved,
}: {
  open: boolean
  metal: MetalType | null
  onClose: () => void
  onSaved: () => void
}) {
  const [draft, setDraft] = useState<Draft>({ name: '', kind: 'SILVER', btpMetal: 'S925', karat: '', isActive: true })

  useEffect(() => {
    if (!open) return
    setDraft({
      name: metal?.name ?? '',
      kind: metal?.kind ?? 'SILVER',
      btpMetal: metal?.btpMetal === 'S999' ? 'S999' : 'S925',
      karat: metal?.karat != null ? String(metal.karat) : '',
      isActive: metal?.isActive ?? true,
    })
  }, [open, metal])

  // Đã có đơn dùng: nhóm / mã BTP / tuổi vàng khoá — khớp BE.
  const locked = (metal?.orderCount ?? 0) > 0
  const gold = draft.kind === 'GOLD'
  const copper = draft.kind === 'COPPER'
  const karat = Number(draft.karat)
  const karatError = gold && (!Number.isInteger(karat) || karat < 1 || karat > 24)
  const ready = draft.name.trim() !== '' && !karatError
  const set = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }))

  const save = useMutation({
    mutationFn: () => {
      const payload: MetalTypePayload = {
        name: draft.name.trim(),
        kind: draft.kind,
        ...(gold ? { karat } : copper ? { karat: null } : { btpMetal: draft.btpMetal, karat: null }),
        isActive: draft.isActive,
      }
      return metal ? updateMetalTypeApi(metal.code, payload) : createMetalTypeApi(payload)
    },
    onSuccess: (row) => {
      toast.success(metal ? `Đã lưu ${row.name}` : `Đã thêm ${row.name}`)
      onSaved()
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{metal ? `Sửa ${metal.name}` : 'Thêm loại vàng/bạc'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <TextField
            size="small"
            fullWidth
            autoFocus
            label="Tên hiển thị"
            required
            placeholder="VD: Vàng 22k"
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
            slotProps={{ htmlInput: { maxLength: 60 } }}
          />
          {locked ? (
            <Alert severity="info" sx={{ py: 0.25 }}>
              Đã có {metal!.orderCount} đơn dùng — chỉ đổi tên hoặc ngừng dùng. Cần cách tính khác thì thêm loại mới.
            </Alert>
          ) : null}
          <TextField
            select
            size="small"
            label="Nhóm"
            required
            value={draft.kind}
            disabled={locked}
            onChange={(event) => set({ kind: event.target.value as MetalKind })}
            helperText="Báo cáo hao hụt tách Bạc / Vàng / Đồng theo nhóm này"
          >
            <MenuItem value="SILVER">Bạc</MenuItem>
            <MenuItem value="GOLD">Vàng</MenuItem>
            <MenuItem value="COPPER">Đồng</MenuItem>
          </TextField>
          {copper ? (
            <Typography variant="body2" color="text.secondary">
              Phôi và hàng đạt Nguội nhập mã <b>BTP Đồng</b>; hàng lỗi, đồng thừa, mạt đồng nhập mã{' '}
              <b>{COPPER_RECOVERED_NAME}</b> (chưa có thì tự tạo). Phiếu đúc có dòng cấp Đồng, thủ kho cân nhập tay.
            </Typography>
          ) : gold ? (
            <TextField
              size="small"
              label="Tuổi vàng (K)"
              required
              type="number"
              value={draft.karat}
              disabled={locked}
              onChange={(event) => set({ karat: event.target.value.replace(/[^\d]/g, '') })}
              error={draft.karat !== '' && karatError}
              helperText={
                draft.karat !== '' && !karatError
                  ? `Vàng thu hồi nhập mã “Vàng ${karat}K thu hồi” (chưa có thì tự tạo)`
                  : 'Số K từ 1 đến 24'
              }
              slotProps={{ htmlInput: { min: 1, max: 24, step: 1 } }}
            />
          ) : (
            <TextField
              select
              size="small"
              label="Mã BTP"
              required
              value={draft.btpMetal}
              disabled={locked}
              onChange={(event) => set({ btpMetal: event.target.value as 'S925' | 'S999' })}
              helperText="Phôi sau đúc và hàng đạt Nguội nhập vào mã BTP này"
            >
              <MenuItem value="S925">BTP S925</MenuItem>
              <MenuItem value="S999">BTP S999</MenuItem>
            </TextField>
          )}
          {metal ? (
            <FormControlLabel
              control={<Switch checked={draft.isActive} onChange={(_, checked) => set({ isActive: checked })} />}
              label={draft.isActive ? 'Đang dùng' : 'Ngừng dùng — ẩn khỏi form Tạo đơn'}
            />
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" disabled={!ready || save.isPending} loading={save.isPending} onClick={() => save.mutate()}>
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  )
}
