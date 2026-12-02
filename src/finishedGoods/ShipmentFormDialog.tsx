import { useEffect, useMemo } from 'react'
import type { StageCode } from '../api/productionOrders'
import { STAGE_LABEL } from '../orders/catalog'
import { Alert, Box, Button, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material'
import { useFieldArray, useWatch } from 'react-hook-form'
import { useAppForm } from '../components/ui/form/useAppForm'
import {
  SHIPMENT_CUSTOMERS,
  type FinishedGoodsStockRow,
  type ShipmentCustomer,
  type ShipmentDetail,
  type ShipmentPayload,
} from '../api/finishedGoods'
import { formatMoney } from '../api/inventory'
import {
  CrudDialogShell,
  FormMoneyField,
  FormRow,
  FormSearchSelect,
  FormSelect,
  FormTextField,
  TextInput,
  TrashIcon,
} from '../components/ui'
import { FormFreeSoloField } from '../orders/FreeSoloFields'
import { gramOf, formatGram, invoiceAmount, INVOICE_FIELD_LABELS, missingInvoiceFields } from './invoice'

type LineValues = {
  orderCode: string
  qty: string
  /** Chỉ dùng khi đơn không tự tính được TL từ Xi. */
  weightGram: string
  materialUnitPrice: string
  laborAmount: string
  stoneAmount: string
  otherAmount: string
  note: string
  /** Mã của khách in trên phiếu — điền sẵn từ đơn, sửa được. */
  customerCode: string
}

type OrderStockInfo = {
  remaining: number
  unitCost: string
  netWeightPerUnit: string | null
  description: string
  sizeLabel: string | null
  mainMaterial: string | null
  qtyUnit: string | null
  customerCode: string | null
  /** Mã hiện trên màn Tồn: Mã SX của lệnh, hoặc mã sản xuất nhập tay (tồn đầu kỳ). */
  stockCode: string | null
  /** Mã đơn hàng DH…; null = đơn tạo tay / tồn đầu kỳ. */
  intakeCode: string | null
  /** Khách gợi ý theo đơn (VCB / VPC / Khách lẻ). */
  customerSource: ShipmentCustomer | null
  /** Người đặt đơn — Người nhận hàng trên phiếu. */
  placedBy: string | null
  /** Khâu QC cân ra TL tự tính; khác Xi = đơn bỏ qua Xi, TL lấy từ khâu cân sau cùng. */
  measuredStage: StageCode | null
}

const CUSTOMER_OPTIONS = SHIPMENT_CUSTOMERS.map((value) => ({ value, label: value }))

/** Nhãn chọn hàng trên phiếu xuất: mã đơn hàng DH…, không có thì Mã SX, cuối cùng là mã lệnh. */
function pickLabel(info: OrderStockInfo | undefined, orderCode: string) {
  return info?.intakeCode?.trim() || info?.stockCode || orderCode
}

/** Hình thức thanh toán điền sẵn trên phiếu xuất (tiền mặt / chuyển khoản). */
const DEFAULT_PAYMENT_METHOD = 'TM/CK'

type FormValues = {
  shippedAt: string
  customerName: string
  paymentMethod: string
  note: string
  lines: LineValues[]
  editReason?: string
}

const EMPTY_LINE: LineValues = {
  orderCode: '',
  qty: '1',
  weightGram: '',
  materialUnitPrice: '',
  laborAmount: '',
  stoneAmount: '',
  otherAmount: '',
  note: '',
  customerCode: '',
}

function lineFromStock(orderCode: string | null | undefined, stock: FinishedGoodsStockRow[]): LineValues {
  const code = orderCode?.trim()
  if (!code) return { ...EMPTY_LINE }
  const row = stock.find((item) => item.orderCode === code)
  if (!row) return { ...EMPTY_LINE, orderCode: code }
  return {
    ...EMPTY_LINE,
    orderCode: code,
    qty: String(row.remainingQty >= 1 ? row.remainingQty : 1),
    note: row.description,
    customerCode: row.customerCode ?? '',
  }
}

const digitsOnly = (value: string) => value.replace(/\D/g, '')

/** Số gram: chữ số, một dấu thập phân (nhận cả dấu phẩy), tối đa 2 số lẻ. */
function gramInput(value: string) {
  const [int = '', ...rest] = value.replace(',', '.').replace(/[^\d.]/g, '').split('.')
  return rest.length ? `${int}.${rest.join('').slice(0, 2)}` : int
}

/** Tiền từ API → chuỗi chữ số cho ô nhập; giữ "0" (tiền đá 0 là đã nhập), null là ô trống. */
function moneyInput(value: string | null) {
  return value == null ? '' : String(Math.round(Number(value)))
}

/** Viền vàng cho ô còn trống khiến phiếu chưa in được. */
const MISSING_SX = {
  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'warning.main', borderWidth: 2 },
  '& .MuiInputLabel-root': { color: 'warning.dark' },
}

