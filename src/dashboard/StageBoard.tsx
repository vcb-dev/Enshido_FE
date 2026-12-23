import { Box, Typography } from '@mui/material'
import type { ProductionOverview } from '../api/productionOrders'
import { ChartLegend } from '../components/ui'
import { DrillArea } from './DrillTrigger'
import { flowStages } from './overviewMetrics'
import { fmt, OverviewCard, OVERVIEW_COLOR, SplitBar, TILE_RADIUS } from './overviewShared'

const SERIES = [
  { key: 'waiting', label: 'Chờ xử lý', color: OVERVIEW_COLOR.waiting },
  { key: 'working', label: 'Đang làm', color: OVERVIEW_COLOR.working },
]

/** Sản phẩm đang nằm ở từng công đoạn, chia chờ / đang làm. Khâu có hàng mà chưa ai làm thì báo đỏ. */
export function StageBoard({ stages }: { stages: ProductionOverview['stages'] }) {
  return (
    <OverviewCard
      title="Dòng chảy sản xuất theo công đoạn"
      subtitle="Số sản phẩm hiện tại, mỗi sản phẩm tính một lần"
      action={<ChartLegend series={SERIES} />}
    >
      <Box
        sx={{
          display: 'grid',
          gap: 1.25,
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            sm: 'repeat(4, minmax(0, 1fr))',
            xl: 'repeat(8, minmax(0, 1fr))',
          },
        }}
      >
        {flowStages(stages).map((stage) => (
          <DrillArea
            key={stage.key}
            to={stage.total ? { kind: 'tickets', stage: stage.key } : null}
            sx={{
              minWidth: 0,
              px: 1.5,
              py: 1.25,
              borderRadius: TILE_RADIUS,
              border: '1px solid',
              borderColor: stage.idle ? '#e2a298' : 'transparent',
              bgcolor: stage.idle ? '#fdf1ef' : 'action.hover',
            }}
          >
            <Typography variant="body2" color="text.secondary" noWrap>
              {stage.label}
            </Typography>
            <Typography
              sx={{
                fontSize: '1.375rem',
                lineHeight: 1.4,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: stage.total ? 'text.primary' : 'text.secondary',
              }}
            >
              {fmt(stage.total)}
            </Typography>
            <Box sx={{ my: 0.75 }}>
              <SplitBar
                parts={[
                  { value: stage.waiting, color: OVERVIEW_COLOR.waiting },
                  { value: stage.working, color: OVERVIEW_COLOR.working },
                ]}
              />
            </Box>
            <Typography
              variant="caption"
              component="div"
              sx={{
                fontVariantNumeric: 'tabular-nums',
                color: stage.idle ? 'error.main' : 'text.secondary',
                fontWeight: stage.idle ? 700 : 400,
              }}
            >
              {stage.idle
                ? 'Chưa ai nhận'
                : stage.key === 'STOCK'
                  ? 'Chờ thủ kho nhập'
                  : stage.total
                    ? `${fmt(stage.waiting)} chờ · ${fmt(stage.working)} làm`
                    : 'Không có hàng'}
            </Typography>
          </DrillArea>
        ))}
      </Box>
    </OverviewCard>
  )
}
