import { API_BASE, apiFetch, apiUpload, sendForm, UploadError } from './auth'
import { resizeForUpload } from './imageResize'
import type { OrderImage, ProductionImageKind } from './productionOrders'

type CloudinarySignature = {
  cloudName: string
  apiKey: string
  timestamp: number
  folder: string
  signature: string
}

type CloudinaryUploadResponse = {
  secure_url: string
  public_id: string
  width?: number
  height?: number
  error?: { message?: string }
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

/**
 * Tải ảnh lên R2 qua backend, kèm hai bản thu nhỏ tạo ngay trên máy vì R2 không tự đổi cỡ ảnh như
 * Cloudinary. Máy chủ chưa cấu hình R2 thì lùi về Cloudinary.
 */
export async function uploadImage(
  file: File,
  kind: ProductionImageKind,
  onProgress?: (percent: number) => void,
): Promise<OrderImage> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} không phải file ảnh`)
  if (file.size > MAX_IMAGE_BYTES) throw new Error(`${file.name} lớn hơn 10MB`)

  const resized = await resizeForUpload(file)
  if (!resized) {
    // Trình duyệt không đọc được ảnh (HEIC trên Chrome) nên không tạo được bản xem — nhờ Cloudinary đổi.
    try {
      return await uploadToCloudinary(file, kind, onProgress)
    } catch {
      throw new Error(`Trình duyệt không đọc được ${file.name}, hãy đổi sang ảnh JPG hoặc PNG`)
    }
  }

  const form = new FormData()
  form.append('original', resized.original, 'original')
  form.append('large', resized.large, 'large.jpg')
  form.append('thumb', resized.thumb, 'thumb.jpg')
  try {
    const saved = await apiUpload<{ url: string; publicId: string }>(
      '/uploads/image',
      form,
      onProgress,
    )
    return { kind, ...saved, width: resized.width, height: resized.height }
  } catch (error) {
    if (error instanceof UploadError && error.status === 503) {
      return uploadToCloudinary(file, kind, onProgress)
    }
    throw error
  }
}

async function uploadToCloudinary(
  file: File,
  kind: ProductionImageKind,
  onProgress?: (percent: number) => void,
): Promise<OrderImage> {
  const sig = await apiFetch<CloudinarySignature>('/uploads/cloudinary-signature', {
    method: 'POST',
    body: '{}',
  })
  const form = new FormData()
  form.append('file', file)
  form.append('api_key', sig.apiKey)
  form.append('timestamp', String(sig.timestamp))
  form.append('folder', sig.folder)
  form.append('signature', sig.signature)

  const { status, text } = await sendForm(
    `https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`,
    form,
    onProgress,
  )
  let body: CloudinaryUploadResponse
  try {
    body = JSON.parse(text) as CloudinaryUploadResponse
  } catch {
    throw new Error(`Upload ảnh lỗi HTTP ${status}`)
  }
  if (status < 200 || status >= 300) {
    throw new Error(body.error?.message ?? `Upload ảnh lỗi HTTP ${status}`)
  }
  return {
    kind,
    url: body.secure_url,
    publicId: body.public_id,
    width: body.width ?? null,
    height: body.height ?? null,
  }
}

const CLOUDINARY_MARKER = '/image/upload/'
const R2_ORIGINAL = /\/r2\/(\d{4}\/\d{2}\/[0-9a-f-]{36})\/original\.[a-z]+$/

/**
 * Bucket R2 để riêng tư nên web gọi địa chỉ cố định của backend, backend kiểm tra đăng nhập rồi
 * chuyển hướng sang link tạm. `null` khi không phải ảnh trên R2.
 */
function r2Variant(url: string, file: 'w320.jpg' | 'w1600.jpg') {
  const folder = R2_ORIGINAL.exec(url)?.[1]
  return folder ? `${API_BASE}/uploads/images/${folder}/${file}` : null
}

function cloudinaryTransform(url: string, transform: string) {
  const index = url.indexOf(CLOUDINARY_MARKER)
  if (index < 0) return url
  const at = index + CLOUDINARY_MARKER.length
  return `${url.slice(0, at)}${transform}/${url.slice(at)}`
}

/** Ảnh thu nhỏ cho bảng / phiếu, tránh tải ảnh gốc: R2 có sẵn bản nhỏ, Cloudinary đổi cỡ theo địa chỉ. */
export function imageThumb(url: string, width: number, height = width) {
  return (
    r2Variant(url, Math.max(width, height) <= 320 ? 'w320.jpg' : 'w1600.jpg') ??
    cloudinaryTransform(url, `c_fill,w_${width},h_${height},q_auto,f_auto`)
  )
}

/** Ảnh vừa khung, giữ tỉ lệ — dùng cho phiếu in và xem ảnh lớn. */
export function imageFit(url: string, width: number) {
  return r2Variant(url, 'w1600.jpg') ?? cloudinaryTransform(url, `c_limit,w_${width},q_auto,f_auto`)
}

/** Một bảng hỏng hàng chục ảnh cùng lúc thì chỉ hỏi phiên một lần trong khoảng này. */
const SESSION_CHECK_MS = 10_000
let sessionCheck: { at: number; ok: Promise<boolean> } | null = null

function sessionAlive() {
  if (!sessionCheck || Date.now() - sessionCheck.at > SESSION_CHECK_MS) {
    sessionCheck = {
      at: Date.now(),
      // apiFetch tự gia hạn phiên khi gặp 401.
      ok: apiFetch('/auth/me').then(
        () => true,
        () => false,
      ),
    }
  }
  return sessionCheck.ok
}

/**
 * Địa chỉ để thử lại một ảnh vừa tải lỗi, sau khi đã bảo đảm phiên đăng nhập còn hạn. `null` khi
 * thử lại cũng vô ích: ảnh không đi qua backend, hoặc phiên đã hết hẳn.
 */
export async function imageRetryUrl(src: string) {
  if (!src.startsWith(`${API_BASE}/uploads/images/`)) return null
  // Đổi địa chỉ để trình duyệt không dùng lại kết quả lỗi vừa rồi.
  return (await sessionAlive()) ? `${src}?retry=1` : null
}
