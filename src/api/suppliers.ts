import { apiFetch } from './auth'

const BASE = '/suppliers'

/** Nhà cung cấp — ô NCC trên phiếu nhập kho. */
export type Supplier = {
  id: string
  code: string
  name: string
  sortOrder: number
  _count: { inbounds: number }
}

export type SupplierPayload = { name: string; sortOrder?: number }

export function getSuppliersApi() {
  return apiFetch<Supplier[]>(BASE)
}

export function createSupplierApi(payload: SupplierPayload) {
  return apiFetch<Supplier>(BASE, { method: 'POST', body: JSON.stringify(payload) })
}

export function updateSupplierApi(id: string, payload: SupplierPayload) {
  return apiFetch<Supplier>(`${BASE}/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
}

export function deleteSupplierApi(id: string) {
  return apiFetch<{ success: true }>(`${BASE}/${id}`, { method: 'DELETE' })
}
