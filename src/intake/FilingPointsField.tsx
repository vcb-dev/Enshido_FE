import type { FieldPath, FieldValues } from 'react-hook-form'
import { FormQtyField } from '../components/ui'
import { FILING_POINTS_LABEL, validateFilingPoints } from './filingPoints'

/** Ô điểm khâu Nguội cho một sản phẩm — không bắt buộc. Form cha giữ giá trị dạng chuỗi số. */
export function FilingPointsField<T extends FieldValues>({
  name,
  disabled,
  autoFocus,
  helperText = 'Không bắt buộc. Tính cho 1 sản phẩm, không phải cả đơn.',
}: {
  name: FieldPath<T>
  disabled?: boolean
  autoFocus?: boolean
  helperText?: string
}) {
  return (
    <FormQtyField<T>
      name={name}
      label={FILING_POINTS_LABEL}
      helperText={helperText}
      rules={{ validate: validateFilingPoints }}
      size="small"
      fullWidth
      autoFocus={autoFocus}
      disabled={disabled}
    />
  )
}
