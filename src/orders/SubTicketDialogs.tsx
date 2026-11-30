import { useEffect, useMemo, useRef } from 'react'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { Controller, useFieldArray, useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import { useQuery } from '@tanstack/react-query'
import { listNvlOptionsApi, type NvlOption, type OrderImage, type StageImage } from '../api/productionOrders'
import AddIcon from '@mui/icons-material/Add'
import { createFilterOptions } from '@mui/material/Autocomplete'
import type {
  ProductionOrderDetail,
  StageCode,
  SubTicket,
  SubTicketPayload,
} from '../api/productionOrders'
import { ctToGram, formatQty } from '../api/inventory'
import { CrudDialogShell, DialogForm, FormQtyField, FormRow, FormSelect, FormTextField, TrashIcon } from '../components/ui'
import { isInStage, skipsStone, STAGE_LABEL, STAGES } from './catalog'
import { evenSplit } from './evenSplit'
import { FormImageField } from './FormImageField'
import { type StageWorker, workersForStage } from './stageWorkers'
import { StoneEstimateNote } from './StoneEstimateNote'
import { sizeOptionsOf, sizeSplitSuggestion } from '../intake/model3dVariants'
import { STONE_PHOTO_LABEL, STONE_PHOTO_REQUIRED, stonePhotosPayload, useUploadingByKey } from './stonePhotos'

// ---------------------------------------------------------------- Tạo / sửa phiếu con

type TicketValues = { qty: string; note: string; sizeLabel: string }

type SplitRow = { qty: string; note: string; sizeLabel: string }

type SplitValues = { rows: SplitRow[] }

/** Chia lần đầu thành ít nhất hai phiếu; lưu nguyên khối để không bao giờ sinh một phiếu lẻ. */
export function SplitSubTicketsDialog({
  open,
  order,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  order: ProductionOrderDetail
  saving: boolean
  onClose: () => void
  onSave: (tickets: SubTicketPayload[]) => void
}) {
  const form = useAppForm<SplitValues>({ defaultValues: { rows: [] } })
  const { fields, replace } = useFieldArray({ control: form.control, name: 'rows' })
  const seeded = useRef(false)
  // Gợi ý theo các dòng file 3D (mỗi size một phiếu); thủ kho sửa số lượng / size tuỳ ý.
  const suggestion = useMemo(() => sizeSplitSuggestion(order), [order])
  const sizeOptions = useMemo(() => sizeOptionsOf(order.model3dVariants), [order.model3dVariants])
  const suggestedRows = (): SplitRow[] =>
    suggestion
      ? suggestion.map((row) => ({ qty: String(row.qty), note: '', sizeLabel: row.sizeLabel }))
      : evenSplit(order.qty, 2).map((qty) => ({ qty: qty > 0 ? String(qty) : '', note: '', sizeLabel: '' }))

  useEffect(() => {
    if (!open) {
      seeded.current = false
      return
    }
    if (seeded.current) return
    seeded.current = true
    form.reset({ rows: suggestedRows() })
  }, [open, order.qty, form])

  /** Thêm / xoá phiếu thì chia đều lại số lượng cho mọi phiếu (giữ ghi chú + size); người dùng chỉnh sau. */
  const resplit = (next: SplitRow[]) =>
    evenSplit(order.qty, next.length).map((qty, index) => ({
      note: next[index].note,
      sizeLabel: next[index].sizeLabel,
      qty: qty > 0 ? String(qty) : '',
    }))

  const rows = useWatch({ control: form.control, name: 'rows' }) ?? []
  const totalQty = rows.reduce((sum, row) => sum + Number(row.qty || 0), 0)
  const invalidRow = rows.some((row) => !Number.isInteger(Number(row.qty)) || Number(row.qty) < 1)
  const invalidTotals = totalQty > order.qty
  const canSubmit = rows.length >= 2 && !invalidRow && !invalidTotals
  /** Đối chiếu SL đã chia theo từng size với file 3D — chỉ nhắc, không chặn. */
  const sizeTally = suggestion
    ? suggestion.map((target) => {
        const key = target.sizeLabel.trim().toLowerCase()
        const done = rows
          .filter((row) => (row.sizeLabel ?? '').trim().toLowerCase() === key)
          .reduce((sum, row) => sum + Number(row.qty || 0), 0)
        return { label: target.sizeLabel || '—', done, want: target.qty }
      })
    : []
  const sizeListId = `split-sizes-${order.code}`

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Chia đơn {order.code} thành phiếu con</DialogTitle>
      <DialogForm
        form={form}
        onSubmit={(values) =>
          onSave(
            values.rows.map((row) => ({
              qty: Number(row.qty),
              note: row.note.trim() || undefined,
              sizeLabel: row.sizeLabel.trim() || null,
            })),
          )
        }
      >
        <DialogContent sx={{ pt: '8px !important' }}>
          <Alert severity="info" sx={{ mb: 1.5 }}>
            Chia từ 2 phiếu trở lên. Một thợ làm cả đơn thì giao thẳng trên phiếu mẹ.
            {suggestion ? (
              <>
                {' '}Đơn có nhiều file 3D theo size — đã gợi ý mỗi size một phiếu (
                {suggestion.map((row) => `${row.sizeLabel || '—'} × ${row.qty}`).join(', ')}). Chia lại thế nào tuỳ thủ
                kho, nhớ ghi Size cho từng phiếu.
              </>
            ) : null}
          </Alert>
          {sizeOptions.length > 0 ? (
            <datalist id={sizeListId}>
              {sizeOptions.map((label) => (
                <option key={label} value={label} />
              ))}
            </datalist>
          ) : null}
          <Stack spacing={1}>
            {fields.map((field, index) => (
              <Box
                key={field.id}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr 1fr', sm: '64px 1.2fr 0.8fr 1.4fr auto' },
                  gap: 1,
                  alignItems: 'start',
                  p: 1,
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 1,
                }}
              >
                <Typography variant="body2" sx={{ fontWeight: 700, pt: 1.25 }}>
                  Phiếu {index + 1}
                </Typography>
                <FormTextField<SplitValues>
                  name={`rows.${index}.sizeLabel`}
                  size="small"
                  label="Size"
                  placeholder={sizeOptions[0] ?? 'VD: Size 10'}
                  slotProps={{ htmlInput: { maxLength: 100, list: sizeOptions.length > 0 ? sizeListId : undefined } }}
                />
                <FormTextField<SplitValues>
                  name={`rows.${index}.qty`}
                  size="small"
                  type="number"
                  label="Số lượng"
                  slotProps={{ htmlInput: { min: 1 } }}
                />
                <FormTextField<SplitValues>
                  name={`rows.${index}.note`}
                  size="small"
                  label="Ghi chú"
                  slotProps={{ htmlInput: { maxLength: 500 } }}
                />
                <Button
                  size="small"
                  color="error"
                  disabled={fields.length <= 2}
                  onClick={() => replace(resplit(form.getValues('rows').filter((_, rowIndex) => rowIndex !== index)))}
                  sx={{ mt: 0.5 }}
                >
                  Xóa
                </Button>
              </Box>
            ))}
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1.25, justifyContent: 'space-between' }}>
            <Button
              size="small"
              // Mỗi phiếu ít nhất 1 sp nên không thêm quá số lượng đơn.
              disabled={fields.length >= order.qty}
              onClick={() => replace(resplit([...form.getValues('rows'), { qty: '', note: '', sizeLabel: '' }]))}
            >
              Thêm phiếu
            </Button>
            {suggestion ? (
              <Button size="small" disabled={saving} onClick={() => replace(suggestedRows())}>
                Chia lại theo size
              </Button>
            ) : null}
            <Typography variant="body2" color={invalidTotals ? 'error.main' : 'text.secondary'}>
              Đã chia {totalQty}/{order.qty} sp
            </Typography>
          </Stack>
          {sizeTally.length > 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
              Theo size:{' '}
              {sizeTally.map((row, index) => (
                <Box
                  key={row.label}
                  component="span"
                  sx={{ color: row.done === row.want ? 'success.main' : 'warning.main', fontWeight: 600 }}
                >
                  {index > 0 ? ' · ' : ''}
                  {row.label} {row.done}/{row.want}
                </Box>
              ))}
            </Typography>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" disabled={!canSubmit} loading={saving}>
            Tạo {rows.length} phiếu
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}

