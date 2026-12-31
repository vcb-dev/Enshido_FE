import { apiFetch } from './auth'
import type { OrderImage, ProductionImageKind } from './productionOrders'
import { resizeForUpload } from './imageResize'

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

type PresignedPut = { url: string; headers: Record<string, string> }

type ImageUploadTicket =
  | ({ provider: 'cloudinary' } & CloudinarySignature)
  | {
      provider: 'r2'
      url: string
      publicId: string
      uploads: { original: PresignedPut; large: PresignedPut; thumb: PresignedPut }
    }

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

/**
 * Upload ảnh thẳng lên kho ảnh bằng chữ ký do backend cấp — file không đi qua server của mình.
 * Ảnh mới lên R2 kèm hai bản thu nhỏ tạo ngay trên máy (R2 không tự đổi cỡ như Cloudinary).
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
    const signature = await apiFetch<CloudinarySignature>('/uploads/cloudinary-signature', {
      method: 'POST',
      body: '{}',
    })
    return uploadToCloudinary(file, kind, signature, onProgress)
  }

  const ticket = await apiFetch<ImageUploadTicket>('/uploads/image', {
    method: 'POST',
    body: JSON.stringify({
      contentType: file.type,
      originalBytes: file.size,
      largeBytes: resized.large.size,
      thumbBytes: resized.thumb.size,
    }),
  })
  if (ticket.provider === 'cloudinary') return uploadToCloudinary(file, kind, ticket, onProgress)

  const parts = [
    { put: ticket.uploads.original, body: file as Blob },
    { put: ticket.uploads.large, body: resized.large },
    { put: ticket.uploads.thumb, body: resized.thumb },
  ]
  const total = parts.reduce((sum, part) => sum + part.body.size, 0)
  const sent = parts.map(() => 0)
  await Promise.all(
    parts.map(({ put, body }, index) =>
      send('PUT', put.url, body, put.headers, (loaded) => {
        sent[index] = Math.min(loaded, body.size)
        onProgress?.(Math.round((sent.reduce((sum, value) => sum + value, 0) / total) * 100))
      }),
    ),
  )
  return {
    kind,
    url: ticket.url,
    publicId: ticket.publicId,
    width: resized.width,
    height: resized.height,
  }
}

async function uploadToCloudinary(
  file: File,
  kind: ProductionImageKind,
  sig: CloudinarySignature,
  onProgress?: (percent: number) => void,
): Promise<OrderImage> {
  const form = new FormData()
  form.append('file', file)
  form.append('api_key', sig.apiKey)
  form.append('timestamp', String(sig.timestamp))
  form.append('folder', sig.folder)
  form.append('signature', sig.signature)

  const text = await send(
    'POST',
    `https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`,
    form,
    {},
    (loaded, total) => onProgress?.(Math.round((loaded / total) * 100)),
  )
  const body = JSON.parse(text) as CloudinaryUploadResponse
  return {
    kind,
    url: body.secure_url,
    publicId: body.public_id,
    width: body.width ?? null,
    height: body.height ?? null,
  }
}

/** Dùng XHR thay vì fetch để có tiến độ upload. */
function send(
  method: 'PUT' | 'POST',
  url: string,
  body: Blob | FormData,
  headers: Record<string, string>,
  onProgress: (loaded: number, total: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(method, url)
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText)
      else reject(new Error(errorMessage(xhr.responseText) ?? `Upload ảnh lỗi HTTP ${xhr.status}`))
    }
    xhr.onerror = () => reject(new Error('Mất kết nối khi upload ảnh'))
    xhr.send(body)
  })
}

/** Cloudinary trả lỗi dạng JSON, R2 trả XML — chỉ lấy được câu lỗi từ JSON. */
function errorMessage(text: string) {
  try {
    return (JSON.parse(text) as CloudinaryUploadResponse).error?.message
  } catch {
    return undefined
  }
}

const CLOUDINARY_MARKER = '/image/upload/'
const R2_ORIGINAL = /(\/r2\/\d{4}\/\d{2}\/[0-9a-f-]{36}\/)original\.[a-z]+$/

function cloudinaryTransform(url: string, transform: string) {
  const index = url.indexOf(CLOUDINARY_MARKER)
  if (index < 0) return url
  const at = index + CLOUDINARY_MARKER.length
  return `${url.slice(0, at)}${transform}/${url.slice(at)}`
}

/** Ảnh thu nhỏ cho bảng / phiếu, tránh tải ảnh gốc: R2 có sẵn bản nhỏ, Cloudinary đổi cỡ theo địa chỉ. */
export function imageThumb(url: string, width: number, height = width) {
  if (R2_ORIGINAL.test(url)) {
    return url.replace(R2_ORIGINAL, Math.max(width, height) <= 320 ? '$1w320.jpg' : '$1w1600.jpg')
  }
  return cloudinaryTransform(url, `c_fill,w_${width},h_${height},q_auto,f_auto`)
}

/** Ảnh vừa khung, giữ tỉ lệ — dùng cho phiếu in và xem ảnh lớn. */
export function imageFit(url: string, width: number) {
  if (R2_ORIGINAL.test(url)) return url.replace(R2_ORIGINAL, '$1w1600.jpg')
  return cloudinaryTransform(url, `c_limit,w_${width},q_auto,f_auto`)
}
