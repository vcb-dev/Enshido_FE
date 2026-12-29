import { useEffect } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import type { ApproveSkipPayload, ApproveSkipTarget, IntakeOrder, IntakeOrderStatus } from '../api/intakeOrders'
import { DialogForm, FormCheckbox, FormQtyField, FormRow, FormSelect, FormTextField } from '../components/ui'
import { STAGE_LABEL, STAGES } from '../orders/catalog'
import { StoneSpecsFields, stoneSpecsPayload, type StoneSpecs } from './StoneSpecsFields'
import { filingPointsPayload } from './filingPoints'
import { FilingPointsField } from './FilingPointsField'
import { metalOf, useMetalTypes } from '../api/metalTypes'
import { BTP_METAL_OPTIONS, type BtpMetal } from '../api/castingSlips'

type Values = StoneSpecs & {
  target: ApproveSkipTarget
  hasMold: boolean
  btpMetal: BtpMetal
  btpWeightGram: string
  note: string
  filingPoints: string
}

/** Các bước trước Nguội, theo thứ tự làm. */
const PRE_PRODUCTION = ['Dựng 3D', 'Sáp', 'Cấy cây', 'Đúc', 'Cắt cây']

/** Số bước trước Nguội đơn đã làm xong (khớp `preProductionSteps` ở BE). */
function preProductionDone(status: IntakeOrderStatus) {
  if (status === 'READY_FOR_PRODUCTION') return 1
  if (status === 'WAX_PRINTED') return 2
  if (status === 'PENDING_WAREHOUSE_CONFIRMATION' || status === 'WAX_CONFIRMED') return 3
  return 0
}

const TARGET_OPTIONS: Array<{ value: ApproveSkipTarget; label: string }> = [
  { value: 'WAX', label: 'In / bơm sáp (bỏ dựng 3D)' },
  ...STAGES.map((stage) => ({ value: stage as ApproveSkipTarget, label: STAGE_LABEL[stage] })),
  { value: 'FINISHED', label: 'Nhập kho thành phẩm' },
]

/** Bỏ đúc: hàng lấy từ kho BTP. */
function skipsCasting(target: ApproveSkipTarget) {
  return target !== 'WAX'
}

/** Khâu đích còn trước / đúng Vào đá: khai đá thay số liệu file 3D đã bỏ. */
function needsStoneSpecs(target: ApproveSkipTarget) {
  return target === 'WAX' || target === 'FILING' || target === 'STONE_SETTING'
}

type SkipOrder = Pick<IntakeOrder, 'status' | 'stoneCount3d' | 'stoneWeight3dGram'>

/** Đơn đã duyệt có khai đá ở bước 3D / sáp: true = có đá, false = không đá, null = chưa khai. */
export function declaredStone(order: SkipOrder | null): boolean | null {
  if (!order || order.status === 'PENDING_APPROVAL') return null
  if (order.stoneCount3d == null && order.stoneWeight3dGram == null) return null
  return (order.stoneCount3d ?? 0) > 0 || Number(order.stoneWeight3dGram ?? 0) > 0
}

/** Khâu đích chọn được: đã qua 3D thì hết "In / bơm sáp", đã khai không đá thì không có Vào đá. */
export function skipTargetOptions(order: SkipOrder | null) {
  return TARGET_OPTIONS.filter(({ value }) => {
    if (value === 'WAX') return !order || preProductionDone(order.status) === 0
    if (value === 'STONE_SETTING') return declaredStone(order) !== false
    return true
  })
}

/** Các bước sẽ bỏ qua khi đi thẳng tới `target` (chưa tính Vào đá của đơn không đá). */
export function approveSkippedSteps(
  target: ApproveSkipTarget,
  hasStone: boolean,
  status: IntakeOrderStatus = 'PENDING_APPROVAL',
): string[] {
  if (target === 'WAX') return ['Dựng 3D']
  const end = target === 'FINISHED' ? STAGES.length : STAGES.indexOf(target)
  const stages = STAGES.slice(0, end).filter((stage) => hasStone || stage !== 'STONE_SETTING')
  return [...PRE_PRODUCTION.slice(preProductionDone(status)), ...stages.map((stage) => STAGE_LABEL[stage])]
}

function defaults(order: IntakeOrder | null, btpMetal: BtpMetal = 'S925'): Values {
  return {
    target: skipTargetOptions(order)[0].value,
    hasMold: false,
    // Mã BTP theo cấu hình loại vàng/bạc của đơn (Bạc S999 → S999, còn lại S925).
    btpMetal,
    btpWeightGram: '',
    note: '',
    filingPoints: '',
    // Đơn có ghi loại đá thì mặc định có đá.
    hasStone: (order?.stoneTypes?.length ?? 0) > 0,
    stoneCount3d: '',
    stoneWeight3dCt: '',
  }
}

type Props = {
  order: IntakeOrder | null
  saving: boolean
  onClose: () => void
  onConfirm: (payload: ApproveSkipPayload) => void
}

/**
 * Thủ kho duyệt kèm "Chuyển khâu" (2026-11-26): duyệt và đi thẳng tới khâu đích. Bỏ đúc thì hàng
 * lấy từ kho BTP — thủ kho chọn mã S925 / S999 và nhập TL cả đơn; khâu đầu xuất đúng TL đó khi
 * thợ nhận hàng, còn nhập thẳng thành phẩm thì xuất ngay lúc duyệt.
 *
 * Dùng cả cho đơn lỡ bấm Duyệt thường mà chưa lên phiếu đúc (2026-12-26): bỏ các bước chưa làm,
 * đá đã khai ở 3D / sáp thì giữ nguyên, không hỏi lại.
 */
