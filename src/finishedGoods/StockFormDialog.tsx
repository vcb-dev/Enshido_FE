import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Typography,
} from '@mui/material'
import { useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import {
  FG_FLOW_STATUS,
  fgFlowStatus,
  type FinishedGoodsStockRow,
  type UpsertReceiptPayload,
} from '../api/finishedGoods'
import { formatMoney, formatQty, moneyDigitsFromApi } from '../api/inventory'
import type { OrderImage } from '../api/productionOrders'
import {
  FormEditReasonBlock,
  Form,
  FormMoneyField,
  FormQtyField,
  FormRow,
  FormSelect,
  FormTextField,
} from '../components/ui'
import type { CrudDialogKind } from '../hooks/useCrudDialog'
import { useIsMobile } from '../hooks/useBreakpoint'
import { StockFigureGrid } from '../warehouses/StockFigureGrid'
import { finishedGoodsQtyUnitOptions, stockProfile, THANH_PHAM_WAREHOUSE } from '../warehouses/catalog'
import { validateStockName } from '../warehouses/stockName'
import { platingColorOptions } from '../orders/catalog'
import { fgWeightOf } from './fgWeight'
import { FormFgMaterialSelect, isSilverFgMaterial } from './FgMaterialSelect'
import { FormImageField } from '../orders/FormImageField'
import { IntakeImageThumbs } from '../intake/IntakeImageThumbs'

type FormValues = {
  model3dCode: string
  description: string
  qtyUnit: string
  sizeLabel: string
  mainMaterial: string
  platingColor: string
  stockUnitPrice: string
  openingQty: string
  /** Trọng lượng một thành phẩm (g). */
  weight: string
  images: OrderImage[]
  editReason: string
}

const EMPTY: FormValues = {
  model3dCode: '',
  description: '',
  qtyUnit: '',
  sizeLabel: '',
  mainMaterial: '',
  platingColor: '',
  stockUnitPrice: '',
  openingQty: '',
  weight: '',
  images: [],
  editReason: '',
}

function formValuesFromRow(row: FinishedGoodsStockRow | null): FormValues {
  if (!row) return EMPTY
  return {
    model3dCode: row.model3dCode ?? '',
    description: row.description,
    qtyUnit: row.qtyUnit ?? '',
    sizeLabel: row.sizeLabel ?? '',
    mainMaterial: row.mainMaterial ?? '',
    platingColor: row.platingColor ?? '',
    stockUnitPrice: moneyDigitsFromApi(row.unitCost),
    openingQty: row.openingQty || '0',
    weight: row.weight ?? '',
    images: (row.images ?? []).map((image) => ({ ...image, kind: 'PRODUCT' as const })),
    editReason: '',
  }
}

function todayYmd() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function FinishedGoodsStockDialog({
  open,
  kind,
  row,
  nameSuggestions,
  saving,
  onClose,
  onSaved,
}: {
  open: boolean
  kind: CrudDialogKind
  row: FinishedGoodsStockRow | null
  nameSuggestions: string[]
  saving: boolean
  onClose: () => void
  onSaved: (payload: UpsertReceiptPayload) => void
}) {
  const fullScreen = useIsMobile()
  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      fullScreen={fullScreen}
      maxWidth="lg"
    >
      {open ? (
        kind === 'view' && row ? (
          <StockView row={row} onClose={onClose} />
        ) : (
          <StockForm
            key={row?.id ?? 'create'}
            kind={kind}
            row={row}
            nameSuggestions={nameSuggestions}
            saving={saving}
            onClose={onClose}
            onSaved={onSaved}
          />
        )
      ) : null}
    </Dialog>
  )
}

