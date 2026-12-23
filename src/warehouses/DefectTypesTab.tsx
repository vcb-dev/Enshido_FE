import { useEffect, useMemo, useState } from 'react'
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createDefectTypeApi,
  DEFECT_TYPES_KEY,
  deleteDefectTypeApi,
  updateDefectTypeApi,
  useDefectTypes,
  type DefectType,
} from '../api/defectTypes'
import { DataTable, RowActions, type Column } from '../components/ui'
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog'

/** Loại lỗi (màn Danh mục, 2026-12-23): ô chọn khi QC / thủ kho ghi hàng lỗi, gom biểu đồ Lỗi theo loại. */
export function DefectTypesTab() {
  const queryClient = useQueryClient()
  const types = useDefectTypes()
  const [editing, setEditing] = useState<DefectType | null>(null)
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState<DefectType | null>(null)
  const refresh = () => void queryClient.invalidateQueries({ queryKey: DEFECT_TYPES_KEY })

  const remove = useMutation({
    mutationFn: (row: DefectType) => deleteDefectTypeApi(row.id),
    onSuccess: (_data, row) => {
      toast.success(`Đã xoá ${row.name}`)
      setDeleting(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const columns = useMemo<Column<DefectType>[]>(
    () => [
      { key: 'sortOrder', header: 'Thứ tự', width: 90 },
      { key: 'name', header: 'Loại lỗi' },
      { key: 'usedCount', header: 'Lượt đã ghi', width: 130 },
      {
        key: 'isActive',
        header: 'Trạng thái',
        width: 140,
        render: (row) => (
          <Chip
            size="small"
            variant="outlined"
            color={row.isActive ? 'success' : 'default'}
            label={row.isActive ? 'Đang dùng' : 'Ngừng dùng'}
          />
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
            deleteDisabled={row.usedCount > 0}
            titles={{
              edit: 'Sửa',
              delete: row.usedCount > 0 ? 'Đã có lượt lỗi — sửa để Ngừng dùng thay vì xoá' : 'Xoá loại',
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
        Danh sách ô Loại lỗi khi QC nhận lại hàng và khi thủ kho báo lỗi đúc. Màn Tổng quan xưởng gom số lỗi theo danh
        sách này. Loại đã ghi không xoá được, chỉ Ngừng dùng.
      </Typography>
      <DataTable
        columns={columns}
        rows={types.data ?? []}
        rowKey={(row) => row.id}
        loading={types.isLoading}
        errorText={types.error instanceof Error ? types.error.message : undefined}
        emptyText="Chưa có loại lỗi nào. Bấm Thêm loại lỗi."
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
              Thêm loại lỗi
            </Button>
          </>
        }
      />
      <DefectTypeDialog open={open} type={editing} onClose={() => setOpen(false)} onSaved={refresh} />
      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        title="Xoá loại lỗi?"
        description={deleting ? `Xoá “${deleting.name}” khỏi danh sách?` : ''}
        deleting={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Stack>
  )
}

function DefectTypeDialog({
  open,
  type,
  onClose,
  onSaved,
}: {
  open: boolean
  type: DefectType | null
  onClose: () => void
  onSaved: () => void
}) {
  const [draft, setDraft] = useState({ name: '', sortOrder: '', isActive: true })
  useEffect(() => {
    if (!open) return
    setDraft({ name: type?.name ?? '', sortOrder: type ? String(type.sortOrder) : '', isActive: type?.isActive ?? true })
  }, [open, type])

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: draft.name.trim(),
        ...(draft.sortOrder !== '' ? { sortOrder: Number(draft.sortOrder) } : {}),
        isActive: draft.isActive,
      }
      return type ? updateDefectTypeApi(type.id, payload) : createDefectTypeApi(payload)
    },
    onSuccess: (row) => {
      toast.success(type ? `Đã lưu ${row.name}` : `Đã thêm ${row.name}`)
      onSaved()
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{type ? `Sửa ${type.name}` : 'Thêm loại lỗi'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <TextField
            size="small"
            fullWidth
            autoFocus
            label="Tên loại lỗi"
            required
            placeholder="VD: Móp cạnh"
            value={draft.name}
            onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
            slotProps={{ htmlInput: { maxLength: 60 } }}
          />
          <TextField
            size="small"
            fullWidth
            label="Thứ tự"
            placeholder="Để trống = xếp cuối"
            value={draft.sortOrder}
            onChange={(event) => setDraft((prev) => ({ ...prev, sortOrder: event.target.value.replace(/[^\d]/g, '').slice(0, 4) }))}
            slotProps={{ htmlInput: { inputMode: 'numeric' } }}
          />
          {type ? (
            <FormControlLabel
              control={
                <Switch
                  checked={draft.isActive}
                  onChange={(_, checked) => setDraft((prev) => ({ ...prev, isActive: checked }))}
                />
              }
              label={draft.isActive ? 'Đang dùng' : 'Ngừng dùng — ẩn khỏi ô Loại lỗi'}
            />
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button
          variant="contained"
          disabled={!draft.name.trim() || save.isPending}
          loading={save.isPending}
          onClick={() => save.mutate()}
        >
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  )
}
