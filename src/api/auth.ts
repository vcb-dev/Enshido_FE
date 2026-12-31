import type { StageCode } from './productionOrders'
import { reportNetworkFailure } from '../auth/connectivity'

export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export type RoleCode = 'ADMIN' | 'USER' | 'WORKER'

export type AuthUser = {
  id: string
  username: string
  email: string | null
  fullName: string
  roleCode: RoleCode
  extraRoles?: RoleCode[]
  allowedScreens?: string[]
  department: string | null
  roleLabel?: string
  permissions?: string[]
}

export type InventoryLookups = {
  units: { id: string; code: string; name: string }[]
  materialTypes: { id: string; code: string; name: string }[]
  shapes: { id: string; code: string; name: string }[]
  colors: { id: string; code: string; name: string }[]
  suppliers?: { id: string; code: string; name: string }[]
  otherClasses?: { id: string; code: string; name: string }[]
  bodyMetals?: { id: string; code: string; name: string }[]
  btpCategories?: { id: string; code: string; name: string }[]
  productKinds?: { id: string; code: string; name: string }[]
  users?: { id: string; username: string; fullName: string }[]
}

export type SessionResponse = {
  user: AuthUser
  lookups?: InventoryLookups
  expiresAt?: string
}

type ApiErrorBody = {
  message?: string | string[]
  statusCode?: number
}

const CSRF_COOKIE = 'enshido_csrf'
const CSRF_HEADER = 'X-CSRF-Token'

/**
 * Request không tới được máy chủ (mất sóng, DNS hỏng, wifi không ra internet). Khác hẳn
 * lỗi do máy chủ trả về: chỉ loại này mới đáng thử lại và mới được xếp vào hàng chờ.
 */
export class NetworkError extends Error {
  constructor() {
    super('Mất kết nối tới máy chủ')
    this.name = 'NetworkError'
  }
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof Error && error.name === 'NetworkError'
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${name.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}=([^;]*)`),
  )
  return match ? decodeURIComponent(match[1]) : null
}

async function parseError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as ApiErrorBody
    if (Array.isArray(body.message)) return body.message.join(', ')
    if (typeof body.message === 'string') return body.message
  } catch {
    /* ignore */
  }
  return `Lỗi HTTP ${res.status}`
}

let refreshPromise: Promise<boolean> | null = null

function withCsrf(init?: HeadersInit): Headers {
  const headers = new Headers(init)
  const csrf = readCookie(CSRF_COOKIE)
  if (csrf) headers.set(CSRF_HEADER, csrf)
  return headers
}

async function tryRefresh(): Promise<boolean> {
  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: withCsrf({ 'Content-Type': 'application/json' }),
  })
  return res.ok
}

/** Nhiều request cùng hết phiên thì chỉ làm mới một lần. */
function refreshOnce() {
  refreshPromise ??= tryRefresh().finally(() => {
    refreshPromise = null
  })
  return refreshPromise
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = withCsrf(options.headers)
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      method,
      headers,
      credentials: 'include',
    })

    if (
      res.status === 401 &&
      retry &&
      path !== '/auth/login' &&
      path !== '/auth/refresh'
    ) {
      if (await refreshOnce()) return apiFetch<T>(path, options, false)
    }

    if (!res.ok) {
      throw new Error(await parseError(res))
    }

    if (res.status === 204) return undefined as T
    return (await res.json()) as T
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      throw new Error('Máy chủ không phản hồi, thử lại')
    }
    // fetch chỉ từ chối bằng TypeError khi request không đi tới nơi. Hạ cờ ngoại tuyến để
    // thanh báo hiện đúng và để react-query treo thao tác lại thay vì cho chết.
    if (error instanceof TypeError) {
      reportNetworkFailure()
      throw new NetworkError()
    }
    throw error
  }
}

/** Lỗi do máy chủ trả về khi tải file, kèm mã HTTP để nơi gọi biết đường lùi. */
export class UploadError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'UploadError'
    this.status = status
  }
}

/** Gửi file lên backend. Dùng XHR vì fetch không báo được tiến độ upload. */
export async function apiUpload<T>(
  path: string,
  form: FormData,
  onProgress?: (percent: number) => void,
  retry = true,
): Promise<T> {
  const { status, text } = await sendForm(`${API_BASE}${path}`, form, onProgress, withCsrf())
  if (status === 401 && retry && (await refreshOnce())) {
    return apiUpload<T>(path, form, onProgress, false)
  }
  if (status < 200 || status >= 300) {
    throw new UploadError(status, await parseError(new Response(text, { status })))
  }
  return JSON.parse(text) as T
}

export function sendForm(
  url: string,
  form: FormData,
  onProgress?: (percent: number) => void,
  headers?: Headers,
) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    headers?.forEach((value, name) => xhr.setRequestHeader(name, value))
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText })
    xhr.onerror = () => reject(new Error('Mất kết nối khi upload ảnh'))
    xhr.send(form)
  })
}

export async function loginApi(username: string, password: string) {
  return apiFetch<SessionResponse>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    },
    false,
  )
}

export async function refreshApi() {
  return apiFetch<SessionResponse>(
    '/auth/refresh',
    { method: 'POST', body: '{}' },
    false,
  )
}

export async function logoutApi() {
  try {
    await apiFetch('/auth/logout', { method: 'POST', body: '{}' }, false)
  } catch {
    /* ignore */
  }
}

export async function meApi() {
  return apiFetch<SessionResponse>('/auth/me', {}, false)
}

/** Restore the session in one or two hops: /me, then /refresh if the access cookie expired. */
export async function restoreSessionApi() {
  try {
    return await meApi()
  } catch {
    return refreshApi()
  }
}

export type UserRow = {
  id: string
  username: string
  email: string | null
  fullName: string
  roleCode: RoleCode
  extraRoles?: RoleCode[]
  allowedScreens?: string[]
  department: string | null
  /** Vị trí công việc (mã), chỉ để hiển thị. */
  position?: string | null
  /** Bậc tay nghề 1–5, chỉ khi vị trí là thợ. */
  skillLevel?: number | null
  /** Khâu thợ được nhận trên phiếu (Nguội, Vào đá…). */
  workerStages?: StageCode[]
  isActive: boolean
  createdAt: string
}

export async function listUsersApi() {
  return apiFetch<UserRow[]>('/users')
}

export async function createUserApi(payload: {
  username: string
  password: string
  fullName: string
  roleCode: RoleCode
  department?: string
  position?: string
  skillLevel?: number
  allowedScreens?: string[]
  workerStages?: StageCode[]
}) {
  return apiFetch<UserRow>('/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateUserApi(
  id: string,
  payload: {
    fullName?: string
    roleCode?: RoleCode
    department?: string
    /** '' = bỏ vị trí. */
    position?: string
    /** null = bỏ bậc. */
    skillLevel?: number | null
    isActive?: boolean
    password?: string
    allowedScreens?: string[]
    workerStages?: StageCode[]
    editReason?: string
  },
) {
  return apiFetch<UserRow>(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}
