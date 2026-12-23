import { Box, Stack, Typography } from '@mui/material'
import type { ProductionOverview } from '../api/productionOrders'
import { ChartSwatch } from '../components/ui'
import { DonutRing } from './DonutRing'
import { DRILL_ROW_SX, DrillArea } from './DrillTrigger'
import { useDrill } from './useDrill'
import { overdueBands } from './overviewMetrics'
import { CardLink, EmptyNote, fmt, OverviewCard, percent } from './overviewShared'

/** Phiếu còn trong xưởng đã qua hạn giao, chia theo số ngày trễ (màu đậm = trễ lâu). */
export function OverdueDonut({ data }: { data: ProductionOverview }) {
  const bands = overdueBands(data.tickets, data.today)
  const total = bands.reduce((sum, band) => sum + band.count, 0)
  const { open } = useDrill()
  const openBand = (show?: string) => open({ kind: 'tickets', late: 'overdue', show })
  return (
    <OverviewCard
      title="Phiếu quá hạn theo số ngày trễ"
      subtitle="Hiện tại, theo hạn giao của đơn"
      action={total ? <CardLink to="/?tab=tracking&filter=overdue">Xem phiếu</CardLink> : null}
    >
      {total === 0 ? (
        <EmptyNote>Không có phiếu nào trễ hạn giao.</EmptyNote>
      ) : (
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 3, alignItems: 'center', minHeight: { sm: 210 } }}>
          <DonutRing
            segments={bands.map((band) => ({
              key: band.key,
              value: band.count,
              color: band.color,
              title: `${fmt(band.count)} phiếu trễ ${band.label.toLowerCase()}`,
            }))}
            value={fmt(total)}
            unit="phiếu"
            alt={`${fmt(total)} phiếu quá hạn`}
            label={`Xem cả ${fmt(total)} phiếu quá hạn`}
            onSelect={openBand}
          />
          <Box component="ul" sx={{ flex: 1, width: '100%', m: 0, p: 0, listStyle: 'none' }}>
            {bands.map((band) => (
              <Box component="li" key={band.key}>
                <DrillArea
                  to={band.count ? { kind: 'tickets', late: 'overdue', show: band.key } : null}
                  sx={{ ...DRILL_ROW_SX, display: 'flex', alignItems: 'center', gap: 1, py: 0.75 }}
                >
                  <ChartSwatch color={band.color} />
                  <Typography variant="body2" sx={{ flex: 1 }}>
                    {band.label}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {fmt(band.count)}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ width: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                  >
                    {percent(band.count, total)}%
                  </Typography>
                </DrillArea>
              </Box>
            ))}
          </Box>
        </Stack>
      )}
    </OverviewCard>
  )
}
