import type { ReactNode } from 'react'
import { ButtonBase, Link } from '@mui/material'
import type { SxProps, Theme } from '@mui/material'
import type { DrillSpec } from './drill'
import { useDrill } from './useDrill'

const FOCUS = { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 }

/** Cả một khối (thẻ số, ô khâu, dòng biểu đồ) bấm được để mở chi tiết. `to` trống thì chỉ là khung. */
export function DrillArea({
  to,
  children,
  sx,
  title,
}: {
  to: DrillSpec | null
  children: ReactNode
  sx?: SxProps<Theme>
  title?: string
}) {
  const { open } = useDrill()
  return (
    <ButtonBase
      component="div"
      disabled={!to}
      disableRipple
      title={title}
      onClick={() => to && open(to)}
      sx={{
        display: 'block',
        width: '100%',
        minWidth: 0,
        textAlign: 'left',
        font: 'inherit',
        color: 'inherit',
        transition: 'box-shadow 120ms ease-out, background-color 120ms ease-out',
        ...(to ? { '&:hover': { boxShadow: '0 2px 8px rgba(62,42,14,0.14)' }, '&:focus-visible': FOCUS } : {}),
        ...sx,
      }}
    >
      {children}
    </ButtonBase>
  )
}

/** Một dòng biểu đồ thanh ngang bấm được — tô nền khi rê thay vì đổ bóng. */
export const DRILL_ROW_SX: SxProps<Theme> = {
  borderRadius: '6px',
  px: 0.75,
  mx: -0.75,
  py: 0.25,
  width: 'auto',
  '&:hover': { bgcolor: 'action.hover' },
}

/** Một con số trong bảng bấm được. Số 0 / trống thì chỉ là chữ. */
export function DrillNumber({ to, children }: { to: DrillSpec | null; children: ReactNode }) {
  const { open } = useDrill()
  if (!to) return <>{children}</>
  return (
    <Link
      component="button"
      type="button"
      underline="none"
      onClick={() => open(to)}
      sx={{
        font: 'inherit',
        color: 'inherit',
        textAlign: 'inherit',
        // Vùng bấm rộng hơn chữ nhưng không đẩy hàng cao thêm.
        px: 0.75,
        py: 0.5,
        mx: -0.75,
        my: -0.5,
        borderRadius: '4px',
        textDecoration: 'underline',
        textDecorationStyle: 'dotted',
        textDecorationColor: 'rgba(107,69,19,0.45)',
        textUnderlineOffset: '3px',
        '&:hover': { bgcolor: 'rgba(107,69,19,0.1)', textDecorationStyle: 'solid' },
        '&:focus-visible': FOCUS,
      }}
    >
      {children}
    </Link>
  )
}
