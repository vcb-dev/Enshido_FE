import { useEffect, useRef } from 'react'
import { Box, TextField, Typography } from '@mui/material'
import type { TextFieldProps } from '@mui/material'
import {
  caretAfterMoneyFormat,
  formatMoney,
  formatMoneyInput,
  moneyDigitsFromInput,
  skipGroupSeparatorOnDelete,
} from '../../api/inventory'
import type { RepairCostPart, RepairStoneOption } from '../../api/repairs'
import { AutocompleteInput, QtyTextField } from '../../components/ui'

/** Ô chi phí sửa của một mã đang gõ: tiền là chuỗi chữ số, TL bạc là chuỗi số chuẩn (12.5). */
export type RepairCostDraft = {
  stoneMaterialId: string | null
  stoneAmount: string
  silverWeight: string
  silverAmount: string
  laborAmount: string
}

const numberText = (value: number | null | undefined) => (value == null ? '' : String(value))
const moneyText = (value: number | null | undefined) => (value == null ? '' : String(Math.round(value)))
const numberOrNull = (text: string) => (text.trim() === '' ? null : Number(text))

export function costDraftOf(row: Partial<RepairCostPart>): RepairCostDraft {
  return {
    stoneMaterialId: row.stoneMaterialId ?? null,
    stoneAmount: moneyText(row.stoneAmount),
    silverWeight: numberText(row.silverWeight),
    silverAmount: moneyText(row.silverAmount),
    laborAmount: moneyText(row.laborAmount),
  }
}

export function costPayloadOf(draft: RepairCostDraft): RepairCostPart {
  return {
    stoneMaterialId: draft.stoneMaterialId,
    stoneAmount: numberOrNull(draft.stoneAmount),
    silverWeight: numberOrNull(draft.silverWeight),
    silverAmount: numberOrNull(draft.silverAmount),
    laborAmount: numberOrNull(draft.laborAmount),
  }
}

/**
 * Thành tiền cả dòng = (tiền đá + tiền bạc + tiền công) của 1 sp × SL trả — cùng công thức với BE.
 * Chưa có SL trả thì trống.
 */
export function costTotal(
  cost: { stoneAmount: number | null; silverAmount: number | null; laborAmount: number | null },
  qty: number | null,
): number | null {
  const parts = [cost.stoneAmount, cost.silverAmount, cost.laborAmount]
  if (qty == null || parts.every((part) => part == null)) return null
  const perPiece = parts.reduce<number>((sum, part) => sum + (part ?? 0), 0)
  return Math.round(perPiece * qty * 100) / 100
}

export const stoneOptionLabel = (option: RepairStoneOption) =>
  option.sku ? `${option.sku} · ${option.name}` : option.name

/** Ô tiền (đồng): hiện chấm nghìn, state là chuỗi chữ số. */
function MoneyField({
  value,
  onChange,
  ...props
}: Omit<TextFieldProps, 'value' | 'onChange'> & { value: string; onChange: (digits: string) => void }) {
  const input = useRef<HTMLInputElement | null>(null)
  const digitsBeforeCaret = useRef<number | null>(null)
  useEffect(() => {
    const node = input.current
    const digits = digitsBeforeCaret.current
    if (!node || digits == null) return
    const pos = caretAfterMoneyFormat(node.value, digits)
    node.setSelectionRange(pos, pos)
    digitsBeforeCaret.current = null
  }, [value])
  return (
    <TextField
      {...props}
      inputRef={input}
      value={formatMoneyInput(value)}
      onChange={(event) => {
        const node = event.target
        const caret = node.selectionStart ?? node.value.length
        digitsBeforeCaret.current = (node.value.slice(0, caret).match(/\d/g) ?? []).length
        // Giới hạn 10 chữ số — BE chặn trên 1 tỷ.
        onChange(moneyDigitsFromInput(node.value).slice(0, 10))
      }}
      onKeyDown={(event) => skipGroupSeparatorOnDelete(event.target as HTMLInputElement, event.key)}
      slotProps={{ ...props.slotProps, htmlInput: { inputMode: 'numeric', ...props.slotProps?.htmlInput } }}
    />
  )
}