function StockForm({
  kind,
  row,
  nameSuggestions,
  saving,
  onClose,
  onSaved,
}: {
  kind: CrudDialogKind
  row: FinishedGoodsStockRow | null
  nameSuggestions: string[]
  saving: boolean
  onClose: () => void
  onSaved: (payload: UpsertReceiptPayload) => void
}) {
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  const readOnly = kind === 'view'
  const initial = useMemo(() => formValuesFromRow(row), [row])
  const form = useAppForm<FormValues>({ defaultValues: initial })
  const openingQty = useWatch({ control: form.control, name: 'openingQty' })
  const stockUnitPrice = useWatch({ control: form.control, name: 'stockUnitPrice' })
  const mainMaterial = useWatch({ control: form.control, name: 'mainMaterial' })
  const platingColor = useWatch({ control: form.control, name: 'platingColor' })
  const showPlating = isSilverFgMaterial(mainMaterial)
  const model3dReadOnly = Boolean(row && !row.isOpening)
  // Ảnh + trọng lượng nhập tay chỉ cho thành phẩm tạo trên Tồn — hàng từ lệnh SX giữ ảnh / TL của lệnh.
  const manualEntry = !row || row.isOpening
  // Hàng sản xuất: TL tay để trống thì bảng Tồn dùng TL QC cân gần nhất.
  const measured = row && !row.isOpening ? fgWeightOf({ ...row, weight: null }) : null
  const measuredHint = measured
    ? `Để trống = theo ${measured.source}: ${measured.text} / 1 sp`
    : 'Đơn chưa có lần QC cân — nhập TL một thành phẩm'
  const [uploading, setUploading] = useState(false)

  const inQty = row?.inQty ?? '0'
  const inAmount = row?.inAmount ?? '0'
  const outQty = row?.outQty ?? '0'
  const outAmount = row?.outAmount ?? '0'
  const openingAmount = String(Math.round((Number(openingQty) || 0) * (Number(stockUnitPrice) || 0)))
  const qty = String((Number(openingQty) || 0) + (Number(inQty) || 0) - (Number(outQty) || 0))
  const amount = String(
    Math.round((Number(openingAmount) || 0) + (Number(inAmount) || 0) - (Number(outAmount) || 0)),
  )

  useEffect(() => {
    form.setValue('editReason', '')
    form.clearErrors('editReason')
  }, [row?.id, kind, form])

  function submit(values: FormValues) {
    if (readOnly) return
    onSaved({
      orderCode: row?.orderCode,
      model3dCode: values.model3dCode.trim(),
      description: values.description.trim(),
      mainMaterial: values.mainMaterial.trim() || undefined,
      platingColor: isSilverFgMaterial(values.mainMaterial) ? values.platingColor.trim() : '',
      stockUnitPrice: values.stockUnitPrice || '0',
      qty: row
        ? row.isOpening
          ? Number(values.openingQty) || 0
          : row.receivedQty
        : Number(values.openingQty) || 0,
      receivedAt: row ? row.receivedAt.slice(0, 10) : todayYmd(),
      sizeLabel: values.sizeLabel.trim() || undefined,
      qtyUnit: values.qtyUnit.trim() || undefined,
      ...(manualEntry
        ? {
            weightGram: values.weight.trim() || undefined,
            images: values.images.map(({ url, publicId, width, height }) => ({
              url,
              publicId,
              width,
              height,
            })),
          }
        : // Hàng sản xuất: chỉ TL tay; xoá trống ô đang có số = gửi 0, quay về TL QC cân.
          { weightGram: values.weight.trim() || (row?.weight ? '0' : undefined) }),
      editReason: values.editReason.trim() || undefined,
    })
  }

  return (
      <Form form={form} onSubmit={submit}>
        <DialogTitle sx={{ pb: 0.5, fontWeight: 700 }}>
          {kind === 'view'
            ? `Chi tiết ${row?.description || profile.noun}`
            : row
              ? `Chỉnh sửa ${row.description || profile.noun}`
              : profile.createLabel}
        </DialogTitle>
        <DialogContent
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            pt: 1,
            overflowX: 'hidden',
            pointerEvents: readOnly ? 'none' : undefined,
            '& .MuiFormLabel-asterisk':
              kind === 'view' ? { display: 'none' } : { color: 'error.main' },
          }}
        >
          <FormTextField<FormValues>
            name="model3dCode"
            label={profile.skuLabel}
            required
            autoFocus={!row}
            readOnly={readOnly || model3dReadOnly}
            rules={{
              validate: (value) =>
                Boolean(String(value ?? '').trim()) || `Nhập ${profile.skuLabel.toLowerCase()}`,
            }}
          />
          <FormTextField<FormValues>
            name="description"
            label={profile.nameLabel}
            required
            autoFocus={Boolean(row)}
            readOnly={readOnly}
            suggestions={nameSuggestions}
            helperText={row ? undefined : 'Gõ phần đầu — Tab hoặc click để nhận gợi ý'}
            sx={{ mt: 1.5 }}
          onBlur={() => {
            if (!String(form.getValues('description') ?? '').trim()) return
            void form.trigger('description')
          }}
          rules={{
            validate: (value) =>
              validateStockName(value, {
                existing: nameSuggestions,
                self: row?.description,
                label: profile.nameLabel,
              }),
          }}
          />
          <FormRow columns={3}>
            <FormSelect<FormValues>
              name="qtyUnit"
              label="Đơn vị"
              required
              placeholder="Chọn đơn vị…"
            options={finishedGoodsQtyUnitOptions(row?.qtyUnit)}
            />
            <FormTextField<FormValues> name="sizeLabel" label="Size" placeholder="7, US 10, 16cm…" />
          <FormFgMaterialSelect name="mainMaterial" readOnly={readOnly} />
          {showPlating ? (
            <FormSelect<FormValues>
              name="platingColor"
              label="Màu xi"
              placeholder="Chọn màu xi…"
              clearable
              options={platingColorOptions(platingColor)}
            />
          ) : null}
            <FormMoneyField<FormValues>
              name="stockUnitPrice"
              label="Đơn giá tồn"
              slotProps={{
                htmlInput: { inputMode: 'numeric', style: { textAlign: 'right' } },
              }}
            />
            {manualEntry ? (
              <FormQtyField<FormValues>
                name="openingQty"
                label="Số lượng"
                helperText={row ? 'Số lượng tồn đầu kỳ' : 'Số lượng nhập vào kho'}
                required={!row}
                readOnly={readOnly}
                rules={{
                  validate: (value) => {
                    const raw = String(value ?? '').trim()
                    const n = Number(raw || 0)
                    if (!Number.isInteger(n) || n < 0) return 'Số lượng phải là số nguyên'
                    if (row) return true
                    return n > 0 || 'Nhập số lượng thành phẩm'
                  },
                }}
              />
            ) : null}
            {manualEntry || row ? (
              <FormQtyField<FormValues>
                name="weight"
                label="Trọng lượng (g)"
                helperText={
                  manualEntry
                    ? 'Trọng lượng một thành phẩm'
                    : measuredHint
                }
                required={!row}
                readOnly={readOnly}
                rules={{
                  validate: (value) => {
                    const raw = String(value ?? '').trim()
                    if (!raw) return row ? true : 'Nhập trọng lượng thành phẩm (g)'
                    return Number(raw) > 0 || 'Trọng lượng phải lớn hơn 0'
                  },
                }}
              />
            ) : null}
          </FormRow>
          {manualEntry ? (
            <FormImageField<FormValues>
              name="images"
              label="Ảnh thành phẩm"
              kind="PRODUCT"
              required={!row}
              requiredMessage="Chụp ít nhất một ảnh thành phẩm"
              onUploadingChange={setUploading}
              readOnly={readOnly || saving}
            />
          ) : null}

          {/* SL tồn đầu kỳ nhập ở ô Số lượng phía trên — bảng chỉ để xem. */}
          <StockFigureGrid
            values={{ openingQty, openingAmount, inQty, inAmount, outQty, outAmount, qty, amount }}
            notes
          />
          <Typography variant="body2" sx={{ color: '#1e8449', fontWeight: 600, px: 0.25 }}>
            Tồn: SL {formatQty(qty)} · TT {formatMoney(amount)}
          </Typography>
        {row ? (
          <FormEditReasonBlock<FormValues>
            name="editReason"
            entityType="fg_receipt"
            entityId={row.id}
            required={kind === 'edit'}
            readOnly={kind === 'view'}
          />
        ) : null}
        </DialogContent>
        <DialogActions>
          {kind === 'view' ? (
            <Button onClick={onClose} variant="contained">
              Đóng
            </Button>
          ) : (
            <>
              <Button onClick={onClose} disabled={saving}>
                Hủy
              </Button>
            <Button
              type="submit"
              variant="contained"
              loading={saving}
              loadingPosition="start"
              disabled={uploading}
            >
                {row ? 'Lưu' : profile.createLabel}
              </Button>
            </>
          )}
        </DialogActions>
      </Form>
  )
}

