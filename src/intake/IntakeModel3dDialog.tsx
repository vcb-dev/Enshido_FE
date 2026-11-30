import { useEffect, useState } from 'react'
import AddIcon from '@mui/icons-material/Add'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material'
import { useFieldArray, useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import { formatQty } from '../api/inventory'
import type { IntakeOrder } from '../api/intakeOrders'
import type { OrderImage } from '../api/productionOrders'
import { DialogForm, FormCheckbox, FormQtyField, FormRow, FormTextField, TrashIcon } from '../components/ui'
import { FormImageField } from '../orders/FormImageField'
import { stoneSpecsOf } from './StoneSpecsFields'
import {
  emptyVariantRow,
  variantRowsOf,
  variantsPayload,
  variantTotals,
  type Model3dVariant,
  type Model3dVariantRow,
} from './model3dVariants'

type IntakeModel3dDialogProps = {
  order: IntakeOrder | null
  saving: boolean
  onClose: () => void
  onSave: (payload: { model3dUrl: string; images: OrderImage[]; variants: Model3dVariant[] }) => void
}

type Values = { images: OrderImage[]; hasStone: boolean; variants: Model3dVariantRow[] }

function valuesOf(order: IntakeOrder | null): Values {
  const specs = stoneSpecsOf(order)
  return { images: [], hasStone: specs.hasStone, variants: variantRowsOf(order, specs) }
}

/**
 * Bước File 3D: mỗi size / kích thước một file 3D (2026-11-30) — Size, Kích thước, Link 3D, SL,
 * số viên + TL đá của 1 sản phẩm. Tổng SL các dòng = SL đơn; máy chủ cộng đá cả đơn từ các dòng.
 */
export function IntakeModel3dDialog({ order, saving, onClose, onSave }: IntakeModel3dDialogProps) {
  const [uploading, setUploading] = useState(false)
  const form = useAppForm<Values>({ defaultValues: valuesOf(null) })
  const rows = useFieldArray({ control: form.control, name: 'variants' })
  const hasStone = useWatch({ control: form.control, name: 'hasStone' })
  const values = useWatch({ control: form.control, name: 'variants' }) ?? []
  const orderQty = order?.qty ?? 0
  const multi = rows.fields.length > 1
  const totals = variantTotals(values)
  const qtyOff = orderQty > 0 && totals.qty !== orderQty

  useEffect(() => {
    if (order) form.reset(valuesOf(order))
  }, [order, form])

  // Một dòng thì SL luôn bằng SL đơn — khỏi bắt nhập.
  useEffect(() => {
    if (!multi && orderQty > 0 && values[0] && values[0].qty !== String(orderQty)) {
      form.setValue('variants.0.qty', String(orderQty))
    }
  }, [multi, orderQty, values, form])

  const addRow = () => {
    const left = Math.max(orderQty - totals.qty, 0)
    rows.append(emptyVariantRow(left > 0 ? String(left) : ''))
  }

  return (
    <Dialog open={Boolean(order)} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>Cập nhật đơn {order?.code ?? ''}</DialogTitle>
      <DialogForm
        form={form}
        onSubmit={(value) => {
          const variants = variantsPayload(value.variants, value.hasStone)
          onSave({ model3dUrl: variants[0]?.model3dUrl ?? '', images: value.images, variants })
        }}
      >
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {order ? (
              <Typography variant="body2">
                {order.productName?.trim() || '—'} · SL đơn <b>{order.qty}</b>
                {order.hasMold === true ? ' · Đã có khuôn' : null}
                {order.hasMold === false ? ' · Cần 3D in resin' : null}
              </Typography>
            ) : null}
            {/* Thủ kho xem ảnh này lúc giao Vào đá để biết vị trí, cỡ đá trên mẫu. */}
            <FormImageField<Values>
              name="images"
              label="Ảnh file 3D"
              kind="MODEL_3D"
              required
              requiredMessage="Thêm ít nhất một ảnh chụp file 3D (tải file hoặc Ctrl+V)"
              onUploadingChange={setUploading}
              readOnly={saving}
            />
            <FormCheckbox<Values>
              name="hasStone"
              label="Đơn có đá"
              helperText={hasStone ? undefined : 'Không tích = đơn không có đá, bỏ qua khâu Vào đá'}
              disabled={saving}
            />
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                File 3D theo size / kích thước
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Mỗi size / kích thước một dòng. {hasStone ? 'Số viên và TL đá nhập cho 1 chiếc, không nhân SL.' : null}
              </Typography>
            </Box>
            {rows.fields.map((field, index) => (
              <Paper key={field.id} variant="outlined" sx={{ p: 1.5 }}>
                <Stack spacing={1.5}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
                      Dòng {index + 1}
                    </Typography>
                    {multi ? (
                      <Tooltip title="Bỏ dòng này">
                        <IconButton size="small" aria-label="Bỏ dòng file 3D" disabled={saving} onClick={() => rows.remove(index)}>
                          <TrashIcon />
                        </IconButton>
                      </Tooltip>
                    ) : null}
                  </Stack>
                  <FormRow columns={3}>
                    <FormTextField<Values>
                      name={`variants.${index}.sizeLabel` as 'variants'}
                      label="Size"
                      size="small"
                      disabled={saving}
                      rules={{
                        validate: () => {
                          const row = form.getValues(`variants.${index}`)
                          return form.getValues('variants').length <= 1 ||
                            Boolean(row.sizeLabel.trim() || row.size.trim()) ||
                            'Ghi Size hoặc Kích thước'
                        },
                      }}
                    />
                    <FormTextField<Values>
                      name={`variants.${index}.size` as 'variants'}
                      label="Kích thước"
                      size="small"
                      disabled={saving}
                    />
                    <FormTextField<Values>
                      name={`variants.${index}.qty` as 'variants'}
                      label="SL (sp)"
                      size="small"
                      required
                      disabled={saving || !multi}
                      helperText={multi ? undefined : 'Một dòng = cả đơn'}
                      transform={(next) => next.replace(/[^\d]/g, '')}
                      rules={{ validate: (value) => Number(value) >= 1 || 'SL từ 1 trở lên' }}
                      slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                    />
                  </FormRow>
                  <FormTextField<Values>
                    name={`variants.${index}.model3dUrl` as 'variants'}
                    label="Link file 3D"
                    required
                    size="small"
                    fullWidth
                    disabled={saving}
                    placeholder="https://…"
                    rules={{ validate: (value) => (String(value).trim() ? true : 'Nhập link file 3D') }}
                  />
                  {hasStone ? (
                    <FormRow columns={2}>
                      <FormTextField<Values>
                        name={`variants.${index}.stoneCount` as 'variants'}
                        label="Số viên đá / 1 sp"
                        size="small"
                        disabled={saving}
                        transform={(next) => next.replace(/[^\d]/g, '')}
                        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                      />
                      <FormQtyField<Values>
                        name={`variants.${index}.stoneWeightCt` as 'variants'}
                        label="TL đá / 1 sp (ct)"
                        size="small"
                        disabled={saving}
                        // Luật thật trong validate — đọc lại "Đơn có đá" mỗi lần kiểm.
                        rules={{
                          validate: (value) =>
                            !form.getValues('hasStone') || Number(value) > 0 || 'Nhập TL đá lớn hơn 0',
                        }}
                      />
                    </FormRow>
                  ) : null}
                </Stack>
              </Paper>
            ))}
            <Box>
              <Button size="small" startIcon={<AddIcon fontSize="small" />} onClick={addRow} disabled={saving}>
                Thêm size / kích thước
              </Button>
            </Box>
            {multi || hasStone ? (
              <Alert severity={qtyOff ? 'warning' : 'info'} sx={{ py: 0.25 }}>
                Tổng SL các dòng: <b>{totals.qty}</b> / SL đơn <b>{orderQty}</b>
                {qtyOff ? ' — phải bằng nhau mới lưu được.' : null}
                {hasStone && totals.ct > 0 ? (
                  <>
                    {' '}· Đá cả đơn (hệ thống tự nhân):{' '}
                    <b>
                      {totals.count != null ? `${totals.count} viên · ` : null}
                      {formatQty(String(totals.ct))} ct
                    </b>
                  </>
                ) : null}
              </Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving || uploading}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" disabled={saving || uploading || !order || qtyOff}>
            {saving ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
