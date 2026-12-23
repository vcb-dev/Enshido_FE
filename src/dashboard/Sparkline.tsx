/** Đường xu hướng nhỏ trên thẻ số: không trục, không số — chỉ cho thấy lên hay xuống trong kỳ. */
export function Sparkline({ values, color, label }: { values: (number | null)[]; color: string; label: string }) {
  const points = values.flatMap((value, i) => (value == null ? [] : [{ i, value }]))
  if (points.length < 2) return null
  const W = 72
  const H = 28
  const PAD = 4
  const min = Math.min(...points.map((point) => point.value))
  const span = Math.max(...points.map((point) => point.value)) - min
  const x = (i: number) => PAD + (i / (values.length - 1)) * (W - PAD * 2)
  const y = (value: number) => (span ? H - PAD - ((value - min) / span) * (H - PAD * 2) : H / 2)
  const last = points[points.length - 1]
  return (
    <svg width={W} height={H} role="img" aria-label={label} style={{ flexShrink: 0, display: 'block' }}>
      <polyline
        points={points.map((point) => `${x(point.i)},${y(point.value)}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={0.75}
      />
      <circle cx={x(last.i)} cy={y(last.value)} r={3} fill={color} />
    </svg>
  )
}