/**
 * Chi phí sửa của một mã (tính cho 1 sản phẩm): loại đá chọn từ kho NVL chính, TL bạc, tiền đá,
 * tiền bạc, tiền công; thành tiền tự nhân SL trả. Chỉ ghi sổ, không động tồn kho.
 */
export function RepairCostFields({
  value,
  onChange,
  qty,
  stones,
  stonesLoading,
  disabled,
  label,
  currentStoneName,
}: {
  value: RepairCostDraft
  onChange: (patch: Partial<RepairCostDraft>) => void
  /** SL trả đang gõ — null khi ô SL trả trống. */
  qty: number | null
  stones: RepairStoneOption[]
  stonesLoading: boolean
  disabled: boolean
  /** Mã / tên sản phẩm — cho aria-label. */
  label: string
  /** Tên đá đã lưu — mã đá đã ngừng dùng vẫn hiện. */
  currentStoneName?: string | null
}) {
  const selected =
    stones.find((stone) => stone.id === value.stoneMaterialId) ??
    (value.stoneMaterialId
      ? { id: value.stoneMaterialId, sku: null, name: currentStoneName ?? 'Mã đá đã ngừng dùng', unit: '' }
      : null)
  const total = costTotal(costPayloadOf(value), qty)
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1.5,
        alignItems: 'start',
        gridTemplateColumns: { xs: '1fr 1fr', sm: '2fr 1fr 1fr 1fr 1fr' },
      }}
    >
      <Box sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, minWidth: 0 }}>
        <AutocompleteInput
          options={stones}
          value={selected}
          onChange={(next) => onChange({ stoneMaterialId: next?.id ?? null })}
          getOptionLabel={stoneOptionLabel}
          isOptionEqualToValue={(option, current) => option.id === current.id}
          label="Loại đá"
          placeholder="Chọn mã đá kho NVL"
          loading={stonesLoading}
          disabled={disabled}
          noOptionsText="Không có mã đá khớp"
        />
      </Box>
      <QtyTextField
        size="small"
        label="TL bạc (g)"
        disabled={disabled}
        value={value.silverWeight}
        onChange={(next) => onChange({ silverWeight: next })}
        slotProps={{ htmlInput: { 'aria-label': `TL bạc ${label}` } }}
      />
      <MoneyField
        size="small"
        label="Tiền đá"
        disabled={disabled}
        value={value.stoneAmount}
        onChange={(next) => onChange({ stoneAmount: next })}
        slotProps={{ htmlInput: { 'aria-label': `Tiền đá ${label}` } }}
      />
      <MoneyField
        size="small"
        label="Tiền bạc"
        disabled={disabled}
        value={value.silverAmount}
        onChange={(next) => onChange({ silverAmount: next })}
        slotProps={{ htmlInput: { 'aria-label': `Tiền bạc ${label}` } }}
      />
      <MoneyField
        size="small"
        label="Tiền công sửa"
        disabled={disabled}
        value={value.laborAmount}
        onChange={(next) => onChange({ laborAmount: next })}
        slotProps={{ htmlInput: { 'aria-label': `Tiền công sửa chữa ${label}` } }}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ gridColumn: '1 / -1', mt: -0.5, fontVariantNumeric: 'tabular-nums' }}
      >
        Số tiền tính cho 1 sản phẩm, thành tiền nhân SL trả.{' '}
        {total == null ? (
          qty == null ? 'Nhập SL trả để tính thành tiền.' : 'Thành tiền tự tính khi nhập tiền.'
        ) : (
          <>
            Thành tiền:{' '}
            <Box component="strong" sx={{ color: 'text.primary' }}>
              {formatMoney(String(total))} đ
            </Box>
            {` (× ${qty} sp trả)`}
          </>
        )}
      </Typography>
    </Box>
  )
}
