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
import { formatGram, invoiceAmount, INVOICE_FIELD_LABELS, missingInvoiceFields } from './invoice'
import {
  allocateGroup,
  compareOrderCode,
  expandGroupLine,
  type GroupMember,
  groupAutoWeight,
  shipmentGroupKey,
} from './shipmentGroups'

type LineValues = {
  /**
   * Đơn hàng của dòng: mã DH… (gộp đơn gốc + lô SX SLL + lệnh bù), đơn không có DH thì mã lệnh.
   * Lưu thì tách ra từng lệnh (`expandGroupLine`).
   */
  orderCode: string
  qty: string
  /** TL nhập tay cho phần lấy từ lệnh chưa tự tính được TL (chưa có TL QC cân). */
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

/** Một đơn hàng trên phiếu xuất: các lệnh SX cùng mã DH… còn hàng trong kho. */
type GroupInfo = {
  key: string
  label: string
  /** Lệnh đầu tiên — mô tả, size, người đặt… hiện cho cả dòng. */
  info: OrderStockInfo
  members: Array<GroupMember & { unitCost: string }>
  remaining: number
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
 * Lập / sửa phiếu xuất hàng thành phẩm. Mỗi dòng là một đơn hàng DH… còn hàng trong kho — gộp
 * đơn gốc, lô SX SLL, lệnh bù (2026-12-15); lưu thì tách ra từng lệnh. SL không vượt tồn cả đơn,
 * chi phí hiện theo giá vốn hiện tại (chụp lại khi lưu).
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
  /** Đơn chọn sẵn (mã lệnh), vd tick nhiều đơn ở tab Tồn rồi bấm Xuất — gộp một dòng mỗi đơn hàng. */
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
            lines: groupedShipmentLines(shipment),
          }
        : {
            shippedAt: todayYmd(),
            customerName: '',
            // Hình thức thanh toán mặc định TM/CK (tiền mặt / chuyển khoản) — 2026-11-30.
            paymentMethod: DEFAULT_PAYMENT_METHOD,
            note: '',
            lines: initialCodes.length
              ? initialLines(initialCodes, stock)
              : [{ ...EMPTY_LINE }],
          },
    )
  }, [open, shipment, initialCodes, form])

  // Tồn về sau khi mở hộp: điền SL / ghi chú / mã khách cho các dòng chọn sẵn chưa được điền.
  useEffect(() => {
    if (!open || shipment || !initialCodes.length) return
    initialLines(initialCodes, stock).forEach((filled, index) => {
      const line = form.getValues(`lines.${index}`)
      if (!line || line.orderCode !== filled.orderCode || line.note) return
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

  const watched = useWatch({ control: form.control, name: 'lines' })
  const selectedKeys = (watched ?? []).map((line) => line?.orderCode ?? '').join('\u0001')

  // Gộp các lệnh cùng đơn hàng DH… (đơn gốc, lô SX SLL, lệnh bù): chọn một lần là xuất cả đơn.
  const groups = useMemo(() => {
    const map = new Map<string, GroupInfo>()
    for (const [orderCode, info] of available) {
      const key = shipmentGroupKey(info.intakeCode, orderCode)
      const member = {
        orderCode,
        remaining: Math.max(0, info.remaining),
        netWeightPerUnit: info.netWeightPerUnit,
        unitCost: info.unitCost,
      }
      const hit = map.get(key)
      if (hit) {
        hit.members.push(member)
        hit.remaining += member.remaining
      } else {
        map.set(key, { key, label: pickLabel(info, orderCode), info, members: [member], remaining: member.remaining })
      }
    }
    // Mô tả / nhãn của dòng lấy theo lệnh mã nhỏ nhất (đơn gốc).
    for (const group of map.values()) {
      group.members.sort((a, b) => compareOrderCode(a.orderCode, b.orderCode))
      const first = group.members[0].orderCode
      group.info = available.get(first) ?? group.info
      group.label = pickLabel(group.info, first)
    }
    return map
  }, [available])

  // Xuất theo tồn kho thành phẩm: chỉ liệt kê đơn hàng còn tồn (cộng cả hàng đang nằm trên chính
  // phiếu khi sửa), mỗi đơn hàng một lựa chọn.
  const orderOptions = useMemo(() => {
    const items = Array.from(groups.values())
      .filter((group) => group.remaining > 0)
      .map((group) => ({
        id: group.key,
        name: group.label,
        secondary: [
          group.members.length > 1
            ? `gộp ${group.members.length} lệnh`
            : group.label !== group.members[0].orderCode
              ? group.members[0].orderCode
              : null,
          group.info.description,
          group.info.sizeLabel ? `size ${group.info.sizeLabel}` : null,
          `còn ${group.remaining}${group.info.qtyUnit ? ` ${group.info.qtyUnit}` : ''}`,
        ]
          .filter(Boolean)
          .join(' · '),
      }))
    // Dòng đang chọn sẵn mà hết tồn vẫn phải hiện để không mất nhãn trên ô.
    const seen = new Set(items.map((item) => item.id))
    for (const key of selectedKeys.split('\u0001').reverse()) {
      if (!key || seen.has(key)) continue
      seen.add(key)
      items.unshift({ id: key, name: groups.get(key)?.label ?? key, secondary: 'hết tồn' })
    }
    return items
  }, [groups, selectedKeys])

  function applyOrder(index: number, key: string) {
    const group = groups.get(key)
    form.setValue(`lines.${index}.qty`, String(group && group.remaining >= 1 ? group.remaining : 1), {
      shouldDirty: true,
    })
    form.setValue(`lines.${index}.note`, group?.info.description ?? '', {
      shouldDirty: true,
    })
    form.setValue(`lines.${index}.customerCode`, group?.info.customerCode ?? '', { shouldDirty: true })
  }

  /** Người nhận hàng = người đặt các đơn đang chọn (không lặp). */
  const receiverName = Array.from(
    new Set((watched ?? []).map((line) => (line.orderCode ? groups.get(line.orderCode)?.info.placedBy : null)).filter(Boolean)),
  ).join(', ')

  // Phiếu mới: Khách hàng chưa chọn thì điền theo đơn đầu tiên đoán được (VPC / VCB…); người lập đổi được.
  const suggestedCustomer = (watched ?? [])
    .map((line) => (line.orderCode ? groups.get(line.orderCode)?.info.customerSource : null))
    .find(Boolean)
  useEffect(() => {
    if (!open || shipment || !suggestedCustomer || form.getValues('customerName')) return
    form.setValue('customerName', suggestedCustomer, { shouldDirty: true })
  }, [open, shipment, suggestedCustomer, form])
  // Sửa phiếu: lệnh đang có trên phiếu được lấy trước, để lưu lại không đổi sang lệnh khác.
  const onShipment = useMemo(() => new Set((shipment?.lines ?? []).map((line) => line.orderCode)), [shipment])
  /**
   * Phần SL lấy từ từng lệnh của dòng (lệnh mã nhỏ trước). Nhiều dòng cùng đơn hàng thì dòng sau
   * lấy phần tồn còn lại sau dòng trước.
   */
  const partsByLine = useMemo(() => {
    const used = new Map<string, number>()
    return (watched ?? []).map((line) => {
      const group = line?.orderCode ? groups.get(line.orderCode) : undefined
      if (!group) return []
      const members = group.members.map((member) => ({
        ...member,
        remaining: member.remaining - (used.get(member.orderCode) ?? 0),
      }))
      const { parts } = allocateGroup(members, Number(line.qty) || 0, onShipment)
      for (const part of parts) used.set(part.orderCode, (used.get(part.orderCode) ?? 0) + part.qty)
      return parts
    })
  }, [watched, groups, onShipment])
  /** TL hệ thống tự tính + SL còn phải nhập TL tay (lệnh chưa có TL QC cân). */
  const weightOf = (index: number) => groupAutoWeight(partsByLine[index] ?? [])
  const invoiceOf = (line: LineValues, index: number) => {
    const { auto, manualQty } = weightOf(index)
    const weightGram =
      manualQty === 0
        ? auto == null
          ? ''
          : String(auto)
        : line.weightGram === ''
          ? ''
          : String(Math.round(((auto ?? 0) + Number(line.weightGram)) * 100) / 100)
    return {
      weightGram,
      materialUnitPrice: line.materialUnitPrice,
      laborAmount: line.laborAmount,
      stoneAmount: line.stoneAmount,
      otherAmount: line.otherAmount,
    }
  }
  const costOf = (index: number) =>
    (partsByLine[index] ?? []).reduce((sum, part) => sum + part.qty * Number(part.unitCost), 0)
  const totals = (watched ?? []).reduce(
    (acc, line, index) => ({
      qty: acc.qty + (Number(line.qty) || 0),
      amount: acc.amount + invoiceAmount(invoiceOf(line, index)),
      cost: acc.cost + costOf(index),
    }),
    { qty: 0, amount: 0, cost: 0 },
  )
  /** Dòng nào còn trống khoản nào — để báo đúng tên ô và tô viền ô đó. */
  const missingByLine = (watched ?? []).map((line, index) =>
    line.orderCode ? missingInvoiceFields(invoiceOf(line, index)) : [],
  )
  const incompleteLines = (watched ?? []).flatMap((line, index) =>
    missingByLine[index].length ? [{ index, orderCode: line.orderCode, missing: missingByLine[index] }] : [],
  )

  // Nhiều dòng cùng một đơn hàng thì cộng dồn SL để so với tồn của cả đơn.
  const overStock = Array.from(
    (watched ?? []).reduce((map, line) => {
      if (line.orderCode) map.set(line.orderCode, (map.get(line.orderCode) ?? 0) + (Number(line.qty) || 0))
      return map
    }, new Map<string, number>()),
  ).filter(([key, qty]) => qty > (groups.get(key)?.remaining ?? 0))

  function submit(values: FormValues) {
    if (overStock.length) return
    onSave({
      shippedAt: shipment?.shippedAt ?? todayYmd(),
      customerName: values.customerName,
      paymentMethod: values.paymentMethod.trim() || undefined,
      note: values.note.trim() || undefined,
      // Mỗi dòng đơn hàng tách ra từng lệnh: SL theo thứ tự lệnh, tiền công / đá / khác chia theo SL.
      lines: values.lines.flatMap((line, index) =>
        expandGroupLine(
          {
            qty: Number(line.qty),
            manualWeightGram: weightOf(index).manualQty > 0 ? line.weightGram : '',
            materialUnitPrice: line.materialUnitPrice,
            laborAmount: line.laborAmount,
            stoneAmount: line.stoneAmount,
            otherAmount: line.otherAmount,
            note: line.note,
            customerCode: line.customerCode,
          },
          // Phần đã chia sẵn ở trên (đúng thứ tự ưu tiên) — mỗi lệnh lấy đúng phần của nó.
          (partsByLine[index] ?? []).map((part) => ({ ...part, remaining: part.qty })),
        ),
      ),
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
          const group = line?.orderCode ? groups.get(line.orderCode) : undefined
          const info = group?.info
          const { auto, manualQty } = weightOf(index)
          const parts = partsByLine[index] ?? []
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
                      if (group && next > group.remaining) return `Còn ${group.remaining}`
                      return true
                    },
                  }}
                />
                {auto != null && manualQty === 0 ? (
                  <Tooltip title={autoWeightTitle(info?.measuredStage)}>
                    <span>
                      <TextInput label="TL (g)" value={formatGram(String(auto))} readOnly />
                    </span>
                  </Tooltip>
                ) : (
                  <Tooltip
                    title={
                      auto != null
                        ? `Tự tính ${formatGram(String(auto))} g cho phần đã có TL QC cân — nhập TL cho ${manualQty} sp còn lại`
                        : ''
                    }
                  >
                    <span>
                      <FormTextField<FormValues>
                        name={`lines.${index}.weightGram`}
                        label={auto != null ? `TL tay ${manualQty} sp (g)` : 'TL (g)'}
                        sx={missing.has('weightGram') ? MISSING_SX : undefined}
                        transform={gramInput}
                        slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                      />
                    </span>
                  </Tooltip>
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
                  Thành tiền: <b>{line ? formatMoney(String(invoiceAmount(invoiceOf(line, index)))) : '0'}</b>
                  <Typography component="span" variant="caption" color="text.secondary">
                    {' '}
                    · Chi phí: {group ? formatMoney(String(Math.round(costOf(index)))) : '—'}
                  </Typography>
                </Typography>
              </Box>
              {group && info ? (
                <Typography variant="caption" color="text.secondary">
                  {[
                    info.description,
                    info.sizeLabel ? `size ${info.sizeLabel}` : null,
                    info.mainMaterial,
                    `còn ${group.remaining}${info.qtyUnit ? ` ${info.qtyUnit}` : ''} trong kho`,
                    group.members.length > 1
                      ? `xuất từ ${parts.length ? parts.map((part) => `${part.orderCode} (${part.qty})`).join(', ') : '—'}`
                      : null,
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
              Dòng {index + 1} ({groups.get(orderCode)?.label ?? orderCode}) còn trống: <b>{missing.map((key) => INVOICE_FIELD_LABELS[key]).join(', ')}</b>
            </div>
          ))}
          Vẫn lưu được nhưng chưa in được. Khoản không có thì nhập 0.
        </Alert>
      ) : null}

      {overStock.map(([key, qty]) => (
        <Alert key={key} severity="error" sx={{ py: 0 }}>
          Đơn {groups.get(key)?.label ?? key} xuất tổng {qty} nhưng chỉ còn {groups.get(key)?.remaining ?? 0} trong kho.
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

/** Đơn chọn sẵn ở tab Tồn (mã lệnh) → một dòng mỗi đơn hàng, SL = tổng tồn các lệnh đã tick. */
function initialLines(codes: string[], stock: FinishedGoodsStockRow[]): LineValues[] {
  const out: LineValues[] = []
  const byKey = new Map<string, LineValues>()
  for (const code of codes) {
    const row = stock.find((item) => item.orderCode === code)
    const key = shipmentGroupKey(row?.intakeCode, code)
    const qty = row && row.remainingQty >= 1 ? row.remainingQty : 0
    const hit = byKey.get(key)
    if (hit) {
      hit.qty = String(Number(hit.qty) + qty)
      continue
    }
    const line: LineValues = {
      ...EMPTY_LINE,
      orderCode: key,
      qty: String(qty || 1),
      note: row?.description ?? '',
      customerCode: row?.customerCode ?? '',
    }
    byKey.set(key, line)
    out.push(line)
  }
  return out
}

/**
 * Sửa phiếu: gộp dòng các lệnh cùng đơn hàng + cùng đơn giá NL + mã của khách về một dòng (cộng
 * SL, tiền). TL tay chỉ cộng phần của lệnh chưa có TL tự tính.
 */
function groupedShipmentLines(shipment: ShipmentDetail): LineValues[] {
  const out: LineValues[] = []
  const byKey = new Map<string, LineValues>()
  const sum = (a: string, b: string | null) =>
    b == null ? a : a === '' ? moneyInput(b) : String(Number(a) + Math.round(Number(b)))
  for (const line of shipment.lines) {
    const key = shipmentGroupKey(line.intakeCode, line.orderCode)
    const manual = line.netWeightPerUnit == null ? (line.weightGram ?? '') : ''
    const mergeKey = [key, line.materialUnitPrice ?? '', line.customerCode ?? ''].join('\u0001')
    const hit = byKey.get(mergeKey)
    if (!hit) {
      const row: LineValues = {
        orderCode: key,
        qty: String(line.qty),
        weightGram: manual,
        materialUnitPrice: moneyInput(line.materialUnitPrice),
        laborAmount: moneyInput(line.laborAmount),
        stoneAmount: moneyInput(line.stoneAmount),
        otherAmount: moneyInput(line.otherAmount),
        note: line.note ?? '',
        customerCode: line.customerCode ?? '',
      }
      byKey.set(mergeKey, row)
      out.push(row)
      continue
    }
    hit.qty = String(Number(hit.qty) + line.qty)
    if (manual !== '') {
      hit.weightGram = String(Math.round((Number(hit.weightGram || 0) + Number(manual)) * 100) / 100)
    }
    hit.laborAmount = sum(hit.laborAmount, line.laborAmount)
    hit.stoneAmount = sum(hit.stoneAmount, line.stoneAmount)
    hit.otherAmount = sum(hit.otherAmount, line.otherAmount)
    if (!hit.note && line.note) hit.note = line.note
  }
  return out
}
