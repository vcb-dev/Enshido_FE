import { useEffect } from 'react'
import { Alert, Typography } from '@mui/material'
import { useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import { formatQty } from '../api/inventory'
import type { SkipStagesPayload, StageCode, SubTicketState } from '../api/productionOrders'
import { CrudDialogShell, FormRow, FormSelect, FormTextField } from '../components/ui'
import { isSelfTakeStage, skipTargetLabel, STAGE_LABEL, STAGES, type SkipTargetCode } from './catalog'

/** Phiếu chuyển khâu được khi chưa giao hàng cho thợ: rảnh, chờ thợ nhận, hoặc đã chỉ định nhưng thợ chưa nhận. */
const SKIPPABLE_STATES: SubTicketState[] = ['IDLE', 'WAITING', 'CLAIMED']

export type SkipPlan = {
  /** Khâu phiếu đang chờ — khâu đầu tiên bị bỏ qua. */
  from: StageCode
  /** Các khâu chuyển tới được (sau `from`), và nhập thẳng kho thành phẩm khi phiếu đã giao khâu. */
  targets: SkipTargetCode[]
  /**
   * Phiếu còn chờ Nguội, phôi sau đúc còn trong kho BTP: nhập thẳng thành phẩm phải nhập TL bạc
   * sau Nguội + TL hao hụt (khớp `skipStages` ở BE).
   */
  filing?: { qty: number; leftQty: number; leftWeight: number }
}

/**
 * Phiếu đang chờ khâu nào và chuyển tới được những khâu nào — khớp `skipStages` ở BE. Null khi
 * phiếu không chuyển khâu được (thợ đang giữ hàng, chờ QC / thủ kho, đã chốt, qua Xi).
 */
export function skipPlan(input: {
  state: SubTicketState
  pendingStage: StageCode | null
  skippedStages: readonly StageCode[]
  /** Khâu gần nhất đã giao của phiếu (phiếu con chưa làm khâu nào thì lấy của phiếu mẹ). */
  lastStage: StageCode | null
  skipStone: boolean
  /**
   * Phiếu đã có lượt khâu của chính nó — mới nhập thẳng kho thành phẩm được (chưa giao khâu nào
   * thì hàng còn trong kho BTP). Khớp `skipStages` ở BE.
   */
  hasOwnEntries?: boolean
  /**
   * Phôi sau đúc của đơn còn trên kho BTP và chưa phiếu nào (kể cả phiếu mẹ) giao khâu — phiếu
   * chờ Nguội nhập thẳng thành phẩm được, kèm TL sau Nguội + hao hụt. `qty` = SL của phiếu.
   */
  blank?: { qty: number; leftQty: number; leftWeight: number } | null
}): SkipPlan | null {
  if (!SKIPPABLE_STATES.includes(input.state)) return null
  const allowed = (stage: StageCode) => !(input.skipStone && stage === 'STONE_SETTING')
  const after = input.lastStage ? STAGES.indexOf(input.lastStage) + 1 : 0
  const from =
    input.pendingStage ??
    STAGES.slice(after).find((stage) => allowed(stage) && !input.skippedStages.includes(stage)) ??
    null
  if (!from) return null
  const targets: SkipTargetCode[] = STAGES.slice(STAGES.indexOf(from) + 1).filter(allowed)
  if (input.hasOwnEntries) targets.push('FINISHED')
  const filing = !input.hasOwnEntries && from === 'FILING' && input.blank ? input.blank : undefined
  if (filing) targets.push('FINISHED')
  return targets.length > 0 ? { from, targets, ...(filing ? { filing } : null) } : null
}

/**
 * Phôi sau đúc còn trên kho BTP cho phiếu chưa giao khâu (`qty` = SL phiếu). Null khi đơn đã giao
 * khâu trên phiếu mẹ (phôi đã ra), không có phôi, hoặc phôi còn ít hơn SL phiếu — khớp BE.
 */
export function blankForSkip(
  order: {
    stages: ReadonlyArray<{ subTicketId?: string | null }>
    cut?: { leftQty: string | null; leftWeight: string | null } | null
  },
  qty: number,
) {
  if (order.stages.some((entry) => !entry.subTicketId)) return null
  if (order.cut?.leftQty == null || order.cut.leftWeight == null) return null
  const leftQty = Number(order.cut.leftQty)
  const leftWeight = Number(order.cut.leftWeight)
  return leftQty >= qty && qty > 0 && leftWeight > 0 ? { qty, leftQty, leftWeight } : null
}

/** Các khâu sẽ bị bỏ qua khi chuyển từ `from` sang `target`. */
function skippedBetween(from: StageCode, target: SkipTargetCode, skipStone: boolean) {
  const end = target === 'FINISHED' ? STAGES.length : STAGES.indexOf(target)
  return STAGES.slice(STAGES.indexOf(from), end).filter((stage) => !(skipStone && stage === 'STONE_SETTING'))
}

type Values = { stage: SkipTargetCode | ''; note: string; filingWeight: string; filingLossWeight: string }

const round4 = (value: number) => Math.round(value * 10_000) / 10_000

/**
 * Thủ kho / admin "Chuyển khâu": phiếu đang chờ khâu nào thì bỏ qua từ khâu đó tới trước khâu
 * chọn. Khắc / Đánh bóng / Xi mở luôn cho thợ tự nhận; Vào đá chờ thủ kho chỉ định thợ.
 */
export function SkipStagesDialog({
  open,
  ticketCode,
  plan,
  pendingAssigned,
  skipStone,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  ticketCode: string
  plan: SkipPlan | null
  /** Phiếu đang chỉ định thợ / chờ thợ nhận — chuyển khâu sẽ huỷ lượt đó. */
  pendingAssigned: boolean
  skipStone: boolean
  saving: boolean
  onClose: () => void
  onSave: (payload: SkipStagesPayload) => void
}) {
  const form = useAppForm<Values>({
    defaultValues: { stage: '', note: '', filingWeight: '', filingLossWeight: '' },
  })
  const stage = useWatch({ control: form.control, name: 'stage' })
  const filingWeight = useWatch({ control: form.control, name: 'filingWeight' })
  useEffect(() => {
    if (open) form.reset({ stage: plan?.targets[0] ?? '', note: '', filingWeight: '', filingLossWeight: '' })
  }, [open, plan, form])
  // Chờ Nguội → nhập thẳng thành phẩm: thủ kho nhập TL bạc sau Nguội + hao hụt (phôi xuất = tổng).
  const filing = stage === 'FINISHED' ? (plan?.filing ?? null) : null
  // Phiếu lấy nốt phôi cuối: phôi xuất là hết TL còn lại — hao hụt = phần còn lại trừ TL sau Nguội.
  const lastBlank = filing != null && filing.leftQty === filing.qty
  useEffect(() => {
    if (!lastBlank || !filing) return
    const after = Number(filingWeight)
    form.setValue(
      'filingLossWeight',
      filingWeight !== '' && after > 0 && after <= filing.leftWeight ? String(round4(filing.leftWeight - after)) : '',
    )
  }, [lastBlank, filing, filingWeight, form])
  const skipped = (plan && stage ? skippedBetween(plan.from, stage, skipStone) : []).filter(
    (item) => !(filing && item === 'FILING'),
  )
  const title = `Chuyển khâu · phiếu ${ticketCode}`

  return (
    <CrudDialogShell<Values>
      open={open}
      kind="create"
      titles={{ create: title, edit: title, view: title }}
      form={form}
      onSubmit={(values) =>
        values.stage &&
        onSave({
          stage: values.stage,
          note: values.note.trim(),
          ...(filing
            ? { filingWeight: values.filingWeight, filingLossWeight: values.filingLossWeight || '0' }
            : null),
        })
      }
      saving={saving}
      submitDisabled={!plan || !stage}
      submitLabel="Chuyển khâu"
      pendingLabel="Đang chuyển…"
      maxWidth="sm"
      onClose={onClose}
      onExited={() => undefined}
    >
      {plan ? (
        <Typography variant="body2">
          Phiếu đang chờ: <b>{STAGE_LABEL[plan.from]}</b>
        </Typography>
      ) : null}
      <FormRow columns={1}>
        <FormSelect<Values>
          name="stage"
          label="Chuyển sang khâu"
          required
          options={(plan?.targets ?? []).map((value) => ({ value, label: skipTargetLabel(value) }))}
        />
      </FormRow>
      {filing ? (
        <>
          <Typography variant="body2" color="text.secondary">
            Phôi của đơn còn {formatQty(String(filing.leftQty))} chiếc · {formatQty(String(filing.leftWeight))} g
            trong kho BTP. Phiếu {filing.qty} sp — phôi xuất kho BTP = TL sau Nguội + hao hụt.
          </Typography>
          <FormRow columns={2}>
            <FormTextField<Values>
              name="filingWeight"
              label="TL bạc sau Nguội (g)"
              type="number"
              required
              slotProps={{ htmlInput: { min: 0, step: 'any' } }}
              helperText="Kho thành phẩm ghi TL theo số này"
              rules={{
                validate: (value) => {
                  const after = Number(value)
                  if (!(after > 0)) return 'Nhập TL bạc sau Nguội'
                  if (after > filing.leftWeight) return `Phôi của đơn chỉ còn ${formatQty(String(filing.leftWeight))} g`
                  return true
                },
              }}
            />
            <FormTextField<Values>
              name="filingLossWeight"
              label="TL bạc hao hụt (g)"
              type="number"
              disabled={lastBlank}
              slotProps={{ htmlInput: { min: 0, step: 'any' } }}
              helperText={lastBlank ? 'Lấy nốt phôi: = phôi còn lại − TL sau Nguội' : 'Bỏ trống = 0'}
              rules={{
                validate: (value, values) => {
                  if (lastBlank) return true
                  const loss = Number(value || 0)
                  if (loss < 0) return 'TL hao hụt không âm'
                  if (Number(values.filingWeight) + loss >= filing.leftWeight) {
                    return `Tổng phải nhỏ hơn phôi còn lại (${formatQty(String(filing.leftWeight))} g) — còn phôi cho phiếu khác`
                  }
                  return true
                },
              }}
            />
          </FormRow>
        </>
      ) : null}
      <FormTextField<Values>
        name="note"
        label="Lý do"
        required
        multiline
        minRows={2}
        maxRows={5}
        rules={{ validate: (value) => value.trim().length > 0 || 'Ghi lý do chuyển khâu' }}
      />
      {stage && skipped.length > 0 ? (
        <Alert severity="warning">
          Bỏ qua khâu <b>{skipped.map((item) => STAGE_LABEL[item]).join(', ')}</b> — không giao thợ, không tính
          hao hụt.{' '}
          {stage === 'FINISHED'
            ? filing
              ? 'Ghi khâu Nguội theo TL nhập ở trên (hao hụt tính cho Nguội), phiếu chốt Hoàn thiện và sinh phiếu nhập kho thành phẩm chờ thủ kho nhận.'
              : 'Phiếu chốt Hoàn thiện với số hàng đang có và sinh phiếu nhập kho thành phẩm chờ thủ kho nhận.'
            : isSelfTakeStage(stage)
              ? `Khâu ${STAGE_LABEL[stage]} mở luôn cho thợ tự nhận.`
              : `Sau đó thủ kho chỉ định thợ ${STAGE_LABEL[stage]}.`}
          {skipped.includes('FILING') ? ' Phôi sau đúc xuất thẳng cho khâu đầu tiên khi thợ nhận hàng.' : ''}
          {pendingAssigned ? ' Lượt chỉ định thợ đang chờ nhận (và đá đã giữ chỗ) sẽ được huỷ.' : ''}
        </Alert>
      ) : null}
    </CrudDialogShell>
  )
}
