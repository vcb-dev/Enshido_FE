import { Box, ButtonBase, Stack, Tooltip, Typography } from '@mui/material'
import type { ProductionOverview } from '../api/productionOrders'
import { ChartSwatch } from '../components/ui'
import { DRILL_ROW_SX, DrillArea } from './DrillTrigger'
import { useDrill } from './useDrill'
import { overdueBands } from './overviewMetrics'
import { CardLink, EmptyNote, fmt, OverviewCard, percent } from './overviewShared'

const SIZE = 148
const STROKE = 24
const R = (SIZE - STROKE) / 2
const C = 2 * Math.PI * R
/** Khe 2px giữa hai cung kề nhau. */
const GAP = 2

/** Phiếu còn trong xưởng đã qua hạn giao, chia theo số ngày trễ (màu đậm = trễ lâu). */
export function OverdueDonut({ data }: { data: ProductionOverview }) {
  const bands = overdueBands(data.tickets, data.today)
  const total = bands.reduce((sum, band) => sum + band.count, 0)
  const shown = bands.filter((band) => band.count > 0)
  const { open } = useDrill()
  const openBand = (show?: string) => open({ kind: 'tickets', late: 'overdue', show })
  let offset = 0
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
          <Box sx={{ position: 'relative', width: SIZE, height: SIZE, flexShrink: 0 }}>
            <svg width={SIZE} height={SIZE} role="img" aria-label={`${fmt(total)} phiếu quá hạn`}>
              <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
                {shown.map((band) => {
                  const length = (band.count / total) * C
                  const start = offset
                  offset += length
                  const visible = shown.length > 1 ? Math.max(1, length - GAP) : length
                  return (
                    <Tooltip key={band.key} title={`${fmt(band.count)} phiếu trễ ${band.label.toLowerCase()}`} arrow>
                      <circle
                        cx={SIZE / 2}
                        cy={SIZE / 2}
                        r={R}
                        fill="none"
                        stroke={band.color}
                        strokeWidth={STROKE}
                        strokeDasharray={`${visible} ${C - visible}`}
                        strokeDashoffset={-start}
                        style={{ cursor: 'pointer' }}
                        onClick={() => openBand(band.key)}
                      />
                    </Tooltip>
                  )
                })}
              </g>
            </svg>
            <ButtonBase
              aria-label={`Xem cả ${fmt(total)} phiếu quá hạn`}
              onClick={() => openBand()}
              sx={{ position: 'absolute', inset: STROKE + 4, borderRadius: '50%', flexDirection: 'column', '&:hover': { bgcolor: 'action.hover' } }}
            >
              <Typography sx={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.1 }}>{fmt(total)}</Typography>
              <Typography variant="caption" color="text.secondary">
                phiếu
              </Typography>
            </ButtonBase>
          </Box>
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