/** Phần số lượng còn chưa chia (không tính phiếu đang sửa). */
export function remainingSplit(order: ProductionOrderDetail, exceptId?: string) {
  const others = order.subTickets.filter((ticket) => ticket.id !== exceptId)
  return { qty: order.qty - others.reduce((sum, ticket) => sum + ticket.qty, 0) }
}

/** Chia một phần số lượng của đơn thành phiếu con cho thợ. */
export function SubTicketFormDialog({
  open,
  order,
  ticket,
  saving,
  onClose,
  onExited,
  onSave,
}: {
  open: boolean
  order: ProductionOrderDetail
  /** null = tạo phiếu mới. */
  ticket: SubTicket | null
  saving: boolean
  onClose: () => void
  onExited: () => void
  onSave: (payload: SubTicketPayload) => void
}) {
  const form = useAppForm<TicketValues>({ defaultValues: { qty: '', note: '', sizeLabel: '' } })
  const sizeOptions = useMemo(() => sizeOptionsOf(order.model3dVariants), [order.model3dVariants])
  const remaining = useMemo(() => remainingSplit(order, ticket?.id), [order, ticket])
  const locked = Boolean(ticket && ticket.entryCount > 0)
  const qtyValue = useWatch({ control: form.control, name: 'qty' })
  const siblingTickets = ticket
    ? order.subTickets.filter((row) => row.id !== ticket.id).sort((left, right) => left.no - right.no)
    : []
  const proposedQty = Number(qtyValue || ticket?.qty || 0)
  const siblingQty = Math.max(0, order.qty - proposedQty)
  const siblingSplit = evenSplit(siblingQty, siblingTickets.length)
  const siblingSplitSummary = siblingSplit.length
    ? siblingSplit.every((qty) => qty === siblingSplit[0])
      ? `${siblingSplit[0]} sp/phiếu`
      : `${Math.min(...siblingSplit)}–${Math.max(...siblingSplit)} sp/phiếu (phần dư vào các phiếu đầu)`
    : ''
  const maxEditableQty = ticket ? order.qty - siblingTickets.length : remaining.qty
  const hasStartedSibling = Boolean(
    ticket && order.subTickets.some(
      (row) => row.id !== ticket.id && (row.entryCount > 0 || row.outcome != null),
    ),
  )
  const hasPendingStoneSetting = Boolean(
    ticket && order.subTickets.some((row) => row.pendingStage === 'STONE_SETTING'),
  )
  const quantityReadOnly = locked || hasStartedSibling || hasPendingStoneSetting

  // Nạp form một lần mỗi lần mở. Trang đơn tự làm mới định kỳ; `remaining` đổi theo mỗi lần
  // có ai đó đổi đơn, nạp lại theo nó là xoá mất số người dùng đang gõ.
  const seeded = useRef(false)
  useEffect(() => {
    if (!open) {
      seeded.current = false
      return
    }
    if (seeded.current) return
    seeded.current = true
    form.reset(
      ticket
        ? { qty: String(ticket.qty), note: ticket.note ?? '', sizeLabel: ticket.sizeLabel ?? '' }
        : {
            // Gợi ý phần còn lại — chia phiếu cuối cùng không phải tự tính.
            qty: remaining.qty > 0 ? String(remaining.qty) : '',
            note: '',
            sizeLabel: '',
          },
    )
  }, [open, ticket, remaining, form])

  const title = ticket
    ? `Sửa phiếu${order.subTickets.length > 1 ? ' con' : ''} ${ticket.code}`
    : `Tạo phiếu con cho đơn ${order.code}`

  return (
    <CrudDialogShell<TicketValues>
      open={open}
      kind={ticket ? 'edit' : 'create'}
      titles={{ create: title, edit: title, view: title }}
      form={form}
      onSubmit={(values) =>
        onSave({ qty: Number(values.qty), note: values.note.trim(), sizeLabel: values.sizeLabel.trim() || null })
      }
      saving={saving}
      submitLabel={ticket ? 'Lưu' : 'Tạo phiếu'}
      maxWidth="xs"
      onClose={onClose}
      onExited={onExited}
    >
      <Alert severity="info" sx={{ mt: 1, py: 0 }}>
        {ticket ? (
          quantityReadOnly ? (
            <>Đơn {order.qty} sp · Số lượng đang được giữ nguyên.</>
          ) : siblingTickets.length > 0 ? (
            <>
              Đơn {order.qty} sp · Sau khi lưu, {siblingTickets.length} phiếu còn lại sẽ chia đều {siblingQty} sp (
              {siblingSplitSummary}).
            </>
          ) : (
            <>Đơn {order.qty} sp · Phiếu này sẽ nhận toàn bộ số lượng còn lại.</>
          )
        ) : (
          <>Đơn {order.qty} sp · còn chưa chia: <b>{remaining.qty} sp</b></>
        )}
      </Alert>
      {locked ? (
        <Typography variant="body2" color="text.secondary">
          Phiếu đã giao khâu nên chỉ sửa được ghi chú.
        </Typography>
      ) : null}
      {!locked && hasStartedSibling ? (
        <Alert severity="warning" sx={{ py: 0 }}>
          Phiếu con khác đã bắt đầu làm nên không thể chia lại số lượng; bạn vẫn có thể sửa ghi chú.
        </Alert>
      ) : null}
      {!locked && !hasStartedSibling && hasPendingStoneSetting ? (
        <Alert severity="warning" sx={{ py: 0 }}>
          Có phiếu đang được chỉ định Vào đá và giữ đá nên không thể chia lại số lượng; bạn vẫn có thể sửa ghi chú.
        </Alert>
      ) : null}
      <FormRow columns={1}>
        <FormTextField<TicketValues>
          name="qty"
          label="Số lượng (sp)"
          type="number"
          required
          readOnly={quantityReadOnly}
          slotProps={{ htmlInput: { min: 1, max: maxEditableQty } }}
          rules={{
            validate: (value) => {
              const qty = Number(value)
              if (!Number.isInteger(qty) || qty < 1) return 'Số lượng phải từ 1'
              if (qty > maxEditableQty) {
                return ticket
                  ? `Phải để lại ít nhất 1 sp cho mỗi phiếu còn lại (tối đa ${maxEditableQty})`
                  : `Còn ${remaining.qty} sp chưa chia`
              }
              return true
            },
          }}
        />
      </FormRow>
      <FormTextField<TicketValues>
        name="sizeLabel"
        label="Size"
        helperText={sizeOptions.length > 0 ? `Size theo file 3D: ${sizeOptions.join(', ')}` : 'Phiếu thuộc size / kích thước nào'}
        slotProps={{ htmlInput: { maxLength: 100, list: sizeOptions.length > 0 ? 'ticket-size-options' : undefined } }}
      />
      {sizeOptions.length > 0 ? (
        <datalist id="ticket-size-options">
          {sizeOptions.map((label) => (
            <option key={label} value={label} />
          ))}
        </datalist>
      ) : null}
      <FormTextField<TicketValues> name="note" label="Ghi chú" multiline minRows={2} maxRows={5} />
    </CrudDialogShell>
  )
}

