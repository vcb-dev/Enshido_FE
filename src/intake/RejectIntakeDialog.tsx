import { useEffect } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { useAppForm } from '../components/ui/form/useAppForm'
import type { IntakeOrder } from '../api/intakeOrders'
import { DialogForm, FormTextField } from '../components/ui'

type Values = { reason: string }

type RejectIntakeDialogProps = {
  order: IntakeOrder | null
  /** `cancel`: huỷ đơn đã duyệt khi chưa đúc — cùng hộp, khác chữ. */
  mode?: 'reject' | 'cancel'
  saving: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
}

export function RejectIntakeDialog({ order, mode = 'reject', saving, onClose, onConfirm }: RejectIntakeDialogProps) {
  const cancel = mode === 'cancel'
  const form = useAppForm<Values>({ defaultValues: { reason: '' } })

  useEffect(() => {
    if (order) form.reset({ reason: '' })
  }, [order, form])

  return (
    <Dialog open={Boolean(order)} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {cancel ? 'Huỷ đơn' : 'Từ chối đơn'} {order?.code ?? ''}
      </DialogTitle>
      <DialogForm form={form} onSubmit={(values) => onConfirm(values.reason.trim())}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {order ? (
              <Typography variant="body2">
                Sản phẩm: <strong>{order.productName?.trim() || '—'}</strong>
              </Typography>
            ) : null}
            {cancel ? (
              <Alert severity="warning">
                Đơn chưa đúc nên chỉ đổi trạng thái sang Từ chối (lý do "Huỷ đơn…"), không động kho. SX
                SLL thì huỷ luôn các lô đã tách còn ở bước sáp. Sáp đã in / bơm bỏ đi ngoài phần mềm.
              </Alert>
            ) : null}
            <FormTextField<Values>
              name="reason"
              label={cancel ? 'Lý do huỷ' : 'Lý do từ chối'}
              multiline
              minRows={2}
              maxRows={5}
              size="small"
              fullWidth
              disabled={saving}
              placeholder="Tuỳ chọn — ghi rõ lý do để tra cứu sau"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant="contained"
            color="error"
            disabled={saving || !order}
          >
            {saving ? 'Đang xử lý…' : cancel ? 'Xác nhận huỷ đơn' : 'Xác nhận từ chối'}
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
