import { useEffect } from 'react'
import { Typography } from '@mui/material'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller } from 'react-hook-form'
import { toast } from 'sonner'
import {
  createCashEntryApi,
  updateCashEntryApi,
  type CashCategory,
  type CashEntry,
  type CashEntryPayload,
} from '../api/accounting'
import { CrudDialogShell, DateField, FormMoneyField, FormRow, FormSelect, FormTextField, useAppForm } from '../components/ui'
import { todayKey } from '../dashboard/lossReport'
import { CASH_CATEGORIES, isLegacy, moneyShort } from './accounting'

type Values = {
  entryDate: string
  category: CashCategory | ''
  amount: string
  description: string
  partnerName: string
  editReason?: string
}

const OPTIONS = CASH_CATEGORIES.filter((item) => !item.legacy).map((item) => ({
  value: item.value,
  label: `${item.income ? 'Thu' : 'Chi'}: ${item.label}`,
}))

const valuesOf = (entry: CashEntry | null): Values => ({
  entryDate: entry?.entryDate ?? todayKey(),
  // Khoản mục cũ không dùng nữa: sửa thì phải chọn lại.
  category: entry && !isLegacy(entry.category) ? entry.category : '',
  amount: entry ? String(entry.amount) : '',
  description: entry?.description ?? '',
  partnerName: entry?.partnerName ?? '',
})

/** Ghi / sửa một khoản trong sổ thu chi. `entry` trống = khoản mới. */
export function CashEntryDialog({ open, entry, onClose }: { open: boolean; entry: CashEntry | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const form = useAppForm<Values>({ defaultValues: valuesOf(entry) })
  const { reset } = form
  useEffect(() => {
    if (open) reset(valuesOf(entry))
  }, [open, entry, reset])

  const save = useMutation({
    mutationFn: async (values: Values) => {
      const payload: CashEntryPayload = {
        entryDate: values.entryDate,
        category: values.category as CashCategory,
        amount: Number(values.amount),
        description: values.description.trim(),
        partnerName: values.partnerName.trim() || null,
      }
      return entry
        ? updateCashEntryApi(entry.id, { ...payload, editReason: values.editReason ?? '' })
        : createCashEntryApi(payload)
    },
    onSuccess: (_, values) => {
      toast.success(`${entry ? 'Đã sửa' : 'Đã ghi'} khoản ${moneyShort(Number(values.amount))}`)
      void queryClient.invalidateQueries({ queryKey: ['accounting'] })
      if (entry) void queryClient.invalidateQueries({ queryKey: ['edit-logs', 'cash_entry', entry.id] })
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const { control } = form
  return (
    <CrudDialogShell
      open={open}
      kind={entry ? 'edit' : 'create'}
      titles={{ create: 'Ghi thu chi', edit: 'Sửa khoản thu chi', view: 'Khoản thu chi' }}
      form={form}
      onSubmit={(values) => save.mutate(values)}
      saving={save.isPending}
      onClose={onClose}
      onExited={() => save.reset()}
      maxWidth="sm"
      submitLabel={entry ? 'Lưu' : 'Ghi sổ'}
      pendingLabel="Đang lưu…"
      editLog={entry ? { entityType: 'cash_entry', entityId: entry.id } : undefined}
    >
      <Typography variant="body2" color="text.secondary">
        Tiền bán hàng, tiền sửa chữa và tiền mua NVL, vật tư, dụng cụ đã tự tính từ phiếu xuất, Kho sửa chữa và phiếu
        nhập kho. Ghi thêm ở đây sẽ bị tính hai lần.
      </Typography>
      <FormRow>
        <FormSelect name="category" control={control} label="Khoản mục" options={OPTIONS} required size="small" fullWidth />
        <Controller
          name="entryDate"
          control={control}
          rules={{
            validate: (value) =>
              !value ? 'Chọn ngày' : value > todayKey() ? 'Không ghi cho ngày chưa tới' : true,
          }}
          render={({ field, fieldState }) => (
            <DateField
              size="small"
              fullWidth
              required
              label="Ngày"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={Boolean(fieldState.error)}
              helperText={fieldState.error?.message}
              slotProps={{ htmlInput: { max: todayKey() } }}
            />
          )}
        />
      </FormRow>
      <FormMoneyField
        name="amount"
        control={control}
        label="Số tiền (đ)"
        required
        size="small"
        fullWidth
        rules={{
          validate: (value) => {
            const amount = Number(value)
            if (!(amount > 0)) return 'Số tiền phải lớn hơn 0'
            return amount <= 100_000_000_000 || 'Số tiền quá lớn'
          },
        }}
      />
      <FormTextField
        name="description"
        control={control}
        label="Nội dung"
        placeholder="Tiền thuê mặt bằng tháng 12"
        required
        size="small"
        fullWidth
        slotProps={{ htmlInput: { maxLength: 500 } }}
      />
      <FormTextField
        name="partnerName"
        control={control}
        label="Người trả / người nhận tiền"
        size="small"
        fullWidth
        slotProps={{ htmlInput: { maxLength: 200 } }}
      />
    </CrudDialogShell>
  )
}