// ---------------------------------------------------------------- Mở khâu cho thợ nhận

function lastStageOf(order: ProductionOrderDetail, ticket: SubTicket): StageCode | null {
  const own = order.stages.filter((entry) => entry.subTicketId === ticket.id)
  const last = own.at(-1) ?? order.stages.filter((entry) => !entry.subTicketId).at(-1)
  return last?.stage ?? null
}

type OpenableStages = {
  stages: StageCode[]
  idle: SubTicket[]
  byTicket: Map<number, StageCode[]>
  skipped: (no: number, stage: StageCode) => StageCode[]
}

/** Đơn đổi là object mới trong cache query nên kết quả cũ tự hết hiệu lực. */
const openableCache = new WeakMap<ProductionOrderDetail, OpenableStages>()

/**
 * Các khâu mở được cho từng phiếu con đang rảnh — không lùi khâu trừ khi đơn đang làm lại.
 * Mỗi phiếu đi khâu của riêng nó: phiếu xong trước thì mở khâu sau luôn, không đợi các phiếu
 * còn đang làm khâu cũ (khớp luật ở BE).
 *
 * Mỗi dòng phiếu con gọi một lần mà hàm quét toàn bộ khâu của đơn, nên kết quả được giữ lại
 * theo bản đơn để đơn chia nhiều phiếu không tính đi tính lại.
 */
