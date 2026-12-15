import { useQuery } from '@tanstack/react-query'
import { apiFetch } from './auth'

const BASE = '/metal-types'

/** Nhóm của loại vàng/bạc — quyết định báo cáo hao hụt (Bạc / Vàng) và mã nhận kim loại thu hồi. */
export type MetalKind = 'SILVER' | 'GOLD' | 'COPPER'

export const METAL_KIND_LABEL: Record<MetalKind, string> = { SILVER: 'Bạc', GOLD: 'Vàng', COPPER: 'Đồng' }

/** Loại vàng/bạc chọn lúc tạo đơn — cấu hình ở màn Danh mục. */
export type MetalType = {
  code: string
  name: string
  kind: MetalKind
  /** Mã BTP của phôi / hàng đạt Nguội. Vàng luôn S925, đồng luôn BTP Đồng (CU). */
  btpMetal: 'S925' | 'S999' | 'CU'
  /** Tuổi vàng (K); bạc null. */
  karat: number | null
  sortOrder: number
  /** Ngừng dùng: ẩn khỏi form tạo đơn, đơn cũ giữ nguyên. */
  isActive: boolean
  /** Số đơn đang dùng — có đơn thì khoá nhóm / mã BTP / tuổi vàng và không xoá được. */
  orderCount: number
}

export type MetalTypePayload = {
  name: string
  kind: MetalKind
  btpMetal?: 'S925' | 'S999'
  karat?: number | null
  sortOrder?: number
  isActive?: boolean
}

export const METAL_TYPES_KEY = ['metal-types']

export function getMetalTypesApi() {
  return apiFetch<MetalType[]>(BASE)
}

export function createMetalTypeApi(payload: MetalTypePayload) {
  return apiFetch<MetalType>(BASE, { method: 'POST', body: JSON.stringify(payload) })
}

export function updateMetalTypeApi(code: string, payload: MetalTypePayload) {
  return apiFetch<MetalType>(`${BASE}/${encodeURIComponent(code)}`, { method: 'PATCH', body: JSON.stringify(payload) })
}

export function deleteMetalTypeApi(code: string) {
  return apiFetch<{ success: true }>(`${BASE}/${encodeURIComponent(code)}`, { method: 'DELETE' })
}

/** Danh sách loại vàng/bạc (ít đổi) — dùng chung cho form, cột và bộ lọc. */
export function useMetalTypes() {
  return useQuery({ queryKey: METAL_TYPES_KEY, queryFn: getMetalTypesApi, staleTime: 5 * 60_000 })
}

/** Tên loại theo mã; chưa tải danh sách thì hiện tạm mã. */
export function metalName(list: readonly MetalType[] | undefined, code: string | null | undefined) {
  if (!code) return '—'
  return list?.find((item) => item.code === code)?.name ?? code
}

export function metalOf(list: readonly MetalType[] | undefined, code: string | null | undefined) {
  return code ? (list?.find((item) => item.code === code) ?? null) : null
}

export const isGoldMetal = (metal: MetalType | null | undefined) => metal?.kind === 'GOLD'

export const isCopperMetal = (metal: MetalType | null | undefined) => metal?.kind === 'COPPER'

/** Vàng / đồng: mọi kim loại thu hồi (hàng lỗi, thừa) vào một mã, không có ô S999 như bạc. */
export const singleRecoveryMetal = (metal: MetalType | null | undefined) => isGoldMetal(metal) || isCopperMetal(metal)

/** Chữ kim loại trong nhãn ô: "vàng" / "đồng" / "bạc". */
export const metalWord = (metal: MetalType | null | undefined) =>
  isGoldMetal(metal) ? 'vàng' : isCopperMetal(metal) ? 'đồng' : 'bạc'

/**
 * Mã NVL nhận kim loại thu hồi — khớp BE `recoveredMaterialId`: vàng theo tuổi, bạc (và đơn chưa
 * chọn kim loại) vào bạc nguyên liệu S925 (A00001).
 */
export function recoveredMaterialName(metal: MetalType | null | undefined) {
  if (isCopperMetal(metal)) return COPPER_RECOVERED_NAME
  return isGoldMetal(metal) && metal!.karat ? `Vàng ${metal!.karat}K thu hồi` : 'Bạc nguyên liệu S925 (A00001)'
}

/** Đồng thu hồi về thẳng đồng nguyên liệu (2026-12-04) — khớp BE `COPPER_RECOVERED_SKU`. */
export const COPPER_RECOVERED_NAME = 'Đồng vàng (A00210)'

/** Mã NVL nhận mạt vụn bạc thợ nộp cuối tuần (từ 2026-12-15, tách khỏi S925 A00001). Server tự tạo nếu chưa có. */
export const SILVER_WEEKLY_SCRAP_NAME = 'Mạt vụn thu hồi'