const MONEY_FIELDS = [
  ['materialUnitPrice', 'Đơn giá NL'],
  ['laborAmount', 'Tiền công'],
  ['stoneAmount', 'Tiền đá'],
  ['otherAmount', 'Chi phí khác'],
] as const

function todayYmd() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Lập / sửa phiếu xuất hàng thành phẩm. Mỗi dòng là một đơn còn hàng trong kho;
 * SL không vượt tồn còn lại, chi phí hiện theo giá vốn hiện tại (chụp lại khi lưu).
 */
export function ShipmentFormDialog({
  open,
  shipment,
  stock,
  paymentMethods,
  initialOrderCodes,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  /** `null` = lập phiếu mới. */
  shipment: ShipmentDetail | null
  stock: FinishedGoodsStockRow[]
  paymentMethods: string[]
  /** Đơn chọn sẵn (mã lệnh) — mỗi đơn một dòng, vd tick nhiều đơn ở tab Tồn rồi bấm Xuất. */
  initialOrderCodes?: string[]
  saving: boolean
  onClose: () => void
  onSave: (payload: ShipmentPayload) => void
}) {
  const form = useAppForm<FormValues>({
    defaultValues: { shippedAt: '', customerName: '', paymentMethod: '', note: '', lines: [EMPTY_LINE] },
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const initialCodesKey = (initialOrderCodes ?? []).map((code) => code.trim()).filter(Boolean).join(',')
  const initialCodes = useMemo(() => (initialCodesKey ? [...new Set(initialCodesKey.split(','))] : []), [initialCodesKey])

  useEffect(() => {
    if (!open) return
    form.reset(
      shipment
        ? {
            shippedAt: shipment.shippedAt,
            // Phiếu cũ ghi tên người ở ô khách thì bắt chọn lại một trong ba nhóm.
            customerName: (SHIPMENT_CUSTOMERS as readonly string[]).includes(shipment.customerName)
              ? shipment.customerName
              : '',
            paymentMethod: shipment.paymentMethod || DEFAULT_PAYMENT_METHOD,
            note: shipment.note ?? '',
            lines: shipment.lines.map((line) => ({
              orderCode: line.orderCode,
              qty: String(line.qty),
              weightGram: line.weightGram ?? '',
              materialUnitPrice: moneyInput(line.materialUnitPrice),
              laborAmount: moneyInput(line.laborAmount),
              stoneAmount: moneyInput(line.stoneAmount),
              otherAmount: moneyInput(line.otherAmount),
              note: line.note ?? '',
              customerCode: line.customerCode ?? '',
            })),
          }
        : {
            shippedAt: todayYmd(),
            customerName: '',
            // Hình thức thanh toán mặc định TM/CK (tiền mặt / chuyển khoản) — 2026-11-30.
            paymentMethod: DEFAULT_PAYMENT_METHOD,
            note: '',
            lines: initialCodes.length
              ? initialCodes.map((code) => lineFromStock(code, stock))
              : [{ ...EMPTY_LINE }],
          },
    )
  }, [open, shipment, initialCodes, form])

  // Tồn về sau khi mở hộp: điền SL / ghi chú / mã khách cho các dòng chọn sẵn chưa được điền.
  useEffect(() => {
    if (!open || shipment || !initialCodes.length) return
    initialCodes.forEach((code, index) => {
      const line = form.getValues(`lines.${index}`)
      if (!line || line.orderCode !== code || line.note) return
      const filled = lineFromStock(code, stock)
      if (!filled.note && filled.qty === '1') return
      form.setValue(`lines.${index}.qty`, filled.qty)
      form.setValue(`lines.${index}.note`, filled.note)
      form.setValue(`lines.${index}.customerCode`, filled.customerCode)
    })
  }, [open, shipment, initialCodes, stock, form])

  // Khi sửa, SL của chính phiếu này được cộng lại vào tồn khả dụng.
  const available = useMemo(() => {
    const map = new Map<string, OrderStockInfo>()
    for (const row of stock) {
      map.set(row.orderCode, {
        remaining: row.remainingQty,
        unitCost: row.unitCost,
        netWeightPerUnit: row.netWeightPerUnit ?? null,
        description: row.description,
        sizeLabel: row.sizeLabel,
        mainMaterial: row.mainMaterial,
        qtyUnit: row.qtyUnit,
        customerCode: row.customerCode,
        stockCode: row.sxCode ?? (row.model3dCode?.trim() || null),
        intakeCode: row.intakeCode,
        customerSource: row.customerSource ?? null,
        placedBy: row.placedBy ?? null,
        measuredStage: row.measuredStage ?? null,
      })
    }
    for (const line of shipment?.lines ?? []) {
      const current = map.get(line.orderCode)
      map.set(line.orderCode, {
        remaining: (current?.remaining ?? 0) + line.qty,
        unitCost: current?.unitCost ?? line.unitCost,
        netWeightPerUnit: current?.netWeightPerUnit ?? line.netWeightPerUnit,
        description: current?.description ?? line.description,
        sizeLabel: current?.sizeLabel ?? line.sizeLabel,
        mainMaterial: current?.mainMaterial ?? line.mainMaterial,
        qtyUnit: current?.qtyUnit ?? null,
        customerCode: current?.customerCode ?? line.customerCode,
        stockCode: current?.stockCode ?? null,
        intakeCode: current?.intakeCode ?? line.intakeCode,
        customerSource: current?.customerSource ?? null,
        placedBy: current?.placedBy ?? line.placedBy ?? null,
        measuredStage: current?.measuredStage ?? null,
      })
    }
    return map
  }, [stock, shipment])

  // Xuất theo tồn kho thành phẩm: chỉ liệt kê mặt hàng còn tồn (cộng cả hàng
  // đang nằm trên chính phiếu khi sửa), hiện bằng mã đơn hàng DH….
  // Giá trị lưu vẫn là mã lệnh (A00x) vì tồn và phiếu xuất đều khoá theo lệnh; một đơn hàng
  // tách nhiều lệnh (lô SX SLL, lệnh bù) thì dòng phụ có mã lệnh để phân biệt.
  const orderOptions = useMemo(() => {
    const items = Array.from(available.entries())
      .filter(([, info]) => info.remaining > 0)
      .map(([orderCode, info]) => ({
        id: orderCode,
        name: pickLabel(info, orderCode),
        secondary: [
          pickLabel(info, orderCode) !== orderCode ? orderCode : null,
          info.description,
          info.sizeLabel ? `size ${info.sizeLabel}` : null,
          `còn ${info.remaining}${info.qtyUnit ? ` ${info.qtyUnit}` : ''}`,
        ]
          .filter(Boolean)
          .join(' · '),
      }))
    // Đơn đang chọn sẵn mà hết tồn vẫn phải hiện để không mất nhãn trên ô.
    const seen = new Set(items.map((item) => item.id))
    for (const code of [...initialCodes].reverse()) {
      if (seen.has(code)) continue
      items.unshift({ id: code, name: pickLabel(available.get(code), code), secondary: 'hết tồn' })
    }
    return items
  }, [available, initialCodes])

  function applyOrder(index: number, code: string) {
    const info = available.get(code)
    form.setValue(`lines.${index}.qty`, String(info && info.remaining >= 1 ? info.remaining : 1), {
      shouldDirty: true,
    })
    form.setValue(`lines.${index}.note`, info?.description ?? '', {
      shouldDirty: true,
    })
    form.setValue(`lines.${index}.customerCode`, info?.customerCode ?? '', { shouldDirty: true })
  }

  const watched = useWatch({ control: form.control, name: 'lines' })

  /** Người nhận hàng = người đặt các đơn đang chọn (không lặp). */
  const receiverName = Array.from(
    new Set((watched ?? []).map((line) => (line.orderCode ? available.get(line.orderCode)?.placedBy : null)).filter(Boolean)),
  ).join(', ')

  // Phiếu mới: Khách hàng chưa chọn thì điền theo đơn đầu tiên đoán được (VPC / VCB…); người lập đổi được.
  const suggestedCustomer = (watched ?? [])
    .map((line) => (line.orderCode ? available.get(line.orderCode)?.customerSource : null))
    .find(Boolean)
  useEffect(() => {
    if (!open || shipment || !suggestedCustomer || form.getValues('customerName')) return
    form.setValue('customerName', suggestedCustomer, { shouldDirty: true })
  }, [open, shipment, suggestedCustomer, form])
  /** TL hệ thống tự tính (chỉ); null = đơn chưa có TL QC cân nào, người lập nhập tay. */
  const autoWeight = (line: LineValues | undefined) =>
    line?.orderCode ? gramOf(available.get(line.orderCode)?.netWeightPerUnit, Number(line.qty) || 0) : null
  const invoiceOf = (line: LineValues) => ({
    weightGram: autoWeight(line) ?? line.weightGram,
    materialUnitPrice: line.materialUnitPrice,
    laborAmount: line.laborAmount,
    stoneAmount: line.stoneAmount,
    otherAmount: line.otherAmount,
  })
  const totals = (watched ?? []).reduce(
    (acc, line) => {
      const qty = Number(line.qty) || 0
      const cost = Number(available.get(line.orderCode)?.unitCost ?? 0)
      return {
        qty: acc.qty + qty,
        amount: acc.amount + invoiceAmount(invoiceOf(line)),
        cost: acc.cost + qty * cost,
      }
    },
    { qty: 0, amount: 0, cost: 0 },
  )
  /** Dòng nào còn trống khoản nào — để báo đúng tên ô và tô viền ô đó. */
  const missingByLine = (watched ?? []).map((line) => (line.orderCode ? missingInvoiceFields(invoiceOf(line)) : []))
  const incompleteLines = (watched ?? []).flatMap((line, index) =>
    missingByLine[index].length ? [{ index, orderCode: line.orderCode, missing: missingByLine[index] }] : [],
  )

  // Nhiều dòng cùng một đơn thì cộng dồn SL để so với tồn.
  const overStock = Array.from(
    (watched ?? []).reduce((map, line) => {
      if (line.orderCode) map.set(line.orderCode, (map.get(line.orderCode) ?? 0) + (Number(line.qty) || 0))
      return map
    }, new Map<string, number>()),
  ).filter(([code, qty]) => qty > (available.get(code)?.remaining ?? 0))

  function submit(values: FormValues) {
    if (overStock.length) return
    onSave({
      shippedAt: shipment?.shippedAt ?? todayYmd(),
      customerName: values.customerName,
      paymentMethod: values.paymentMethod.trim() || undefined,
      note: values.note.trim() || undefined,
      lines: values.lines.map((line) => ({
        orderCode: line.orderCode,
        qty: Number(line.qty),
        weightGram: autoWeight(line) ? undefined : line.weightGram || undefined,
        materialUnitPrice: line.materialUnitPrice || undefined,
        laborAmount: line.laborAmount || undefined,
        stoneAmount: line.stoneAmount || undefined,
        otherAmount: line.otherAmount || undefined,
        note: line.note.trim() || undefined,
        customerCode: line.customerCode.trim() || undefined,
      })),
      editReason: values.editReason?.trim() || undefined,
    })
  }

  const title = shipment ? `Sửa phiếu xuất ${shipment.code}` : 'Lập phiếu xuất hàng'

  return (
    <CrudDialogShell<FormValues>
      open={open}
      kind={shipment ? 'edit' : 'create'}
      titles={{ create: title, edit: title, view: title }}
      form={form}
      onSubmit={submit}
      saving={saving}
      submitDisabled={overStock.length > 0}
      submitLabel={shipment ? 'Lưu' : 'Lập phiếu'}
      maxWidth="lg"
      onClose={onClose}
      onExited={() => undefined}
      editLog={shipment ? { entityType: 'fg_shipment', entityId: shipment.code } : undefined}
    >
      <Typography variant="body2" sx={{ fontWeight: 700, mt: 1 }}>
        Hàng xuất
      </Typography>

      <Stack spacing={1}>
        {lines.fields.map((field, index) => {
          const line = watched?.[index]
          const info = line?.orderCode ? available.get(line.orderCode) : undefined
          const auto = autoWeight(line)
          const missing = new Set(missingByLine[index] ?? [])
          return (
            <Paper key={field.id} variant="outlined" sx={{ p: 1.25 }}>
              <Box
                sx={{
                  display: 'grid',
                  gap: 1.25,
                  alignItems: 'start',
                  gridTemplateColumns: {
                    xs: '1fr 1fr',
                    md: 'minmax(0, 2fr) 72px 96px repeat(4, minmax(0, 1fr)) 40px',
                  },
                  '& > :first-of-type': { gridColumn: { xs: '1 / -1', md: 'auto' } },
                }}
              >
                <FormSearchSelect<FormValues>
                  name={`lines.${index}.orderCode`}
                  label="Mã đơn hàng"
                  options={orderOptions}
                  required
                  placeholder="Chọn hàng trong kho thành phẩm…"
                  noOptionsText="Kho thành phẩm không còn hàng"
                  onPicked={(code) => applyOrder(index, code)}
                />
                <FormTextField<FormValues>
                  name={`lines.${index}.qty`}
                  label="SL"
                  required
                  transform={digitsOnly}
                  slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                  rules={{
                    validate: (value) => {
                      const next = Number(value) || 0
                      if (next < 1) return 'Từ 1'
                      if (info && next > info.remaining) return `Còn ${info.remaining}`
                      return true
                    },
                  }}
                />
                {auto ? (
                  <Tooltip title={autoWeightTitle(info?.measuredStage)}>
                    <span>
                      <TextInput label="TL (g)" value={formatGram(auto)} readOnly />
                    </span>
                  </Tooltip>
                ) : (
                  <FormTextField<FormValues>
                    name={`lines.${index}.weightGram`}
                    label="TL (g)"
                    sx={missing.has('weightGram') ? MISSING_SX : undefined}
                    transform={gramInput}
                    slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                  />
                )}
                {MONEY_FIELDS.map(([key, label]) => (
                  <FormMoneyField<FormValues>
                    key={key}
                    name={`lines.${index}.${key}`}
                    label={label}
                    sx={missing.has(key) ? MISSING_SX : undefined}
                  />
                ))}
                <Tooltip title="Bỏ dòng">
                  <span>
                    <IconButton
                      aria-label="Bỏ dòng"
                      color="error"
                      disabled={lines.fields.length === 1}
                      onClick={() => lines.remove(index)}
                    >
                      <TrashIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
              <Box
                sx={{
                  display: 'grid',
                  gap: 1.25,
                  mt: 1,
                  alignItems: 'center',
                  gridTemplateColumns: { xs: '1fr', md: '220px minmax(0, 1fr) auto' },
                }}
              >
                <FormTextField<FormValues>
                  name={`lines.${index}.customerCode`}
                  label="Mã của khách"
                  placeholder="Lấy theo đơn"
                  clearable
                />
                <FormTextField<FormValues> name={`lines.${index}.note`} label="Ghi chú dòng" />
                <Typography variant="body2" sx={{ textAlign: { md: 'right' } }}>
                  Thành tiền: <b>{line ? formatMoney(String(invoiceAmount(invoiceOf(line)))) : '0'}</b>
                  <Typography component="span" variant="caption" color="text.secondary">
                    {' '}
                    · Chi phí: {info ? formatMoney(String(Math.round((Number(line?.qty) || 0) * Number(info.unitCost)))) : '—'}
                  </Typography>
                </Typography>
              </Box>
              {info ? (
                <Typography variant="caption" color="text.secondary">
                  {[
                    info.description,
                    info.sizeLabel ? `size ${info.sizeLabel}` : null,
                    info.mainMaterial,
                    `còn ${info.remaining}${info.qtyUnit ? ` ${info.qtyUnit}` : ''} trong kho`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              ) : line?.orderCode ? (
                <Typography variant="caption" color="warning.main">
                  Đơn chưa vào kho thành phẩm — không xuất được cho đến khi có tồn.
                </Typography>
              ) : null}
            </Paper>
          )
        })}
      </Stack>

      <Button size="small" onClick={() => lines.append(EMPTY_LINE)} sx={{ alignSelf: 'flex-start' }}>
        + Thêm dòng
      </Button>

      <FormRow columns={4}>
        <FormSelect<FormValues>
          name="customerName"
          label="Khách hàng"
          required
          options={CUSTOMER_OPTIONS}
          placeholder="VCB / VPC / Khách lẻ"
        />
        <TextInput
          label="Người nhận hàng"
          value={receiverName || '—'}
          readOnly
          helperText="Người đặt đơn"
        />
        <FormFreeSoloField<FormValues>
          name="paymentMethod"
          label="Hình thức thanh toán"
          options={paymentMethods}
        />
        <FormTextField<FormValues> name="note" label="Ghi chú phiếu" />
      </FormRow>

      {incompleteLines.length > 0 ? (
        <Alert severity="info" sx={{ py: 0 }}>
          {incompleteLines.map(({ index, orderCode, missing }) => (
            <div key={index}>
              Dòng {index + 1} ({pickLabel(available.get(orderCode), orderCode)}) còn trống: <b>{missing.map((key) => INVOICE_FIELD_LABELS[key]).join(', ')}</b>
            </div>
          ))}
          Vẫn lưu được nhưng chưa in được. Khoản không có thì nhập 0.
        </Alert>
      ) : null}

      {overStock.map(([code, qty]) => (
        <Alert key={code} severity="error" sx={{ py: 0 }}>
          Đơn {pickLabel(available.get(code), code)} xuất tổng {qty} nhưng chỉ còn {available.get(code)?.remaining ?? 0} trong kho.
        </Alert>
      ))}

      <Box sx={{ p: 1.25, bgcolor: '#f8f3eb', borderRadius: 1 }}>
        <Typography variant="body2">
          Tổng SL <b>{totals.qty}</b> · Thành tiền <b>{formatMoney(String(totals.amount))}</b> · Chi phí (giá vốn
          hiện tại) <b>{formatMoney(String(Math.round(totals.cost)))}</b>
        </Typography>
      </Box>
    </CrudDialogShell>
  )
}

/** Cách tính TL tự động: theo Xi, hoặc theo khâu cân sau cùng khi đơn bỏ qua Xi. */
function autoWeightTitle(stage: StageCode | null | undefined) {
  if (!stage || stage === 'PLATING') return '(TL sau Xi − TL đá) + (TL sau Xi − TL đá) × 0,095'
  const label = STAGE_LABEL[stage]
  return stage === 'FILING'
    ? `Đơn không qua Xi — TL QC cân ở ${label} × 1,095 (chưa gắn đá nên không trừ đá)`
    : `Đơn không qua Xi — (TL QC cân ở ${label} − TL đá) × 1,095`
}
