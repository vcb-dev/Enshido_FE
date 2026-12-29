import { useEffect } from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import type { ApproveIntakePayload, IntakeOrder } from '../api/intakeOrders'
import { DialogForm, FormCheckbox } from '../components/ui'
import { filingPointsPayload } from './filingPoints'
import { FilingPointsField } from './FilingPointsField'

type Values = { hasMold: boolean; filingPoints: string }

const EMPTY: Values = { hasMold: false, filingPoints: '' }

type ApproveIntakeDialogProps = {
  order: IntakeOrder | null
  saving: boolean
  onClose: () => void
  onConfirm: (payload: ApproveIntakePayload) => void
}

export function ApproveIntakeDialog({ order, saving, onClose, onConfirm }: ApproveIntakeDialogProps) {
  const form = useAppForm<Values>({ defaultValues: EMPTY })
  const hasMold = useWatch({ control: form.control, name: 'hasMold' })

  useEffect(() => {
    if (order) form.reset(EMPTY)
  }, [order, form])

  return (
    <Dialog open={Boolean(order)} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Duyệt đơn {order?.code ?? ''}</DialogTitle>
      <DialogForm
        form={form}
        onSubmit={(values) =>
          onConfirm({ hasMold: values.hasMold, filingPoints: filingPointsPayload(values.filingPoints) })
        }
      >
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {order ? (
              <Typography variant="body2">
                Sản phẩm: <strong>{order.productName?.trim() || '—'}</strong>
                {order.qty ? ` · SL ${order.qty}` : null}
              </Typography>
            ) : null}
            <FormCheckbox<Values> name="hasMold" label="Đã có khuôn" disabled={saving} />
            <Typography variant="body2" color="text.secondary">
              {hasMold ? 'Bỏ qua bước 3D.' : 'Cần vẽ 3D trước khi đúc.'}
            </Typography>
            <FilingPointsField<Values> name="filingPoints" disabled={saving} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" disabled={saving || !order}>
            {saving ? 'Đang duyệt…' : 'Xác nhận duyệt'}
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