export function ApproveSkipIntakeDialog({ order, saving, onClose, onConfirm }: Props) {
  const form = useAppForm<Values>({ defaultValues: defaults(null) })
  const target = useWatch({ control: form.control, name: 'target' })
  const hasMold = useWatch({ control: form.control, name: 'hasMold' })
  const hasStone = useWatch({ control: form.control, name: 'hasStone' })

  const metalTypes = useMetalTypes()
  const btpMetal = metalOf(metalTypes.data, order?.metalType)?.btpMetal ?? 'S925'
  useEffect(() => {
    if (order) form.reset(defaults(order, btpMetal))
  }, [order, btpMetal, form])

  const castingSkipped = skipsCasting(target)
  const approving = !order || order.status === 'PENDING_APPROVAL'
  const declared = declaredStone(order)
  const stoneAsked = needsStoneSpecs(target) && declared == null
  const skipped = approveSkippedSteps(target, declared ?? (stoneAsked ? hasStone : true), order?.status)
  const missingStone = target === 'STONE_SETTING' && stoneAsked && !hasStone

  const submit = (values: Values) => {
    const payload: ApproveSkipPayload = {
      hasMold: values.target === 'WAX' ? values.hasMold : false,
      target: values.target,
      note: values.note.trim(),
      ...(approving ? { filingPoints: filingPointsPayload(values.filingPoints) } : {}),
      ...(stoneAsked ? stoneSpecsPayload(values) : {}),
      ...(castingSkipped ? { btpMetal: values.btpMetal, btpWeightGram: Number(values.btpWeightGram) } : {}),
    }
    onConfirm(payload)
  }

  return (
    <Dialog open={Boolean(order)} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {approving ? 'Duyệt và chuyển khâu' : 'Chuyển khâu'} · đơn {order?.code ?? ''}
      </DialogTitle>
      <DialogForm form={form} onSubmit={submit}>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {order ? (
              <Typography variant="body2">
                Sản phẩm: <strong>{order.productName?.trim() || '—'}</strong>
                {order.qty ? ` · SL ${order.qty}` : null}
              </Typography>
            ) : null}
            <FormRow columns={1}>
              <FormSelect<Values, ApproveSkipTarget>
                name="target"
                label="Chuyển thẳng tới"
                required
                options={skipTargetOptions(order)}
                disabled={saving}
              />
            </FormRow>
            {target === 'WAX' ? (
              <FormCheckbox<Values>
                name="hasMold"
                label="Đã có khuôn"
                helperText={hasMold ? 'Chờ thợ sáp / thợ đúc bơm sáp.' : 'Chờ thợ 3D in sáp.'}
                disabled={saving}
              />
            ) : null}
            {castingSkipped ? (
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Hàng lấy từ kho BTP
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <FormSelect<Values, BtpMetal>
                    name="btpMetal"
                    label="Mã BTP"
                    required
                    options={BTP_METAL_OPTIONS}
                    disabled={saving}
                    fullWidth
                  />
                  <FormQtyField<Values>
                    name="btpWeightGram"
                    label="TL cả đơn (g)"
                    required
                    rules={{ validate: (value) => (Number(value) > 0 ? true : 'Nhập TL lớn hơn 0') }}
                    size="small"
                    fullWidth
                    disabled={saving}
                  />
                </Stack>
              </Stack>
            ) : null}
            {stoneAsked ? <StoneSpecsFields disabled={saving} qty={order?.qty} /> : null}
            {/* Đơn đã duyệt: sửa điểm ở chi tiết đơn. */}
            {approving ? <FilingPointsField<Values> name="filingPoints" disabled={saving} /> : null}
            <FormTextField<Values>
              name="note"
              label="Lý do"
              required
              multiline
              minRows={2}
              maxRows={5}
              disabled={saving}
              rules={{ validate: (value) => String(value).trim().length > 0 || 'Ghi lý do chuyển khâu' }}
            />
            {missingStone ? (
              <Alert severity="error">Chuyển sang Vào đá phải khai đá của 1 sản phẩm.</Alert>
            ) : (
              <Alert severity="warning">
                Bỏ qua <b>{skipped.join(', ')}</b>.{' '}
                {target === 'WAX'
                  ? 'Đơn không có ảnh / TL đá file 3D — hao hụt Vào đá tính theo đá thực tế nếu không khai đá.'
                  : target === 'FINISHED'
                    ? 'Xuất ngay TL trên khỏi kho BTP và sinh phiếu nhập kho thành phẩm chờ thủ kho nhận.'
                    : `Đơn vào Lệnh SX ngay; ${
                        target === 'FILING' || target === 'STONE_SETTING'
                          ? `thủ kho chỉ định thợ ${STAGE_LABEL[target]}`
                          : `khâu ${STAGE_LABEL[target]} mở cho thợ tự nhận`
                      }, hàng BTP xuất khi thợ nhận.`}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" disabled={saving || !order || missingStone}>
            {approving
              ? saving
                ? 'Đang duyệt…'
                : 'Duyệt và chuyển khâu'
              : saving
                ? 'Đang chuyển…'
                : 'Chuyển khâu'}
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
