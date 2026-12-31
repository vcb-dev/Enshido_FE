import { useState, type SyntheticEvent } from 'react'
import { Box } from '@mui/material'
import type { SxProps, Theme } from '@mui/material'
import BrokenImageOutlinedIcon from '@mui/icons-material/BrokenImageOutlined'
import { imageRetryUrl } from '../api/uploads'

type Status = { src: string; attempt: string; failed: boolean }

/**
 * Ảnh của hệ thống. Ảnh R2 cần đăng nhập mới xem được mà thẻ `<img>` không tự gia hạn phiên như
 * `apiFetch`, nên lỗi lần đầu thì gia hạn phiên rồi tải lại một lần; vẫn lỗi mới báo không tải được.
 */
export function AppImage({
  src,
  alt = '',
  lazy = false,
  message = false,
  onSettled,
  sx,
}: {
  src: string
  alt?: string
  lazy?: boolean
  /** Ghi rõ "Không tải được ảnh" — dùng cho khung lớn; ô nhỏ chỉ đủ chỗ cho biểu tượng. */
  message?: boolean
  /** Ảnh đã hiện, hoặc đã chắc chắn không tải được. */
  onSettled?: () => void
  sx?: SxProps<Theme>
}) {
  const [status, setStatus] = useState<Status>({ src, attempt: src, failed: false })
  // Đổi sang ảnh khác thì bỏ kết quả của ảnh trước.
  const current = status.src === src ? status : { src, attempt: src, failed: false }

  const fail = () => {
    setStatus({ ...current, failed: true })
    onSettled?.()
  }

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    if (current.attempt !== src) return fail()
    const image = event.currentTarget
    void imageRetryUrl(src).then((retry) => {
      // Trong lúc chờ gia hạn, người dùng đã đóng hoặc chuyển ảnh.
      if (!image.isConnected || image.getAttribute('src') !== src) return
      if (retry) setStatus({ src, attempt: retry, failed: false })
      else fail()
    })
  }

  if (current.failed) {
    return (
      <Box
        role="img"
        aria-label="Không tải được ảnh"
        title="Không tải được ảnh"
        sx={[
          { color: message ? 'inherit' : 'text.disabled' },
          ...(Array.isArray(sx) ? sx : [sx]),
          {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            fontSize: '0.95rem',
          },
        ]}
      >
        <BrokenImageOutlinedIcon sx={{ fontSize: message ? 48 : 20 }} />
        {message ? 'Không tải được ảnh' : null}
      </Box>
    )
  }

  return (
    <Box
      component="img"
      src={current.attempt}
      alt={alt}
      loading={lazy ? 'lazy' : undefined}
      onLoad={onSettled}
      onError={handleError}
      sx={sx}
    />
  )
}
