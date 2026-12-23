import { useState } from 'react'
import { Box, ButtonBase, Stack, Tooltip, Typography } from '@mui/material'
import { niceMax } from '../components/ui/GroupedBarChart'
import { rangeLabel } from '../dashboard/overviewPeriod'
import { dayLabel } from '../dashboard/overviewShared'
import { useWidth } from '../dashboard/useWidth'
import { ACCOUNTING_COLOR } from './accounting'

type Bucket = { from: string; to: string }
type Point = { in: number; out: number }

const HEIGHT = 250
const RIGHT = 14
const TOP = 12
const BOTTOM = 26

const LINES = [
  { key: 'in', label: 'Nhập', color: ACCOUNTING_COLOR.in, dash: undefined },
  { key: 'out', label: 'Xuất', color: ACCOUNTING_COLOR.out, dash: '7 4' },
] as const

/** Hai đường nhập / xuất. Đường xuất nét đứt để không chỉ phân biệt bằng màu. */
export function FlowLineChart({
  buckets,
  points,
  format,
  formatAxis,
  onSelect,
  today,
}: {
  buckets: readonly Bucket[]
  points: readonly Point[]
  format: (value: number) => string
  formatAxis: (value: number) => string
  onSelect: (bucket: Bucket) => void
  /** Mốc sau hôm nay chưa tới nên không vẽ thành số 0. */
  today: string
}) {
  const { ref, width } = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const max = niceMax(Math.max(0, ...points.flatMap((point) => [point.in, point.out])))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max)
  const left = Math.max(...ticks.map((tick) => formatAxis(tick).length)) * 6.6 + 12
  const plotW = Math.max(0, width - left - RIGHT)
  const slot = plotW / Math.max(1, buckets.length)
  const x = (i: number) => left + slot * (i + 0.5)
  const y = (value: number) => TOP + (1 - value / max) * (HEIGHT - TOP - BOTTOM)
  const labelEvery = Math.max(1, Math.ceil(buckets.length / Math.max(1, Math.floor(plotW / 44))))
  // Vẽ tới hôm nay, hoặc tới phiếu ghi trước ngày xa nhất; mốc trống ở giữa là 0 chứ không nối tắt qua.
  const drawn = buckets.reduce(
    (count, bucket, i) => (bucket.from <= today || points[i].in > 0 || points[i].out > 0 ? i + 1 : count),
    0,
  )
  const shown = Array.from({ length: drawn }, (_, i) => i)
  const total = (key: 'in' | 'out') => points.reduce((sum, point) => sum + point[key], 0)

  return (
    <>
      <Stack direction="row" sx={{ gap: 3, mb: 1, flexWrap: 'wrap' }}>
        {LINES.map((line) => (
          <Stack key={line.key} direction="row" sx={{ gap: 1, alignItems: 'center' }}>
            <svg width={22} height={8} aria-hidden>
              <line x1={1} x2={21} y1={4} y2={4} stroke={line.color} strokeWidth={3} strokeDasharray={line.dash} />
            </svg>
            <Typography variant="body2" color="text.secondary">
              {line.label}
            </Typography>
            <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{format(total(line.key))}</Typography>
          </Stack>
        ))}
      </Stack>
      <Box ref={ref} sx={{ position: 'relative', height: HEIGHT }}>
        {width > 0 ? (
          <>
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label={`Nhập ${format(total('in'))}, xuất ${format(total('out'))}`}
              style={{ display: 'block', fontFamily: 'inherit' }}
            >
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="#ebe4d8" />
                  <text x={left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill="#6f6254">
                    {formatAxis(tick)}
                  </text>
                </g>
              ))}
              {active != null ? (
                <line x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="#b9ab97" />
              ) : null}
              {LINES.map((line) => (
                <g key={line.key}>
                  <polyline
                    points={shown.map((i) => `${x(i)},${y(points[i][line.key])}`).join(' ')}
                    fill="none"
                    stroke={line.color}
                    strokeWidth={2}
                    strokeDasharray={line.dash}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {shown.map((i) => (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(points[i][line.key])}
                      r={active === i ? 5.5 : 4}
                      fill={line.color}
                      stroke="#fffdfa"
                      strokeWidth={2}
                    />
                  ))}
                </g>
              ))}
              {buckets.map((bucket, i) =>
                i % labelEvery === 0 ? (
                  <text key={bucket.from} x={x(i)} y={HEIGHT - 6} textAnchor="middle" fontSize={12} fill="#6f6254">
                    {dayLabel(bucket.from)}
                  </text>
                ) : null,
              )}
            </svg>
            <Box sx={{ position: 'absolute', top: TOP, bottom: BOTTOM, left, right: RIGHT, display: 'flex' }}>
              {buckets.map((bucket, i) => {
                const has = points[i].in > 0 || points[i].out > 0
                return (
                  <Tooltip
                    key={bucket.from}
                    arrow
                    placement="top"
                    title={
                      <>
                        <Typography variant="caption" sx={{ display: 'block', fontWeight: 700 }}>
                          {rangeLabel(bucket.from, bucket.to)}
                        </Typography>
                        {LINES.map((line) => (
                          <Typography key={line.key} variant="caption" sx={{ display: 'block' }}>
                            {line.label}: {format(points[i][line.key])}
                          </Typography>
                        ))}
                        {has ? (
                          <Typography variant="caption" sx={{ display: 'block', opacity: 0.8 }}>
                            Bấm để xem chi tiết
                          </Typography>
                        ) : null}
                      </>
                    }
                  >
                    <ButtonBase
                      disableRipple
                      aria-label={`Xem phiếu nhập xuất ${rangeLabel(bucket.from, bucket.to)}`}
                      aria-disabled={!has}
                      tabIndex={has ? 0 : -1}
                      onClick={() => has && onSelect(bucket)}
                      onMouseEnter={() => setActive(i)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(i)}
                      onBlur={() => setActive(null)}
                      sx={{ flex: 1, minWidth: 0, cursor: has ? 'pointer' : 'default' }}
                    />
                  </Tooltip>
                )
              })}
            </Box>
          </>
        ) : null}
      </Box>
    </>
  )
}
