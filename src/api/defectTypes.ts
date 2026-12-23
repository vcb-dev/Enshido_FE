import { useQuery } from '@tanstack/react-query'
import { apiFetch } from './auth'

const BASE = '/defect-types'

/** Loại lỗi chọn khi ghi hàng lỗi (QC nhận lại, lỗi đúc) — cấu hình ở màn Danh mục. */
export type DefectType = {
  id: string
  name: string
  sortOrder: number
  /** Ngừng dùng: ẩn khỏi ô chọn, lượt lỗi cũ giữ nguyên. */
  isActive: boolean
  /** Số lượt lỗi đã ghi loại này — có thì không xoá được. */
  usedCount: number
}

export type DefectTypePayload = { name: string; sortOrder?: number; isActive?: boolean }

export const DEFECT_TYPES_KEY = ['defect-types']

export function getDefectTypesApi() {
  return apiFetch<DefectType[]>(BASE)
}

export function createDefectTypeApi(payload: DefectTypePayload) {
  return apiFetch<DefectType>(BASE, { method: 'POST', body: JSON.stringify(payload) })
}

export function updateDefectTypeApi(id: string, payload: DefectTypePayload) {
  return apiFetch<DefectType>(`${BASE}/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
}

export function deleteDefectTypeApi(id: string) {
  return apiFetch<{ success: true }>(`${BASE}/${id}`, { method: 'DELETE' })
}

/** Danh sách loại lỗi (ít đổi) — dùng chung cho các form ghi lỗi và màn Danh mục. */
export function useDefectTypes() {
  return useQuery({ queryKey: DEFECT_TYPES_KEY, queryFn: getDefectTypesApi, staleTime: 5 * 60_000 })
}

/** Loại đang dùng, kèm loại đã chọn trước đó dù nay ngừng dùng (sửa lại kết quả cũ). */
export function defectTypeOptions(list: readonly DefectType[] | undefined, currentId?: string | null) {
  return (list ?? [])
    .filter((type) => type.isActive || type.id === currentId)
    .map((type) => ({ value: type.id, label: type.isActive ? type.name : `${type.name} (ngừng dùng)` }))
}

/** Phần ghi chú trong lý do lỗi BE lưu dạng "Tên loại — ghi chú"; lượt cũ chưa có loại thì giữ cả câu. */
export function defectNoteText(entry: { defectTypeId?: string | null; defectReason?: string | null }) {
  const reason = entry.defectReason ?? ''
  if (!entry.defectTypeId) return reason
  const at = reason.indexOf(' — ')
  return at < 0 ? '' : reason.slice(at + 3)
}
