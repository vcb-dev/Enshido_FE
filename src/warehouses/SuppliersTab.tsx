import { useEffect, useMemo, useState } from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  createSupplierApi,
  deleteSupplierApi,
  getSuppliersApi,
  updateSupplierApi,
  type Supplier,
} from '../api/suppliers'
import { DataTable, RowActions, SearchInput, type Column } from '../components/ui'
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog'

const QUERY_KEY = ['suppliers']

/**
 * Nhà cung cấp (màn Danh mục): danh sách cho ô NCC trên phiếu nhập kho. Phiếu nhập giữ tên NCC lúc
 * nhập nên đổi tên chỉ áp cho phiếu sau; NCC đã có phiếu nhập thì không xoá được.
 */
export function SuppliersTab() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const suppliers = useQuery({ queryKey: QUERY_KEY, queryFn: getSuppliersApi })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    // Ô NCC trên form nhập kho đọc từ lookups.
    void queryClient.invalidateQueries({ queryKey: ['inventory-lookups'] })
  }

  const remove = useMutation({
    mutationFn: (row: Supplier) => deleteSupplierApi(row.id),
    onSuccess: (_data, row) => {
      toast.success(`Đã xoá NCC ${row.name}`)
      setDeleting(null)
      refresh()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (suppliers.data ?? []).filter((row) => !needle || row.name.toLowerCase().includes(needle))
  }, [suppliers.data, search])

  const columns = useMemo<Column<Supplier>[]>(
    () => [
      {
        key: 'name',
        header: 'Tên NCC',
        card: 'title',
        render: (row) => <Typography sx={{ fontWeight: 700, fontSize: 'inherit' }}>{row.name}</Typography>,
      },
      { key: 'count', header: 'Số phiếu nhập', width: 130, numeric: true, render: (row) => row._count.inbounds },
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
            deleteDisabled={row._count.inbounds > 0}
            titles={{
              edit: 'Đổi tên',
              delete: row._count.inbounds > 0 ? 'NCC đã có phiếu nhập, không xoá được' : 'Xoá NCC',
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
        Dùng cho ô NCC khi nhập kho. Đổi tên chỉ áp cho phiếu nhập về sau; NCC đã có phiếu nhập thì không xoá được.
      </Typography>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        loading={suppliers.isLoading}
        errorText={suppliers.error instanceof Error ? suppliers.error.message : undefined}
        emptyText={search.trim() ? 'Không có NCC khớp tìm kiếm.' : 'Chưa có NCC. Bấm Thêm NCC.'}
        variant="grid"
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder="Tìm tên NCC…" />
            <Stack sx={{ flex: 1 }} />
            <Button
              variant="contained"
              onClick={() => {
                setEditing(null)
                setOpen(true)
              }}
            >
              Thêm NCC
            </Button>
          </>
        }
      />
      <SupplierDialog open={open} supplier={editing} onClose={() => setOpen(false)} onSaved={refresh} />
      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        title="Xoá NCC?"
        description={deleting ? `Xoá “${deleting.name}” khỏi danh sách NCC?` : ''}
        deleting={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Stack>
  )
}

function SupplierDialog({
  open,
  supplier,
  onClose,
  onSaved,
}: {
  open: boolean
  supplier: Supplier | null
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')

  useEffect(() => {
    if (open) setName(supplier?.name ?? '')
  }, [open, supplier])

  const ready = name.trim() !== '' && name.trim() !== supplier?.name
  const save = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim() }
      return supplier ? updateSupplierApi(supplier.id, payload) : createSupplierApi(payload)
    },
    onSuccess: (row) => {
      toast.success(supplier ? `Đã đổi tên NCC thành ${row.name}` : `Đã thêm NCC ${row.name}`)
      onSaved()
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{supplier ? `Sửa NCC ${supplier.name}` : 'Thêm nhà cung cấp'}</DialogTitle>
      <DialogContent dividers>
        <TextField
          size="small"
          fullWidth
          autoFocus
          label="Tên NCC"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && ready && !save.isPending) save.mutate()
          }}
          helperText={
            supplier && supplier._count.inbounds > 0
              ? `${supplier._count.inbounds} phiếu nhập cũ vẫn giữ tên cũ.`
              : undefined
          }
          slotProps={{ htmlInput: { maxLength: 120 } }}
        />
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