export function openableStages(order: ProductionOrderDetail): OpenableStages {
  const hit = openableCache.get(order)
  if (hit) return hit
  const value = computeOpenableStages(order)
  openableCache.set(order, value)
  return value
}

function computeOpenableStages(order: ProductionOrderDetail): OpenableStages {
  const reworking = !isInStage(order.status)
  const idle = order.subTickets.filter((ticket) => ticket.state === 'IDLE')
  const byTicket = new Map<number, StageCode[]>()
  const lastBy = new Map<number, StageCode | null>()
  for (const ticket of idle) {
    const last = lastStageOf(order, ticket)
    lastBy.set(ticket.no, last)
    const next = !last || reworking ? STAGES : STAGES.filter((stage) => STAGES.indexOf(stage) > STAGES.indexOf(last))
    // Đơn không có đá: không gợi ý khâu Vào đá. Khâu đã "Chuyển khâu" bỏ qua cũng không gợi ý lại
    // (trừ khi đơn đang làm lại — chọn khâu nào cũng được).
    const skippedByTicket = reworking ? [] : (ticket.skippedStages ?? [])
    byTicket.set(
      ticket.no,
      next.filter(
        (stage) => !(skipsStone(order) && stage === 'STONE_SETTING') && !skippedByTicket.includes(stage),
      ),
    )
  }
  const stages = STAGES.filter((stage) => idle.some((ticket) => byTicket.get(ticket.no)?.includes(stage)))
  /** Các khâu phiếu này sẽ bị bỏ qua nếu mở `stage` — rỗng nghĩa là đúng khâu kế tiếp. */
  const skipped = (no: number, stage: StageCode): StageCode[] => {
    const last = lastBy.get(no)
    if (!last || reworking) return []
    return STAGES.filter(
      (item) => STAGES.indexOf(item) > STAGES.indexOf(last) && STAGES.indexOf(item) < STAGES.indexOf(stage),
    )
  }
  return { stages, idle, byTicket, skipped }
}

