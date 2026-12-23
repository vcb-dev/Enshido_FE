import { Box, Divider, Stack, Typography } from '@mui/material'
import { formatCt, formatQty } from '../api/inventory'
import type { ProductionOverview } from '../api/productionOrders'
import type { DrillSpec } from './drill'
import { DRILL_ROW_SX, DrillArea } from './DrillTrigger'
import { fmt, OverviewCard } from './overviewShared'

/** Vật tư đang nằm ngoài kho: bạc ở thợ, đá đã cấp, phiếu chờ thủ kho đối soát. */
export function MaterialControlCard({ materials }: { materials: ProductionOverview['materials'] }) {
  const pending = materials.pendingKeeperConfirm
  return (
    <OverviewCard title="Vật tư cần kiểm soát" subtitle="Đang giao thợ · Chưa quyết toán">
      <Stack divider={<Divider flexItem />}>
        <MaterialRow
          to={{ kind: 'silver' }}
          label="Bạc tại thợ"
          hint="Khâu chưa trả: TL giao + bạc xuất thêm"
          value={`${formatQty(materials.silverAtWorkersG)} g`}
        />
        <MaterialRow
          to={{ kind: 'stones' }}
          label="Đá đang giao"
          hint={`Tương đương ${formatQty(materials.stonesHeldG)} g`}
          value={formatCt(materials.stonesHeldG)}
        />
        <MaterialRow
          to={{ kind: 'keeper' }}
          label="Chờ thủ kho đối soát"
          hint="Bàn giao Nguội / Vào đá đã QC"
          value={`${fmt(pending)} phiếu`}
          valueColor={pending ? 'error.main' : undefined}
        />
      </Stack>
    </OverviewCard>
  )
}

function MaterialRow({
  to,
  label,
  hint,
  value,
  valueColor,
}: {
  to: DrillSpec
  label: string
  hint: string
  value: string
  valueColor?: string
}) {
  return (
    <DrillArea
      to={to}
      sx={{ ...DRILL_ROW_SX, display: 'flex', gap: 2, py: 1.5, alignItems: 'center', justifyContent: 'space-between' }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      </Box>
      <Typography
        variant="h6"
        sx={{ fontWeight: 700, whiteSpace: 'nowrap', color: valueColor, fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </Typography>
    </DrillArea>
  )
}
