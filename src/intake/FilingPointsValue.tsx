import { useEffect, useState } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack } from '@mui/material'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { setFilingPointsApi } from '../api/intakeOrders'
import { useAuth } from '../auth/AuthContext'
import { can, Permission } from '../auth/permissions'
import { DialogForm, EditReasonBlock } from '../components/ui'
import { useAppForm } from '../components/ui/form/useAppForm'
import { filingPointsPayload, formatFilingPoints } from './filingPoints'
import { FilingPointsField } from './FilingPointsField'

type Values = { filingPoints: string }

type FilingPointsValueProps = {
  orderId: string
  /** Mã đơn hàng (DH…) — nhật ký điểm ghi theo mã này. */
  orderCode: string
  points: string | null | undefined
}

/**
 * Điểm khâu Nguội của đơn đã duyệt, kèm nút nhập / sửa cho người có quyền duyệt đơn. Đơn duyệt lúc
 * chưa có điểm (và đơn cũ) nhập bổ sung ở đây; mỗi lần sửa ghi nhật ký điểm cũ → điểm mới.
 */
export function FilingPointsValue({ orderId, orderCode, points }: FilingPointsValueProps) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  // Hộp chi tiết giữ bản chụp của đơn lúc mở: hiện ngay số vừa lưu tới khi có bản mới.
  const [saved, setSaved] = useState<{ orderId: string; from: typeof points; value: string | null } | null>(null)
  const current = saved && saved.orderId === orderId && saved.from === points ? saved.value : (points ?? null)
  const form = useAppForm<Values>({ defaultValues: { filingPoints: '' } })

  useEffect(() => {
    if (open) form.reset({ filingPoints: current ?? '' })
    // Chỉ điền lại lúc mở hộp, không đè lên số đang gõ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const save = useMutation({
    mutationFn: (value: number | null) => setFilingPointsApi(orderId, value),
    onSuccess: ({ filingPoints }) => {
      setSaved({ orderId, from: points, value: filingPoints })
      setOpen(false)
      for (const key of ['intake-orders', 'production-orders', 'production-order']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
      void queryClient.invalidateQueries({ queryKey: ['edit-logs', 'filing_points', orderCode] })
      toast.success(filingPoints == null ? `Đã xoá điểm — ${orderCode}` : `Đã lưu điểm — ${orderCode}`)
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      <Box component="span" sx={current == null ? { color: 'text.secondary' } : undefined}>
        {formatFilingPoints(current)}
      </Box>
      {can(user, Permission.INTAKE_APPROVE) ? (
        <Button size="small" onClick={() => setOpen(true)} sx={{ minWidth: 0, py: 0 }}>
          {current == null ? 'Nhập điểm' : 'Sửa điểm'}
        </Button>
      ) : null}
      <Dialog open={open} onClose={save.isPending ? undefined : () => setOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Điểm khâu Nguội — {orderCode}</DialogTitle>
        <DialogForm form={form} onSubmit={(values) => save.mutate(filingPointsPayload(values.filingPoints))}>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <FilingPointsField<Values>
                name="filingPoints"
                autoFocus
                disabled={save.isPending}
                helperText="Tính cho 1 sản phẩm. Áp cho cả lô tách và lệnh bù của đơn; để trống rồi lưu là xoá điểm."
              />
              <EditReasonBlock
                entityType="filing_points"
                entityId={open ? orderCode : null}
                reason=""
                onReasonChange={() => undefined}
                readOnly
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setOpen(false)} disabled={save.isPending}>
              Hủy
            </Button>
            <Button type="submit" variant="contained" disabled={save.isPending}>
              {save.isPending ? 'Đang lưu…' : 'Lưu điểm'}
            </Button>
          </DialogActions>
        </DialogForm>
      </Dialog>
    </Box>
  )
}