type StoneLineValues = { materialId: string; stoneCount: string; weight: string; images: OrderImage[] }
type AssignValues = {
  stage: StageCode | ''
  craftsmanUserId: string
  /** Nguội: TL phôi thủ kho cân (g). */
  handedWeight: string
  stones: StoneLineValues[]
}

/** Tìm theo mã hoặc tên đá — gõ "moiss 4.0" hay "MROW" đều ra. */
const STONE_FILTER = createFilterOptions<NvlOption>({
  stringify: (option) => `${option.sku ?? ''} ${option.name}`,
})

const EMPTY_STONE_LINE: StoneLineValues = { materialId: '', stoneCount: '', weight: '', images: [] }

/**
 * Thủ kho chỉ định thợ cho một khâu của phiếu con. Chưa giao hàng: thợ quét QR bấm nhận —
 * Nguội xuất phôi theo TL thủ kho cân ở đây, Vào đá tự xuất BTP đã nguội. Khâu Vào đá kèm đá cấp cho thợ: chỉ giữ
 * chỗ trong tồn, xuất kho khi thủ kho xác nhận sau QC (số cấp − đá thừa trả lại).
 * Khâu khác người giao cân bạc rồi bấm "Xác nhận giao".
 */
export function AssignWorkerDialog({
  open,
  order,
  ticket,
  stageOptions,
  workers,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  /** Đá ước tính + ảnh file 3D của đơn — hiện ở khâu Vào đá. */
  order: Pick<ProductionOrderDetail, 'qty' | 'stoneCount' | 'stoneWeight' | 'model3dUrl' | 'model3dVariants' | 'images' | 'cut'>
  ticket: SubTicket | null
  stageOptions: StageCode[]
  workers: StageWorker[]
  saving: boolean
  onClose: () => void
  onSave: (payload: {
    ticket: SubTicket
    stage: StageCode
    craftsmanUserId: string
    handedWeight: string | null
    stones: Array<{ materialId: string; stoneCount: number | null; weight: string; images: StageImage[] }>
  }) => void
}) {
  const form = useAppForm<AssignValues>({
    defaultValues: { stage: '', craftsmanUserId: '', handedWeight: '', stones: [] },
  })
  const stones = useFieldArray({ control: form.control, name: 'stones' })
  const uploading = useUploadingByKey()
  const stage = useWatch({ control: form.control, name: 'stage' })
  const craftsmanUserId = useWatch({ control: form.control, name: 'craftsmanUserId' })
  const stageWorkers = useMemo(() => workersForStage(workers, stage), [workers, stage])
  // Đổi khâu thì thợ đã chọn không làm khâu mới phải chọn lại.
  useEffect(() => {
    if (craftsmanUserId && !stageWorkers.some((worker) => worker.id === craftsmanUserId)) {
      form.setValue('craftsmanUserId', '')
    }
  }, [craftsmanUserId, stageWorkers, form])
  const stoneStage = stage === 'STONE_SETTING'
  /**
   * Nguội: phôi đơn còn trên kho BTP. Gợi ý TL chia đều theo phôi còn lại; phiếu lấy nốt phôi cuối
   * nhận hết TL còn lại, không sửa được (khớp BE).
   */
  // Đã "Chuyển khâu" bỏ Nguội: khâu đầu tiên của phiếu nhận thẳng phôi sau đúc như Nguội (khớp BE).
  const blankFirst =
    ticket != null && ticket.entryCount === 0 && (ticket.skippedStages ?? []).includes('FILING')
  const blank =
    (stage === 'FILING' || (stage !== '' && blankFirst)) &&
    ticket &&
    order.cut?.leftQty != null &&
    order.cut.leftWeight != null
      ? (() => {
          const leftQty = Number(order.cut.leftQty)
          const leftWeight = Number(order.cut.leftWeight)
          const last = leftQty === ticket.qty
          return {
            leftQty,
            leftWeight,
            last,
            suggested:
              last || leftQty <= 0
                ? leftWeight
                : Math.round(((leftWeight * ticket.qty) / leftQty) * 10_000) / 10_000,
          }
        })()
      : null
  const suggestedWeight = blank?.suggested ?? null
  const nvl = useQuery({
    queryKey: ['nvl-options'],
    queryFn: () => listNvlOptionsApi(),
    enabled: open && stoneStage,
    staleTime: 60_000,
  })
  const initializedTicket = useRef<string | null>(null)
  useEffect(() => {
    if (!open || !ticket) {
      initializedTicket.current = null
      return
    }
    if (initializedTicket.current === ticket.id) return
    initializedTicket.current = ticket.id
    form.reset({ stage: stageOptions[0] ?? '', craftsmanUserId: '', handedWeight: '', stones: [] })
  }, [open, ticket, stageOptions, form])
  // Đặt sau lần reset lúc mở: điền TL gợi ý khi mở / đổi phiếu / phôi còn lại đổi — không ghi đè
  // số thủ kho đang gõ ở các lần render khác.
  useEffect(() => {
    if (open) form.setValue('handedWeight', suggestedWeight != null ? String(suggestedWeight) : '')
  }, [open, ticket?.id, suggestedWeight, form])
  // Vào đá luôn có ít nhất một dòng đá để thủ kho điền.
  useEffect(() => {
    if (stoneStage && stones.fields.length === 0) stones.append({ ...EMPTY_STONE_LINE })
  }, [stoneStage, stones])
  const lines = useWatch({ control: form.control, name: 'stones' }) ?? []
  /** Mã tính theo ct / gram thì SL cấp suy từ TL gói; mã tính theo viên lấy số viên theo nhãn gói. */
  const byUnit = (index: number) => {
    const unit = (nvl.data ?? []).find((item) => item.id === lines[index]?.materialId)?.unit
    return unit && !['viên', 'vien'].includes(unit.trim().toLowerCase()) ? unit : null
  }
  /** Số viên chỉ bắt buộc khi đã chọn mã đá tính tồn theo viên; chưa chọn mã hoặc mã ct / g thì để trống được. */
  const countRequired = (index: number) => {
    const unit = (nvl.data ?? []).find((item) => item.id === lines[index]?.materialId)?.unit
    return unit != null && ['viên', 'vien'].includes(unit.trim().toLowerCase())
  }
  // Đổi mã đá thì xoá lỗi "bắt buộc" cũ của ô số viên — lỗi đó thuộc mã đã chọn trước.
  const materialKey = lines.map((line) => line?.materialId ?? '').join('|')
  useEffect(() => {
    form.clearErrors('stones')
  }, [materialKey, form])
  const title = ticket
    ? `Chỉ định thợ · ${stage ? `${STAGE_LABEL[stage]} · ` : ''}phiếu ${ticket.code}`
    : 'Chỉ định thợ'

  return (
    <CrudDialogShell<AssignValues>
      open={open}
      kind="create"
      titles={{ create: title, edit: title, view: title }}
      form={form}
      onSubmit={(values) =>
        ticket &&
        values.stage &&
        onSave({
          ticket,
          stage: values.stage,
          craftsmanUserId: values.craftsmanUserId,
          handedWeight: blank && !blank.last ? values.handedWeight || null : null,
          stones:
            values.stage === 'STONE_SETTING'
              ? values.stones.map((line) => ({
                  materialId: line.materialId,
                  stoneCount: line.stoneCount ? Number(line.stoneCount) : null,
                  // Ô TL gói nhập theo ct, API nhận g.
                  weight: ctToGram(line.weight),
                  images: stonePhotosPayload(line.images),
                }))
              : [],
        })
      }
      saving={saving}
      submitDisabled={!stage || (stoneStage && uploading.any(stones.fields.map((field) => field.id)))}
      submitLabel="Chỉ định"
      maxWidth="sm"
      onClose={onClose}
      onExited={() => undefined}
    >
      <Typography variant="body2">Khâu: <b>{stage ? STAGE_LABEL[stage] : '—'}</b></Typography>
      <FormRow columns={1}>
        <FormSelect<AssignValues>
          name="craftsmanUserId"
          label="Thợ"
          required
          options={stageWorkers.map((worker) => ({ value: worker.id, label: worker.fullName || worker.username }))}
        />
      </FormRow>
      {blank && ticket ? (
        <FormRow columns={1}>
          <FormQtyField<AssignValues>
            name="handedWeight"
            label="TL phôi giao (g)"
            required
            readOnly={blank.last}
            rules={{
              validate: (value) => {
                if (blank.last) return true
                const weight = Number(value)
                if (!(weight > 0)) return 'Nhập TL phôi giao'
                if (weight >= blank.leftWeight) {
                  return `Phải nhỏ hơn ${formatQty(String(blank.leftWeight))} g — còn ${blank.leftQty - ticket.qty} chiếc chưa giao`
                }
                return true
              },
            }}
            helperText={
              blank.last
                ? `Phiếu lấy nốt ${ticket.qty} phôi cuối — nhận hết ${formatQty(String(blank.leftWeight))} g còn lại`
                : `Phôi còn ${formatQty(String(blank.leftQty))} chiếc · ${formatQty(String(blank.leftWeight))} g. Đã điền TL chia đều — cân lại rồi sửa nếu khác. Kho xuất khi thợ bấm “Xác nhận”.`
            }
          />
        </FormRow>
      ) : null}
      {stoneStage && ticket ? <StoneEstimateNote order={order} qty={ticket.availableQty} sizeLabel={ticket.sizeLabel} /> : null}
      {stoneStage ? (
        <Stack spacing={1.25}>
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Đá cấp cho thợ
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Giữ chỗ, chưa xuất kho. Cân cả gói và chụp ảnh gói đá trên cân.
            </Typography>
          </Box>
          {stones.fields.map((field, index) => (
            <Paper key={field.id} variant="outlined" sx={{ p: 1.25, bgcolor: 'background.default' }}>
              <Stack spacing={1.25}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Controller
                    control={form.control}
                    name={`stones.${index}.materialId`}
                    rules={{ required: 'Chọn mã đá' }}
                    render={({ field: input, fieldState }) => (
                      <Autocomplete<NvlOption>
                        fullWidth
                        size="small"
                        options={nvl.data ?? []}
                        loading={nvl.isLoading}
                        value={(nvl.data ?? []).find((item) => item.id === input.value) ?? null}
                        onChange={(_, option) => input.onChange(option?.id ?? '')}
                        onBlur={input.onBlur}
                        isOptionEqualToValue={(option, value) => option.id === value.id}
                        getOptionLabel={(option) => [option.sku, option.name].filter(Boolean).join(' · ')}
                        filterOptions={STONE_FILTER}
                        noOptionsText="Không có mã đá phù hợp"
                        loadingText="Đang tải…"
                        renderOption={(props, option) => {
                          const { key, ...rest } = props
                          return (
                            <Box component="li" key={key} {...rest} sx={{ display: 'block !important', py: '6px !important' }}>
                              <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
                                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                  {option.sku ?? '—'}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                                  Khả dụng {formatQty(option.availableQty ?? option.qty)} {option.unit}
                                </Typography>
                              </Stack>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                {option.name}
                              </Typography>
                              {Number(option.heldQty) > 0 || option.ledgerMismatch ? (
                                <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>
                                  {[
                                    Number(option.heldQty) > 0
                                      ? `Tồn thực ${formatQty(option.onHandQty ?? '0')} · đang giữ chỗ ${formatQty(option.heldQty ?? '0')}`
                                      : null,
                                    option.ledgerMismatch ? `Sổ ghi ${formatQty(option.qty)} — cần kiểm kê` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </Typography>
                              ) : null}
                            </Box>
                          )
                        }}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label="Mã đá"
                            required
                            error={Boolean(fieldState.error)}
                            helperText={fieldState.error?.message}
                          />
                        )}
                        slotProps={{ listbox: { sx: { maxHeight: 320 } } }}
                      />
                    )}
                  />
                  <Tooltip title={stones.fields.length === 1 ? 'Phải có ít nhất một dòng đá' : 'Bỏ dòng đá'}>
                    <span>
                      <IconButton
                        size="small"
                        aria-label="Bỏ dòng đá"
                        disabled={stones.fields.length === 1}
                        onClick={() => stones.remove(index)}
                      >
                        <TrashIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Stack>
                <FormRow columns={2}>
                  <FormTextField<AssignValues>
                    name={`stones.${index}.stoneCount` as 'stones'}
                    label="Số viên (theo nhãn gói)"
                    type="number"
                    // Chỉ mã tính tồn theo viên mới phải biết số viên; còn lại chỉ cần TL gói.
                    required={countRequired(index)}
                    // `required: false` ghi đè luật bắt buộc đã đăng ký lúc chưa chọn mã — react-hook-form giữ luật
                    // cũ khi `required` đổi true → false; luật thật nằm trong `validate`, đọc lại mỗi lần render.
                    rules={{
                      required: false,
                      validate: (value) =>
                        !countRequired(index) || Boolean(value) || 'Mã tính tồn theo viên — nhập số viên',
                    }}
                    helperText={countRequired(index) ? 'Mã tính tồn theo viên — bắt buộc' : 'Không bắt buộc'}
                    slotProps={{ htmlInput: { min: 1, step: 1 } }}
                  />
                  <FormTextField<AssignValues>
                    name={`stones.${index}.weight` as 'stones'}
                    label="TL cả gói (ct)"
                    type="number"
                    required
                    slotProps={{ htmlInput: { min: 0, step: 'any' } }}
                    helperText={
                      byUnit(index)
                        ? `Mã tính theo ${byUnit(index)} — SL cấp suy từ TL gói`
                        : 'QC cân gói thừa để tính đá đã dùng'
                    }
                  />
                </FormRow>
                <FormImageField<AssignValues>
                  name={`stones.${index}.images` as 'stones'}
                  label={STONE_PHOTO_LABEL}
                  kind="DETAIL"
                  required
                  requiredMessage={STONE_PHOTO_REQUIRED}
                  onUploadingChange={(busy) => uploading.set(field.id, busy)}
                  readOnly={saving}
                />
              </Stack>
            </Paper>
          ))}
          <Box>
            <Button size="small" startIcon={<AddIcon fontSize="small" />} onClick={() => stones.append({ ...EMPTY_STONE_LINE })}>
              Thêm mã đá
            </Button>
          </Box>
        </Stack>
      ) : null}
    </CrudDialogShell>
  )
}
