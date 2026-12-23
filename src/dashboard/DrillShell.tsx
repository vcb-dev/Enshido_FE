import { Fragment, useRef, type ReactNode } from 'react'
import { Box, Drawer, IconButton, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import type { DrillSpec } from './drill'
import { useDrill } from './useDrill'

type DrillContent = { title: string; subtitle: string; body: ReactNode }

/**
 * Ngăn bên phải (điện thoại: cả màn hình) liệt kê dữ liệu đứng sau con số vừa bấm. `view` trả null
 * khi link mở một loại chi tiết không thuộc màn này.
 */
export function DrillShell({
  view,
}: {
  view: (spec: DrillSpec, update: (patch: Partial<DrillSpec>) => void) => DrillContent | null
}) {
  const { spec, update, close } = useDrill()
  // Giữ nội dung cũ trong lúc ngăn trượt ra.
  const last = useRef(spec)
  if (spec) last.current = spec
  const shown = spec ?? last.current
  const content = shown ? view(shown, update) : null
  // Bấm số khác thì dựng lại thân ngăn (xoá ô tìm, trang); đổi nút lọc thì giữ.
  const identity = shown ? JSON.stringify({ ...shown, show: undefined, prev: undefined }) : ''
  return (
    <Drawer
      anchor="right"
      open={Boolean(spec && content)}
      onClose={close}
      slotProps={{
        paper: {
          role: 'dialog',
          'aria-modal': true,
          'aria-labelledby': 'drill-title',
          sx: { width: { xs: '100%', sm: 'min(760px, 92vw)' }, border: 0 },
        },
      }}
    >
      {content ? (
        <>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1,
              px: { xs: 2, sm: 3 },
              py: 2,
              borderBottom: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography id="drill-title" component="h2" sx={{ fontSize: '1.125rem', fontWeight: 700, lineHeight: 1.35 }}>
                {content.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {content.subtitle}
              </Typography>
            </Box>
            <IconButton onClick={close} aria-label="Đóng" edge="end">
              <CloseIcon />
            </IconButton>
          </Box>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: { xs: 2, sm: 3 }, py: 2.5 }}>
            <Fragment key={identity}>{content.body}</Fragment>
          </Box>
        </>
      ) : null}
    </Drawer>
  )
}
