import { useEffect, useRef, useState } from 'react'
import { Box, ButtonBase, Tooltip, Typography } from '@mui/material'
import type { ProductionOverview } from '../api/productionOrders'
import { bucketRange } from './drill'
import { useDrill } from './useDrill'
import { qcRates, rateFloor } from './overviewMetrics'
import { bucketLabel, rangeLabel } from './overviewPeriod'
import { EmptyNote, fmt, OVERVIEW_COLOR, OverviewCard } from './overviewShared'

const HEIGHT = 210
const LEFT = 42
const RIGHT = 14
const TOP = 22
const BOTTOM = 26
/** Quá ngần này mốc thì chỉ ghi số ở điểm cuối, thấp nhất — đọc các điểm khác bằng tooltip. */
const MAX_LABELS = 8

/** Bề rộng thật của khung để vẽ SVG đúng cỡ chữ, không co giãn theo viewBox. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

const GROUP_WORD = { day: 'ngày', week: 'tuần', month: 'tháng' } as const

/** Tỷ lệ lượt QC đạt ngay lần đầu ở từng mốc của kỳ. Mốc không có lượt kiểm thì đường ngắt. */
export function QcRateChart({ data }: { data: ProductionOverview }) {
  const { ref, width } = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const { open } = useDrill()
  const points = qcRates(data.trend)
  const known = points.flatMap((point, i) => (point.rate == null ? [] : [{ i, rate: point.rate }]))
  const floor = rateFloor(points.map((point) => point.rate))
  const plotW = Math.max(0, width - LEFT - RIGHT)
  const slot = plotW / Math.max(1, points.length)
  const x = (i: number) => LEFT + slot * (i + 0.5)
  const y = (rate: number) => TOP + (1 - (rate - floor) / (100 - floor)) * (HEIGHT - TOP - BOTTOM)
  const ticks = [0, 0.5, 1].map((t) => floor + (100 - floor) * t)
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plotW / 44))))

  // Đoạn liền nhau: chỉ nối các mốc kề nhau đều có số.
  const runs: { i: number; rate: number }[][] = []
  for (const point of known) {
    const run = runs[runs.length - 1]
    if (run && run[run.length - 1].i === point.i - 1) run.push(point)
    else runs.push([point])
  }
  const lowest = known.reduce<(typeof known)[number] | null>((min, p) => (!min || p.rate < min.rate ? p : min), null)
  const labelled = (i: number) =>
    known.length <= MAX_LABELS || i === known[known.length - 1]?.i || i === lowest?.i

  // Điểm trũng ghi số bên dưới, không đè lên hai đoạn dốc đi lên từ nó.
  const rateAt = (i: number) => points[i]?.rate ?? null
  const isDip = (i: number, rate: number) => {
    const left = rateAt(i - 1)
    const right = rateAt(i + 1)
    const higher = (left != null && left > rate) || (right != null && right > rate)
    const lower = (left != null && left < rate) || (right != null && right < rate)
    // Sát đáy trục thì vẫn ghi bên trên, không đè lên nhãn ngày.
    return higher && !lower && y(rate) + 19 < HEIGHT - BOTTOM
  }

  return (
    <OverviewCard
      title={`Đạt QC lần đầu theo ${GROUP_WORD[data.period.groupBy]}`}
      subtitle="Lượt đạt ngay lần kiểm đầu, không có hàng lỗi"
    >
      <Box ref={ref} sx={{ position: 'relative', minHeight: known.length ? HEIGHT : undefined }}>
        {known.length === 0 ? (
          <EmptyNote>Chưa có lượt QC nào trong kỳ này.</EmptyNote>
        ) : width > 0 ? (
          <>
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label={`Tỷ lệ đạt QC lần đầu, thấp nhất ${Math.round(lowest!.rate)}%, mốc cuối ${Math.round(known[known.length - 1].rate)}%`}
              style={{ display: 'block', fontFamily: 'inherit' }}
            >
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="#ebe4d8" />
                  <text x={LEFT - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill="#6f6254">
                    {Math.round(tick)}%
                  </text>
                </g>
              ))}
              {active != null ? (
                <line x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="#b9ab97" />
              ) : null}
              {runs.map((run) => {
                const line = run.map((p) => `${x(p.i)},${y(p.rate)}`).join(' ')
                return (
                  <g key={run[0].i}>
                    {run.length > 1 ? (
                      <polygon
                        points={`${x(run[0].i)},${y(floor)} ${line} ${x(run[run.length - 1].i)},${y(floor)}`}
                        fill={OVERVIEW_COLOR.good}
                        opacity={0.1}
                      />
                    ) : null}
                    <polyline
                      points={line}
                      fill="none"
                      stroke={OVERVIEW_COLOR.good}
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </g>
                )
              })}
              {known.map((p) => (
                <g key={p.i}>
                  <circle
                    cx={x(p.i)}
                    cy={y(p.rate)}
                    r={active === p.i ? 5.5 : 4}
                    fill={OVERVIEW_COLOR.good}
                    stroke="#fffdfa"
                    strokeWidth={2}
                  />
                  {labelled(p.i) ? (
                    <text
                      x={x(p.i)}
                      y={y(p.rate) + (isDip(p.i, p.rate) ? 19 : -10)}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill="#2b241c"
                      stroke="#fffdfa"
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {Math.round(p.rate)}%
                    </text>
                  ) : null}
                </g>
              ))}
              {points.map((point, i) =>
                i % labelEvery === 0 ? (
                  <text key={point.key} x={x(i)} y={HEIGHT - 6} textAnchor="middle" fontSize={12} fill="#6f6254">
                    {bucketLabel(point.key, data.period.groupBy)}
                  </text>
                ) : null,
              )}
            </svg>
            {/* Vùng rê rộng bằng cả mốc, không bắt trúng chấm tròn. */}
            <Box sx={{ position: 'absolute', top: TOP, bottom: BOTTOM, left: LEFT, right: RIGHT, display: 'flex' }}>
              {points.map((point, i) => (
                <Tooltip
                  key={point.key}
                  arrow
                  placement="top"
                  title={
                    <>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {point.rate == null ? 'Không có lượt kiểm' : `${Math.round(point.rate)}% đạt`}
                      </Typography>
                      <Typography variant="caption">
                        {rangeLabel(point.start, point.end)}
                        {point.total ? ` · ${fmt(point.passed)} / ${fmt(point.total)} lượt` : ''}
                      </Typography>
                      {point.total ? (
                        <Typography variant="caption" sx={{ display: 'block', opacity: 0.8 }}>
                          Bấm để xem chi tiết
                        </Typography>
                      ) : null}
                    </>
                  }
                >
                  <ButtonBase
                    disableRipple
                    aria-label={`Xem lượt QC ${rangeLabel(point.start, point.end)}`}
                    // Mốc trống vẫn phải nhận rê chuột để hiện tooltip nên không dùng `disabled`.
                    aria-disabled={!point.total}
                    tabIndex={point.total ? 0 : -1}
                    onClick={() => point.total && open({ kind: 'qc', ...bucketRange(data.trend[i]) })}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    sx={{ flex: 1, minWidth: 0, cursor: point.total ? 'pointer' : 'default' }}
                  />
                </Tooltip>
              ))}
            </Box>
          </>
        ) : null}
      </Box>
    </OverviewCard>
  )
}
