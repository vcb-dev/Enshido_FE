import { Box, Paper, Typography } from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { Link as RouterLink } from 'react-router-dom'
import type { ProductionOverview } from '../api/productionOrders'
import { useAuth } from '../auth/AuthContext'
import { canUseQcTickets } from '../intake/intake3dAccess'
import { matchTicket, OVERDUE_ALERT_DAYS } from './overviewMetrics'
import { CARD_RADIUS, fmt, OVERVIEW_COLOR, TILE_RADIUS } from './overviewShared'

/** Bốn việc cần xử lý hôm nay, bấm vào tới đúng danh sách. Số hiện tại, không theo kỳ. */
export function DecisionStrip({ data }: { data: ProductionOverview }) {
  const { user } = useAuth()
  const qcLink = canUseQcTickets(user) ? '/qc-tickets' : undefined
  const overdue7 = data.tickets.filter((ticket) => matchTicket(ticket, 'overdue7', data.today, 0)).length
  const items = [
    {
      label: 'Đơn sắp đến hạn giao',
      hint: `Trong ${data.debts.dueSoonDays} ngày tới`,
      value: data.debts.dueSoon,
      color: OVERVIEW_COLOR.warning,
      to: '/?tab=tracking&filter=dueSoon',
    },
    {
      label: `Phiếu quá hạn hơn ${OVERDUE_ALERT_DAYS} ngày`,
      hint: 'Hàng còn trong xưởng',
      value: overdue7,
      color: OVERVIEW_COLOR.danger,
      to: '/?tab=tracking&filter=overdue7',
    },
    {
      label: 'Lượt QC không đạt',
      hint: 'Có lỗi hoặc làm lại, hôm nay',
      value: data.qcFailedToday,
      color: OVERVIEW_COLOR.danger,
      to: qcLink,
    },
    {
      label: 'Bàn giao chờ thủ kho',
      hint: 'Nguội / Vào đá đã QC',
      value: data.materials.pendingKeeperConfirm,
      color: OVERVIEW_COLOR.warning,
      to: qcLink,
    },
  ]
  return (
    <Paper
      component="section"
      aria-label="Cần quyết định hôm nay"
      sx={{ p: { xs: 2, md: 2.5 }, borderRadius: CARD_RADIUS, bgcolor: 'action.selected', borderColor: 'transparent' }}
    >
      <Typography component="h2" sx={{ fontSize: '1rem', fontWeight: 700, mb: 1.5 }}>
        Cần quyết định hôm nay
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gap: 1.25,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
        }}
      >
        {items.map((item) => (
          <Box
            key={item.label}
            {...(item.to ? { component: RouterLink, to: item.to } : {})}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              minWidth: 0,
              minHeight: 68,
              px: 2,
              py: 1.25,
              borderRadius: TILE_RADIUS,
              bgcolor: 'background.paper',
              color: 'text.primary',
              textDecoration: 'none',
              transition: 'box-shadow 120ms ease-out',
              ...(item.to
                ? {
                    '&:hover': { boxShadow: '0 2px 8px rgba(62,42,14,0.14)' },
                    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                  }
                : {}),
            }}
          >
            <Typography
              component="span"
              sx={{
                minWidth: 36,
                fontSize: '1.75rem',
                lineHeight: 1,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: item.value ? item.color : 'text.secondary',
              }}
            >
              {fmt(item.value)}
            </Typography>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {item.label}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                {item.hint}
              </Typography>
            </Box>
            {item.to ? <ChevronRightIcon fontSize="small" sx={{ color: 'text.secondary', flexShrink: 0 }} /> : null}
          </Box>
        ))}
      </Box>
    </Paper>
  )
}