function StockView({ row, onClose }: { row: FinishedGoodsStockRow; onClose: () => void }) {
  const profile = stockProfile(THANH_PHAM_WAREHOUSE)
  const flow = FG_FLOW_STATUS[fgFlowStatus(row)]

  return (
    <>
      <DialogTitle sx={{ pb: 1 }}>
        <Typography component="span" variant="h6" sx={{ fontWeight: 700, display: 'block' }}>
          Chi tiết {row.description || profile.noun}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {row.model3dCode?.trim() || row.orderCode}
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2.25, pt: 0.5 }}>
        <Paper variant="outlined" sx={{ p: 1.75 }}>
          <SectionTitle>Thành phẩm</SectionTitle>
          <Box
            sx={{
              display: 'grid',
              gap: 1.75,
              gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, minmax(0, 1fr))' },
            }}
          >
            <Fact label={profile.skuLabel} value={row.model3dCode} />
            <Fact label={profile.nameLabel} value={row.description} />
            <Fact label="Đơn vị" value={row.qtyUnit} />
            <Fact label="Size" value={row.sizeLabel} />
            <Fact label="Chất liệu" value={row.mainMaterial} />
            {isSilverFgMaterial(row.mainMaterial) ? (
              <Fact label="Màu xi" value={row.platingColor} />
            ) : null}
            <Fact label="Đơn giá tồn" value={formatMoney(row.unitCost)} />
            <Fact
              label="Trọng lượng"
              value={(() => {
                const weight = fgWeightOf(row)
                if (!weight) return null
                return weight.source ? `${weight.text} (${weight.source})` : weight.text
              })()}
            />
            <Fact
              label="Trạng thái kho"
              value={<Chip size="small" variant="outlined" color={flow.color} label={flow.label} />}
            />
            <Fact
              label="Trạng thái thành phẩm"
              value={
                <Chip
                  size="small"
                  variant="outlined"
                  label={row.costWarnings > 0 ? `${row.availabilityLabel} ⚠` : row.availabilityLabel}
                />
              }
            />
          </Box>
        </Paper>

        {row.images?.length ? (
          <Paper variant="outlined" sx={{ p: 1.75 }}>
            <IntakeImageThumbs
              label="Ảnh thành phẩm"
              images={row.images.map((image) => ({ ...image, kind: 'PRODUCT' as const }))}
            />
          </Paper>
        ) : null}

        <Paper variant="outlined" sx={{ p: 1.75 }}>
          <SectionTitle>Số liệu tồn</SectionTitle>
          <StockFigureGrid
            values={{
              openingQty: row.openingQty,
              openingAmount: row.openingAmount,
              inQty: row.inQty,
              inAmount: row.inAmount,
              outQty: row.outQty,
              outAmount: row.outAmount,
              qty: row.qty,
              amount: row.amount,
            }}
            notes
          />
          <Typography variant="body2" sx={{ color: '#1e8449', fontWeight: 600, mt: 1.5 }}>
            Tồn: SL {formatQty(row.qty)} · TT {formatMoney(row.amount)}
          </Typography>
        </Paper>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} variant="contained">
          Đóng
        </Button>
      </DialogActions>
    </>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.25 }}>
      {children}
    </Typography>
  )
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  const empty = value == null || value === ''
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.25 }}>
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
        {empty ? '—' : value}
      </Typography>
    </Box>
  )
}

