import type { FieldValues } from 'react-hook-form'
import { defectTypeOptions, useDefectTypes } from '../api/defectTypes'
import { FormSelect, FormTextField, type FormSelectProps } from '../components/ui'

type Name<T extends FieldValues> = FormSelectProps<T>['name']

/**
 * Loại lỗi (bắt buộc) + ghi chú thêm (tuỳ chọn). Không tải được danh mục hoặc danh mục trống thì chỉ
 * còn ô ghi lý do bắt buộc — QC vẫn lưu được, báo cáo ghi "Chưa phân loại".
 */
export function FormDefectType<T extends FieldValues>({
  typeName,
  noteName,
  currentId,
  disabled,
}: {
  typeName: Name<T>
  noteName: Name<T>
  /** Loại đã ghi lần trước — vẫn hiện dù nay ngừng dùng. */
  currentId?: string | null
  disabled?: boolean
}) {
  const types = useDefectTypes()
  const options = defectTypeOptions(types.data, currentId)
  const textOnly = !types.isLoading && options.length === 0
  return (
    <>
      {textOnly ? null : (
        <FormSelect<T>
          name={typeName}
          label="Loại lỗi"
          required
          options={options}
          size="small"
          disabled={disabled || types.isLoading}
          rules={{ validate: (value) => (value ? true : 'Chọn loại lỗi') }}
        />
      )}
      <FormTextField<T>
        key={textOnly ? 'reason' : 'note'}
        name={noteName}
        label={textOnly ? 'Lý do lỗi' : 'Ghi chú lỗi'}
        required={textOnly}
        placeholder={textOnly ? undefined : 'Vị trí, mức độ… (không bắt buộc)'}
        multiline
        minRows={1}
        maxRows={4}
        size="small"
        disabled={disabled}
        rules={{
          maxLength: { value: 400, message: 'Tối đa 400 ký tự' },
          validate: (value) => (!textOnly || String(value ?? '').trim() ? true : 'Ghi lý do lỗi'),
        }}
      />
    </>
  )
}
