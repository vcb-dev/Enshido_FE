import { Fragment, useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Controller, useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import { listIntakeOrdersApi, type IntakeOrder } from '../api/intakeOrders'
import { metalName, useMetalTypes } from '../api/metalTypes'
import { formatQty } from '../api/inventory'
import type { OrderImage } from '../api/productionOrders'
import { DialogForm, FormQtyField, FormTextField } from '../components/ui'
import { useIsMobile } from '../hooks/useBreakpoint'
import { confirmWeights, ratioWarning } from '../orders/weightSanity'
import { FormImageField } from '../orders/FormImageField'
import { RequestTypeChip } from '../orders/OrderChips'

type Payload = {
  orderIds: string[]
  lines?: Array<{ orderId: string; produceQty?: number }>
  castingTreeWeightGram: number
  images: OrderImage[]
}

type Values = {
  rows: Record<string, boolean>
  produceQty: Record<string, string>
  weight: string
  images: OrderImage[]
}

const EMPTY: Values = { rows: {}, produceQty: {}, weight: '', images: [] }

function intQty(raw: string) {
  const value = raw.trim() ? Number(raw) : NaN
  if (!Number.isInteger(value) || value < 1) return null
  return value
}

/** Số chưa đưa đi SX của đơn SLL. */
function leftoverQty(row: IntakeOrder) {
  return row.remainingQty ?? Math.max(0, row.qty - (row.waxReleasedQty ?? 0))
}

/** Ô "SL làm lần này" trên dòng đơn SX SLL đã tích. */
function ProduceQtyField({
  row,
  entered,
  disabled,
}: {
  row: IntakeOrder
  entered: string | undefined
  disabled: boolean
}) {
  const leftover = leftoverQty(row)
  const qty = intQty(entered ?? '')
  return (
    <FormTextField<Values>
      name={`produceQty.${row.id}`}
      placeholder="Nhập SL"
      transform={(value) => value.replace(/\D/g, '')}
      rules={{
        validate: (value) => {
          const next = intQty(String(value ?? ''))
          if (next == null) return 'Nhập SL lần này'
          if (next > leftover) return `Chỉ còn ${leftover} chưa SX`
          return true
        },
      }}
      helperText={
        qty == null
          ? `Còn ${leftover}/${row.qty} chưa SX`
          : qty >= leftover
            ? 'Làm hết số còn lại'
            : `Để lại ${leftover - qty} chưa SX`
      }
      size="small"
      fullWidth
      disabled={disabled}
      // Ô thấp để dòng đã tích không cao hơn dòng thường bao nhiêu.
      sx={{ '& .MuiInputBase-input': { py: 0.5 }, '& .MuiFormHelperText-root': { mx: 0, mt: 0.25 } }}
      slotProps={{
        htmlInput: {
          inputMode: 'numeric',
          'aria-required': true,
          'aria-label': `SL làm lần này — ${row.code}`,
        },
      }}
    />
  )
}

/**
 * Cấy nhiều đơn cùng một cây thông: tích đơn Chờ SX · Đã in / bơm sáp, cân cả cây, chụp ảnh cây.
 * Đơn SX SLL bắt buộc nhập số lượng làm lần này — phần còn lại giữ Chờ SX.
 *
 * Bảng đơn chiếm hết chiều cao hộp thoại, ô cân + ảnh ở cột phải và ô số lượng nằm ngay trên dòng
 * đơn: tích bao nhiêu đơn danh sách cũng không bị co lại (2026-12-28).
 */
export function WaxTreeBatchDialog({
  open,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  saving: boolean
  onClose: () => void
  onSave: (payload: Payload) => void
}) {
  const metalTypes = useMetalTypes()
  const fullScreen = useIsMobile()
  const [uploading, setUploading] = useState(false)
  const form = useAppForm<Values>({ defaultValues: EMPTY })

  const list = useQuery({
    queryKey: ['intake-orders', 'wax-tree-candidates'],
    queryFn: () =>
      listIntakeOrdersApi({ status: 'WAX_PRINTED', includeChildren: true, page: 1, pageSize: 200 }),
    enabled: open,
    staleTime: 0,
  })
  const rows: IntakeOrder[] = list.data?.items ?? []

  useEffect(() => {
    if (open) form.reset(EMPTY)
  }, [open, form])

  const picked = useWatch({ control: form.control, name: 'rows' })
  const produceQty = useWatch({ control: form.control, name: 'produceQty' })
  const selected = rows.filter((row) => picked?.[row.id])
  const rootError = form.formState.errors.root?.message
  const hasSelection = selected.length > 0
  useEffect(() => {
    if (hasSelection) form.clearErrors('root')
  }, [hasSelection, form])

  async function submit(values: Values) {
    if (!selected.length) {
      form.setError('root', { message: 'Chọn các đơn cùng cây thông' })
      return
    }
    const grams = Number(values.weight)
    const printedSum = selected.reduce((sum, row) => {
      const leftover = leftoverQty(row)
      const produce =
        row.requestType === 'BULK' ? intQty(values.produceQty[row.id] ?? '') ?? leftover : row.qty
      const wax = Number(row.productWeightGram ?? 0)
      if (wax > 0 && row.qty > 0) return sum + (wax * produce) / row.qty
      return sum + produce
    }, 0)
    if (
      !(await confirmWeights([
        ratioWarning(grams, 'Cây thông', printedSum, 'tổng mẫu sáp đã in', { min: 0.5, max: 100 }),
      ]))
    ) {
      return
    }
    onSave({
      orderIds: selected.map((row) => row.id),
      lines: selected.map((row) => ({
        orderId: row.id,
        ...(row.requestType === 'BULK'
          ? { produceQty: intQty(values.produceQty[row.id] ?? '') ?? undefined }
          : {}),
      })),
      castingTreeWeightGram: grams,
      images: values.images,
    })
  }

  const busy = saving || uploading
  const headCell = { bgcolor: 'background.paper' } as const
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="xl"
      scroll="paper"
      slotProps={{
        paper: {
          sx: {
            height: { lg: '92dvh' },
            maxHeight: { xs: '100dvh', sm: '92dvh' },
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          },
        },
      }}
    >
      <DialogTitle sx={{ flexShrink: 0 }}>Cấy cây thông</DialogTitle>
      <DialogForm form={form} onSubmit={submit}>
        <DialogContent
          dividers
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
            // Màn hẹp xếp dọc thì cuộn cả hộp thoại; màn rộng thì bảng và cột phải tự cuộn riêng.
            overflow: { xs: 'auto', lg: 'hidden' },
            minHeight: 0,
            flex: 1,
          }}
        >
          <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
            Tích các đơn đang Chờ SX · Đã in / bơm sáp cùng một cây. Nhập trọng lượng cả cây — hệ thống chia theo TL
            sáp từng đơn. Đơn SX SLL phải nhập số lượng làm lần này.
          </Typography>
          <Stack
            direction={{ xs: 'column', lg: 'row' }}
            spacing={2}
            sx={{ flex: { lg: 1 }, minHeight: { lg: 0 } }}
          >
            <TableContainer
              sx={{
                flex: { lg: 1 },
                flexShrink: 0,
                minWidth: 0,
                maxHeight: { xs: '60dvh', lg: 'none' },
                overflow: 'auto',
              }}
            >
              <Table size="small" stickyHeader sx={{ '& td, & th': { px: 1 } }}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" sx={headCell} />
                    <TableCell sx={headCell}>Mã SX</TableCell>
                    <TableCell sx={headCell}>Mã đơn</TableCell>
                    <TableCell sx={headCell}>Loại đơn</TableCell>
                    <TableCell sx={headCell}>Mã SP</TableCell>
                    <TableCell sx={headCell}>Sản phẩm</TableCell>
                    <TableCell sx={headCell}>Vàng/bạc</TableCell>
                    <TableCell align="right" sx={headCell}>
                      SL
                    </TableCell>
                    <TableCell align="right" sx={headCell}>
                      TL sáp (g)
                    </TableCell>
                    {fullScreen ? null : (
                      <TableCell sx={{ ...headCell, width: 150, minWidth: 150 }}>SL làm lần này</TableCell>
                    )}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((row) => {
                    const checked = Boolean(picked?.[row.id])
                    const qtyField =
                      checked && row.requestType === 'BULK' ? (
                        <ProduceQtyField row={row} entered={produceQty?.[row.id]} disabled={busy} />
                      ) : null
                    return (
                      <Fragment key={row.id}>
                        <TableRow hover selected={checked}>
                          <TableCell padding="checkbox">
                            <Controller
                              control={form.control}
                              name={`rows.${row.id}`}
                              render={({ field }) => (
                                <Checkbox
                                  size="small"
                                  checked={Boolean(field.value)}
                                  onChange={(_, next) => field.onChange(next)}
                                />
                              )}
                            />
                          </TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>{row.sxCode || '—'}</TableCell>
                          <TableCell>{row.code}</TableCell>
                          <TableCell>
                            <RequestTypeChip type={row.requestType} />
                          </TableCell>
                          <TableCell>{row.trackingCode ?? '—'}</TableCell>
                          <TableCell>{row.productName || '—'}</TableCell>
                          <TableCell>{metalName(metalTypes.data, row.metalType)}</TableCell>
                          <TableCell align="right">
                            {row.qty}
                            {(row.waxReleasedQty ?? 0) > 0 ? (
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                Đang đúc {row.waxReleasedQty} đơn
                              </Typography>
                            ) : null}
                          </TableCell>
                          <TableCell align="right">
                            {row.productWeightGram != null && row.productWeightGram !== ''
                              ? formatQty(row.productWeightGram)
                              : '—'}
                          </TableCell>
                          {fullScreen ? null : <TableCell>{qtyField}</TableCell>}
                        </TableRow>
                        {/* Điện thoại: bảng phải kéo ngang nên ô số lượng xuống dòng riêng, luôn trong tầm nhìn. */}
                        {fullScreen && qtyField ? (
                          <TableRow selected>
                            <TableCell colSpan={9}>
                              <Stack
                                direction="row"
                                spacing={1}
                                sx={{ position: 'sticky', left: 8, width: 300, alignItems: 'baseline' }}
                              >
                                <Typography variant="body2" sx={{ flexShrink: 0, fontWeight: 600 }}>
                                  SL làm lần này
                                </Typography>
                                {qtyField}
                              </Stack>
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    )
                  })}
                  {!rows.length ? (
                    <TableRow>
                      <TableCell colSpan={fullScreen ? 9 : 10} align="center" sx={{ color: 'text.secondary', py: 2 }}>
                        {list.isFetching ? 'Đang tải…' : 'Không có đơn nào chờ cấy cây thông'}
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </TableContainer>
            <Box
              sx={{
                width: { lg: 320 },
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                // Chừa chỗ cho nhãn nổi của ô đầu tiên khi cột tự cuộn.
                pt: 1,
                overflowY: { lg: 'auto' },
              }}
            >
              <FormQtyField<Values>
                name="weight"
                label="Trọng lượng cây thông (g)"
                required
                rules={{ validate: (value) => (Number(value) > 0 ? true : 'Nhập trọng lượng cây thông (gram)') }}
                helperText="VD: 1.250,5 — cân cả cây sau khi cấy"
                size="small"
                fullWidth
                disabled={busy}
              />
              <FormImageField<Values>
                name="images"
                label="Ảnh cây thông"
                kind="CASTING_TREE"
                required
                requiredMessage="Chụp ảnh cây thông"
                onUploadingChange={setUploading}
                readOnly={saving}
              />
              {rootError ? <Alert severity="error">{rootError}</Alert> : null}
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexShrink: 0 }}>
          <Button onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {saving ? 'Đang lưu…' : `Lưu (${selected.length} đơn)`}
          </Button>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
