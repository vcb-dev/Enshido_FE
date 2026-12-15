import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Typography } from '@mui/material'
import {
  reassignOrderWorkerApi,
  reassignSubTicketWorkerApi,
  type ReassignWorkerPayload,
  type StageEntry,
} from '../api/productionOrders'
import { CrudDialogShell, FormRow, FormSelect, FormTextField } from '../components/ui'
import { useAppForm } from '../components/ui/form/useAppForm'
import { STAGE_LABEL } from './catalog'
import { type StageWorker, workersForStage } from './stageWorkers'
import { useOrderMutation } from './useOrderMutation'

type Values = { craftsmanUserId: string; note: string }

/**
 * Thủ kho / admin "Đổi thợ" khi thợ đã nhận hàng, đang làm mà nghỉ đột xuất (khớp `reassignWorker`
 * ở BE): chuyển lượt khâu đang chạy sang thợ khác cùng khâu. Hàng / đá giữ nguyên, hao hụt cả khâu
 * tính cho thợ mới. `no` null = phiếu mẹ.
 */
export function ReassignWorkerButton({
  orderCode,
  no,
  ticketCode,
  entry,
  workers,
}: {
  orderCode: string
  no: number | null
  ticketCode: string
  /** Lượt khâu đang làm (chưa báo xong). */
  entry: StageEntry
  workers: StageWorker[]
}) {
  const [open, setOpen] = useState(false)
  const reassign = useOrderMutation(
    orderCode,
    (payload: ReassignWorkerPayload) =>
      no == null ? reassignOrderWorkerApi(orderCode, payload) : reassignSubTicketWorkerApi(orderCode, no, payload),
    'Đã đổi thợ',
  )
  const options = useMemo(
    () =>
      workersForStage(workers, entry.stage)
        .filter((worker) => worker.id !== entry.craftsmanUserId)
        .map((worker) => ({ value: worker.id, label: worker.fullName || worker.username })),
    [workers, entry.stage, entry.craftsmanUserId],
  )
  const form = useAppForm<Values>({ defaultValues: { craftsmanUserId: '', note: '' } })
  useEffect(() => {
    if (open) form.reset({ craftsmanUserId: '', note: '' })
  }, [open, form])
  const stage = STAGE_LABEL[entry.stage]
  const title = `Đổi thợ · phiếu ${ticketCode}`

  return (
    <>
      <Button size="large" variant="outlined" color="inherit" disabled={reassign.isPending} onClick={() => setOpen(true)}>
        Đổi thợ
      </Button>
      <CrudDialogShell<Values>
        open={open}
        kind="create"
        titles={{ create: title, edit: title, view: title }}
        form={form}
        onSubmit={(values) =>
          reassign.mutate(
            { craftsmanUserId: values.craftsmanUserId, note: values.note.trim() },
            { onSuccess: () => setOpen(false) },
          )
        }
        saving={reassign.isPending}
        submitDisabled={options.length === 0}
        submitLabel="Đổi thợ"
        pendingLabel="Đang đổi…"
        maxWidth="sm"
        onClose={() => setOpen(false)}
        onExited={() => undefined}
      >
        <Typography variant="body2">
          Khâu <b>{stage}</b> · thợ đang làm: <b>{entry.craftsmanName}</b>
        </Typography>
        <FormRow columns={1}>
          <FormSelect<Values>
            name="craftsmanUserId"
            label={`Thợ ${stage.toLowerCase()} làm tiếp`}
            required
            options={options}
            helperText={options.length === 0 ? `Chưa có thợ nào khác được gán khâu ${stage} ở màn Nhân sự` : undefined}
          />
        </FormRow>
        <FormTextField<Values>
          name="note"
          label="Lý do"
          required
          multiline
          minRows={2}
          maxRows={5}
          placeholder="Ví dụ: thợ nghỉ đột xuất"
          rules={{ validate: (value) => value.trim().length > 0 || 'Ghi lý do đổi thợ' }}
        />
        <Alert severity="info">
          Thủ kho thu hàng{entry.stage === 'STONE_SETTING' ? ', đá' : ''} từ {entry.craftsmanName} giao cho thợ mới. Hàng,
          đá và phiếu xuất đã ghi giữ nguyên; thợ mới làm tiếp, báo xong và QC cân như bình thường. Hao hụt và tiền
          công cả khâu tính cho thợ mới, {entry.craftsmanName} không bị tính.
        </Alert>
      </CrudDialogShell>
    </>
  )
}
