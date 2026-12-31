export type ResizedImage = { width: number; height: number; large: Blob; thumb: Blob }

/** Bản xem lớn rộng tối đa 1600px, bằng cỡ hộp xem ảnh. */
const LARGE_WIDTH = 1600
/** Bản nhỏ có cạnh ngắn 320px để lấp kín ô vuông trên bảng mà không vỡ. */
const THUMB_SHORT_SIDE = 320

export function largeScale(width: number) {
  return Math.min(1, LARGE_WIDTH / width)
}

export function thumbScale(width: number, height: number) {
  return Math.min(1, THUMB_SHORT_SIDE / Math.min(width, height))
}

/** Tạo bản xem lớn và bản nhỏ (JPEG, đã xoay đúng chiều). Trả `null` khi trình duyệt không đọc được ảnh. */
export async function resizeForUpload(file: Blob): Promise<ResizedImage | null> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return null
  }
  try {
    const { width, height } = bitmap
    const large = await render(bitmap, largeScale(width), 0.85)
    const thumb = await render(bitmap, thumbScale(width, height), 0.8)
    return large && thumb ? { width, height, large, thumb } : null
  } finally {
    bitmap.close()
  }
}

function render(bitmap: ImageBitmap, scale: number, quality: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) return Promise.resolve(null)
  // JPEG không có nền trong suốt, không tô trắng thì ảnh PNG tách nền ra nền đen.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}
