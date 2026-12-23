import { useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import {
  listRestMaterialOptionsApi,
  type CastingSlip,
  type RejectCastingSlipPayload,
} from '../api/castingSlips'
import type { OrderImage } from '../api/productionOrders'
import { formatQty } from '../api/inventory'
import { CheckboxInput, DialogForm, FormQtyField } from '../components/ui'
import { FormDefectType } from '../orders/FormDefectType'
import { FormImageField } from '../orders/FormImageField'
import { choiceHint, MIXED_METAL_REST, toImages } from './CastingSlipCutDialog'

type Values = {
  /** Đơn đúc hỏng — mặc định tick hết (lỗi cả phiếu). */
  failed: string[]
  restS925: string
  restRecovered: string
  restImages: OrderImage[]
  defectTypeId: string
  note: string
}

function gram(raw: string) {
  const value = raw.trim() ? Number(raw) : NaN
  return Number.isFinite(value) && value >= 0 ? value : null
}

function round4(value: number) {
  return Math.round(value * 10000) / 10000
}

/** Tổng vật tư đã cấp cho phiếu (bạc + hội + S925 + vàng) — trần cây hỏng nhập kho (khớp BE). */
function issuedTotal(slip: CastingSlip) {
  return round4(
    Number(slip.issueTotalGram ?? 0) + Number(slip.issueGoldGram ?? 0) + Number(slip.issueCopperGram ?? 0),
  )
}

/**
 * Báo lỗi đúc. Tick hết đơn = lỗi cả phiếu: thủ kho cân cây hỏng nhập về kho NVL (S925 A00001 /
 * bạc thu hồi A00189, giống phần cây còn lại lúc cắt cây; cây vàng / đồng một ô vào mã thu hồi
 * của kim loại). Tick một số đơn (2026-12-04, vd cối 3 đơn hỏng 2): chỉ đơn hỏng rời phiếu, phiếu
 * vẫn chờ xác nhận với đơn đạt, không cân — kim loại sp hỏng cân vào phần cây còn lại lúc cắt cây.
 * Đơn hỏng đi lại từ bước sáp (lô SX SLL → lệnh bù). Từ 2026-12-05 báo được cả khi phiếu đã xác
 * nhận Đúc xong mà chưa cắt cây (`canReportCastFail`).
 */
export function CastingSlipRejectDialog({
  slip,
  saving,
  onClose,
  onSave,
}: {
  slip: CastingSlip | null
  saving: boolean
  onClose: () => void
  onSave: (payload: RejectCastingSlipPayload) => void
}) {
  const [uploading, setUploading] = useState(false)
  const form = useAppForm<Values>({
    defaultValues: { failed: [], restS925: '', restRecovered: '0', restImages: [], defectTypeId: '', note: '' },
  })
  const watched = useWatch({ control: form.control })
  const restMaterials = useQuery({
    queryKey: ['casting-rest-material-options'],
    queryFn: listRestMaterialOptionsApi,
    enabled: Boolean(slip),
  })
  const choices = restMaterials.data?.choices ?? []
  const s925Choice = choices.find((choice) => choice.key === 'S925')
  const recoveredChoice = choices.find((choice) => choice.key === 'RECOVERED')
  const recoveredMissing = Boolean(recoveredChoice && !recoveredChoice.material)

  useEffect(() => {
    if (!slip) return
    // Mặc định cả cây hỏng về S925 theo TL cây sau đúc thợ đã nhập — thủ kho cân lại thì sửa.
    const tree = Number(slip.castTreeWeightGram ?? 0)
    form.reset({
      failed: slip.orders.map((line) => line.intakeOrderId),
      restS925: tree > 0 ? String(round4(tree)) : '',
      restRecovered: '0',
      restImages: [],
      defectTypeId: '',
      note: '',
    })
    setUploading(false)
    // Chỉ reset khi đổi phiếu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slip?.id])

  const orderCount = slip?.orders.length ?? 0
  const failed = watched.failed ?? []
  // Tick hết đơn = lỗi cả phiếu (cân cây hỏng); tick một số = lỗi theo đơn, không cân.
  const whole = failed.length >= orderCount
  const isWhole = (values: Values) => values.failed.length >= orderCount
  const toggleFailed = (orderId: string, checked: boolean) => {
    const next = checked ? [...failed, orderId] : failed.filter((id) => id !== orderId)
    form.setValue('failed', next, { shouldDirty: true })
  }
  const total = round4((gram(watched.restS925 ?? '') ?? 0) + (gram(watched.restRecovered ?? '') ?? 0))
  const busy = saving || uploading
  const issued = slip ? issuedTotal(slip) : 0
  // Cây vàng / đồng: một ô vào mã thu hồi của kim loại thay cho hai ô bạc.
  const metalName = slip?.restTarget?.name ?? null
  const mixed = Boolean(slip?.restTarget?.mixed)

  const validateTotal = (values: Values): true | string => {
    if (!isWhole(values)) return true
    const sum = round4((gram(values.restS925) ?? 0) + (gram(values.restRecovered) ?? 0))
    if (sum <= 0) {
      return metalName
        ? 'Cân cây đúc lỗi nhập về kho NVL'
        : 'Cân cây đúc lỗi nhập về kho NVL (S925 hoặc bạc thu hồi)'
    }
    if (mixed) return MIXED_METAL_REST
    if (issued > 0 && sum > issued) {
      return `Tổng nhập kho vượt vật tư đã cấp (${formatQty(String(issued))} g)`
    }
    return true
  }

  return (
    <Dialog open={Boolean(slip)} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Báo lỗi đúc — phiếu {slip?.code}</DialogTitle>
      <DialogForm
        form={form}
        onSubmit={(values) => {
          if (!values.failed.length) return
          const reason = { defectTypeId: values.defectTypeId || undefined, note: values.note.trim() || undefined }
          if (!isWhole(values)) {
            onSave({ failedOrderIds: values.failed, ...reason })
            return
          }
          const s925Gram = gram(values.restS925)
          const recoveredGram = gram(values.restRecovered)
          if (s925Gram == null || recoveredGram == null || mixed) return
          if (recoveredGram > 0 && recoveredMissing && !metalName) return
          onSave({
            restS925Gram: s925Gram,
            restRecoveredGram: recoveredGram,
            restImages: toImages(values.restImages),
            ...reason,
          })
        }}
      >
        <DialogContent>
          {slip ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                Đơn {slip.orders.map((line) => line.code).join(', ')} · vật tư đã cấp{' '}
                <strong>{formatQty(String(issued))} g</strong>
                {slip.castTreeWeightGram ? (
                  <>
                    {' '}· cây sau đúc <strong>{formatQty(slip.castTreeWeightGram)} g</strong>
                  </>
                ) : null}
                .
              </Typography>
              {orderCount > 1 ? (
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    Đơn đúc hỏng
                  </Typography>
                  <Stack>
                    {slip.orders.map((line) => (
                      <CheckboxInput
                        key={line.intakeOrderId}
                        checked={failed.includes(line.intakeOrderId)}
                        onChange={(checked) => toggleFailed(line.intakeOrderId, checked)}
                        disabled={busy}
                        label={`${line.code} · ${line.productName} · ${line.qty} sp`}
                      />
                    ))}
                  </Stack>
                  {!failed.length ? (
                    <Typography variant="caption" color="error">
                      Tick ít nhất một đơn đúc hỏng
                    </Typography>
                  ) : null}
                </Box>
              ) : null}
              {whole ? (
                <Alert severity="info">
                  Cân cây đúc lỗi nhập về kho NVL. Sáp đã cháy theo cây nên các đơn{' '}
                  <strong>đi lại từ bước sáp</strong>: lô SX SLL tách sang lệnh bù, đơn khác về Chờ
                  SX · Đã có 3D để in / bơm sáp lại.
                </Alert>
              ) : failed.length ? (
                <Alert severity="info">
                  Lỗi {failed.length}/{orderCount} đơn: đơn hỏng <strong>đi lại từ bước sáp</strong>{' '}
                  (lô SX SLL tách sang lệnh bù, đơn khác về Chờ SX · Đã có 3D). Đơn còn lại giữ trên
                  phiếu, phiếu <strong>{slip?.status === 'DONE' ? 'vẫn Đúc xong' : 'vẫn chờ xác nhận'}</strong> để cắt cây như bình thường — kim loại
                  của sp hỏng cân vào phần cây còn lại lúc cắt cây, không cân lúc này.
                </Alert>
              ) : null}
              <FormDefectType<Values> typeName="defectTypeId" noteName="note" disabled={busy} />
              <Box sx={{ display: whole ? 'block' : 'none' }}>
                <Stack spacing={2}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    Cây đúc lỗi nhập kho NVL
                    {total > 0 ? ` · tổng ${formatQty(String(total))} g` : ''}
                  </Typography>
                  {mixed ? <Alert severity="warning">{MIXED_METAL_REST}</Alert> : null}
                  {metalName ? (
                    <FormQtyField<Values>
                      name="restS925"
                      label={`${metalName} (g)`}
                      helperText={`Nhập kho mã ${metalName}`}
                      required
                      size="small"
                      fullWidth
                      disabled={busy}
                      rules={{
                        required: false,
                        validate: (value, values) =>
                          !isWhole(values)
                            ? true
                            : gram(String(value ?? '')) == null
                              ? `Nhập ${metalName} (g)`
                              : validateTotal(values),
                      }}
                    />
                  ) : (
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                      <FormQtyField<Values>
                        name="restS925"
                        label="Bạc nguyên liệu S925 (g)"
                        helperText={choiceHint(s925Choice, restMaterials.isLoading)}
                        required
                        size="small"
                        fullWidth
                        disabled={busy}
                        rules={{
                          required: false,
                          validate: (value, values) =>
                            !isWhole(values)
                              ? true
                              : gram(String(value ?? '')) == null
                                ? 'Nhập bạc nguyên liệu S925 (g), không có thì nhập 0'
                                : validateTotal(values),
                        }}
                      />
                      <FormQtyField<Values>
                        name="restRecovered"
                        label="Bạc thu hồi (g)"
                        helperText={choiceHint(recoveredChoice, restMaterials.isLoading)}
                        required
                        size="small"
                        fullWidth
                        disabled={busy || recoveredMissing}
                        rules={{
                          required: false,
                          validate: (value, values) => {
                            if (!isWhole(values)) return true
                            const recovered = gram(String(value ?? ''))
                            if (recovered == null) return 'Nhập bạc thu hồi (g), không có thì nhập 0'
                            if (recovered > 0 && recoveredMissing) return 'Kho NVL chưa có mã bạc thu hồi'
                            return validateTotal(values)
                          },
                        }}
                      />
                    </Stack>
                  )}
                  <FormImageField<Values>
                    name="restImages"
                    label="Ảnh cân cây đúc lỗi"
                    kind="CASTING_TREE"
                    rules={{
                      validate: (value, values) =>
                        !isWhole(values) || (Array.isArray(value) && value.length)
                          ? true
                          : 'Chụp ảnh cân cây đúc lỗi',
                    }}
                    onUploadingChange={setUploading}
                    readOnly={saving}
                  />
                </Stack>
              </Box>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" color="error" disabled={busy || !slip || (whole && mixed) || !failed.length}
          >
            {saving ? 'Đang lưu…' : whole ? 'Báo lỗi đúc' : `Báo lỗi ${failed.length} đơn`}
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
