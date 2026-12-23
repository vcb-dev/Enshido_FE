import type { ReactNode } from 'react'
import { Box, Paper, Typography } from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import type { ProductionOverview } from '../api/productionOrders'
import type { DrillSpec } from './drill'
import { DrillArea } from './DrillTrigger'
import { qcRates } from './overviewMetrics'
import { CARD_RADIUS, dayLabel, fmt, OVERVIEW_COLOR } from './overviewShared'
import { Sparkline } from './Sparkline'

/**
 * Năm thẻ số. Đạt QC tính trong kỳ đang xem, bốn thẻ còn lại là số hiện tại. "Đang trong xưởng" vẽ
 * theo số server lưu hằng ngày nên chỉ có từ ngày bắt đầu lưu — di chuột vào thẻ để biết ngày đó.
 */
export function OverviewKpis({ data }: { data: ProductionOverview }) {
  const { inShop, qcFirstPass } = data.kpis
  const { debts, repairs } = data
  const rate = qcFirstPass.total ? Math.round((qcFirstPass.passed / qcFirstPass.total) * 100) : null
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(5, minmax(0, 1fr))' },
        // Năm thẻ trên lưới hai cột: thẻ cuối trải hết hàng, không để ô trống.
        '& > :last-child': { gridColumn: { xs: 'span 2', lg: 'auto' } },
      }}
    >
      <Kpi
        drill={{ kind: 'debts' }}
        label="Đơn đang nợ"
        value={fmt(debts.count)}
        color={debts.count ? OVERVIEW_COLOR.danger : undefined}
        note={
          debts.lateCount
            ? `${fmt(debts.lateCount)} đơn trễ hơn ${debts.lateDays} ngày`
            : debts.count
              ? 'Quá hạn, chưa giao đủ'
              : 'Không có đơn trễ hạn'
        }
        spark={<Sparkline values={debts.trend} color={OVERVIEW_COLOR.danger} label="Số đơn nợ trong kỳ" />}
      />
      <Kpi
        drill={{
          kind: 'qc',
          from: data.period.from,
          to: data.period.to,
          pfrom: data.period.previousFrom,
          pto: data.period.previousTo,
        }}
        label="Đạt QC lần đầu"
        value={rate == null ? '—' : `${rate}%`}
        color={rate == null ? undefined : OVERVIEW_COLOR.good}
        note={
          qcFirstPass.total
            ? `${fmt(qcFirstPass.passed)} / ${fmt(qcFirstPass.total)} lượt kiểm trong kỳ`
            : 'Chưa có lượt kiểm trong kỳ'
        }
        spark={
          <Sparkline
            values={qcRates(data.trend).map((point) => point.rate)}
            color={OVERVIEW_COLOR.good}
            label="Tỷ lệ đạt QC lần đầu trong kỳ"
          />
        }
      />
      <Kpi
        drill={{ kind: 'repairs' }}
        label="Gia công, sửa chữa"
        value={fmt(repairs.openSlips)}
        note={repairs.openSlips ? `phiếu đang mở · ${fmt(repairs.openQty)} sp` : 'Không có phiếu đang mở'}
        spark={<Sparkline values={repairs.trend} color={OVERVIEW_COLOR.actual} label="Số phiếu sửa đang mở trong kỳ" />}
      />
      <Kpi
        drill={{ kind: 'tickets' }}
        label="Đang trong xưởng"
        value={fmt(inShop.qty)}
        note={`sản phẩm · ${fmt(inShop.openTickets)} phiếu công đoạn đang mở`}
        hint={inShop.since ? `Đường xu hướng có số từ ${dayLabel(inShop.since)}` : undefined}
        spark={<Sparkline values={inShop.trend} color={OVERVIEW_COLOR.actual} label="Số sản phẩm trong xưởng trong kỳ" />}
      />
      <Kpi label="Điểm quy đổi" value="—" note="Chưa có bảng điểm" muted />
    </Box>
  )
}

function Kpi({
  drill = null,
  label,
  value,
  color,
  note,
  hint,
  spark,
  muted,
}: {
  /** Danh sách mở khi bấm vào thẻ; trống = thẻ chưa có dữ liệu để xem. */
  drill?: DrillSpec | null
  label: string
  value: string
  color?: string
  note: string
  /** Chú thích hiện khi di chuột vào thẻ. */
  hint?: string
  spark?: ReactNode
  muted?: boolean
}) {
  return (
    <Paper sx={{ minWidth: 0, borderRadius: CARD_RADIUS }}>
      <DrillArea to={drill} title={hint} sx={{ px: 2, py: 1.75, height: '100%', borderRadius: CARD_RADIUS }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5 }}>
          <Typography variant="body2" color="text.secondary">
            {label}
          </Typography>
          {drill ? <ChevronRightIcon fontSize="small" sx={{ color: 'text.disabled', flexShrink: 0, mr: -0.5 }} /> : null}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, minHeight: 40 }}>
          <Typography
            sx={{
              fontSize: '1.75rem',
              lineHeight: 1.3,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color: muted ? 'text.secondary' : (color ?? 'text.primary'),
            }}
          >
            {value}
          </Typography>
          {spark}
        </Box>
        <Typography variant="body2" color="text.secondary">
          {note}
        </Typography>
      </DrillArea>
    </Paper>
  )
}
