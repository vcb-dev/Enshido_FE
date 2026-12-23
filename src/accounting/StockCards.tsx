import { Box, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import { useState } from 'react'
import type { AccountingOverview, Flow, FlowRow, MovementGroup } from '../api/accounting'
import { GroupedBarChart } from '../components/ui'
import type { DrillSpec } from '../dashboard/drill'
import { DrillNumber } from '../dashboard/DrillTrigger'
import { rangeLabel } from '../dashboard/overviewPeriod'
import {
  EmptyNote,
  fmt,
  fmt1,
  NUM_CELL,
  OVERVIEW_COLOR,
  OverviewCard,
  PLAIN_TABLE_SX,
  Segmented,
} from '../dashboard/overviewShared'
import { useDrill } from '../dashboard/useDrill'
import { ACCOUNTING_COLOR, bucketLabel, change, grams, inMillions, moneyFull, moneyShort, periodLabel, unitWord } from './accounting'
import { FlowLineChart } from './FlowLineChart'
import { SubTitle, Tile, Tiles } from './ShipmentValueCard'

const sameFlow = (flow: Flow) => !flow.opening && !flow.in && !flow.out && !flow.closing

/** Bạc nhập xuất tồn theo gram. */
export function SilverStockCard({ data }: { data: AccountingOverview }) {
  // Hai loại bạc chính luôn hiện; dòng khác không có gì thì ẩn.
  const rows = data.silver.rows.filter((row) => row.key === 'S999' || row.key === 'S925' || !sameFlow(row))
  return (
    <FlowTable
      data={data}
      title="Bạc nhập xuất tồn"
      unit="Gram"
      head="Loại bạc"
      rows={rows}
      total={data.silver.total}
      format={grams}
      specOf={(key) => ({ type: 'SILVER', status: key })}
      note="Nhập gồm cả bạc thu hồi quay lại kho nên khác lượng bạc mua."
    />
  )
}

/** Đá và vật tư tiêu hao nhập xuất tồn theo tiền. */
export function ValueStockCard({ data }: { data: AccountingOverview }) {
  return (
    <FlowTable
      data={data}
      title="Đá và vật tư tiêu hao nhập xuất tồn"
      unit="Giá trị, triệu đồng"
      head="Nhóm"
      rows={data.values.rows}
      total={data.values.total}
      format={inMillions}
      titleOf={moneyFull}
      specOf={(key) => ({ type: key ?? 'VALUES' })}
    />
  )
}

function FlowTable<K extends string>({
  data,
  title,
  unit,
  head,
  rows,
  total,
  format,
  titleOf,
  specOf,
  note,
}: {
  data: AccountingOverview
  title: string
  unit: string
  head: string
  rows: FlowRow<K>[]
  total: Flow
  format: (value: number) => string
  titleOf?: (value: number) => string
  /** Bộ lọc của ngăn chi tiết; không có `key` = dòng Tổng. */
  specOf: (key?: K) => Pick<DrillSpec, 'type' | 'status'>
  note?: string
}) {
  const { period } = data
  const range = { from: period.from, to: period.to }
  const line = (key: K | undefined, label: string, flow: Flow) => {
    const spec = specOf(key)
    const stock: DrillSpec | null = sameFlow(flow) ? null : { kind: 'stock', ...range, ...spec }
    const cell = (value: number, to: DrillSpec | null, color?: string) => (
      <TableCell sx={{ ...NUM_CELL, color, fontWeight: color || !key ? 700 : undefined }} title={titleOf?.(value)}>
        <DrillNumber to={value ? to : null}>{format(value)}</DrillNumber>
      </TableCell>
    )
    const share = total.closing > 0 ? Math.min(100, Math.max(0, (flow.closing / total.closing) * 100)) : 0
    return (
      <TableRow key={key ?? 'total'} hover>
        <TableCell sx={{ fontWeight: 600 }}>
          <DrillNumber to={stock}>{label}</DrillNumber>
        </TableCell>
        {cell(flow.opening, stock)}
        {cell(flow.in, { kind: 'moves', ...range, ...spec, show: 'IN' }, '#1f6243')}
        {cell(flow.out, { kind: 'moves', ...range, ...spec, show: 'OUT' }, '#a8431f')}
        <TableCell sx={{ ...NUM_CELL, fontWeight: 700 }} title={titleOf?.(flow.closing)}>
          <DrillNumber to={stock}>{format(flow.closing)}</DrillNumber>
        </TableCell>
        <TableCell sx={{ display: { xs: 'none', md: 'table-cell' }, width: '22%' }}>
          <Box
            role="img"
            aria-label={`${fmt(Math.round(share))}% tồn cuối kỳ`}
            sx={{ height: 7, borderRadius: 4, bgcolor: OVERVIEW_COLOR.track }}
          >
            <Box sx={{ height: '100%', width: `${share}%`, borderRadius: 4, bgcolor: ACCOUNTING_COLOR.income }} />
          </Box>
        </TableCell>
      </TableRow>
    )
  }
  return (
    <OverviewCard title={title} subtitle={`${unit} · ${periodLabel(period.unit, period.from)}`}>
      <TableContainer>
        <Table size="small" sx={PLAIN_TABLE_SX}>
          <TableHead>
            <TableRow>
              <TableCell>{head}</TableCell>
              <TableCell sx={NUM_CELL}>Tồn đầu kỳ</TableCell>
              <TableCell sx={NUM_CELL}>Nhập</TableCell>
              <TableCell sx={NUM_CELL}>Xuất</TableCell>
              <TableCell sx={NUM_CELL}>{period.partial ? 'Tồn hiện tại' : 'Tồn cuối kỳ'}</TableCell>
              <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>Cơ cấu tồn</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => line(row.key, row.label, row))}
            {line(undefined, 'Tổng', total)}
          </TableBody>
        </Table>
      </TableContainer>
      {note ? (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
          {note}
        </Typography>
      ) : null}
    </OverviewCard>
  )
}

const MOVEMENT_OPTIONS: { value: MovementGroup; label: string }[] = [
  { value: 'SILVER', label: 'Bạc' },
  { value: 'STONE', label: 'Đá' },
  { value: 'CONSUMABLE', label: 'Vật tư tiêu hao' },
]

/** Đường nhập / xuất vật tư theo thời gian: bạc theo gram, đá và vật tư theo tiền. */
export function MovementCard({ data }: { data: AccountingOverview }) {
  const { open } = useDrill()
  const [group, setGroup] = useState<MovementGroup>('SILVER')
  const points = data.movements[group]
  const isGram = group === 'SILVER'
  return (
    <OverviewCard
      title="Nhập và xuất vật tư theo thời gian"
      subtitle={`${isGram ? 'Gram' : 'Giá trị tiền'} · ${periodLabel(data.period.unit, data.period.from)}`}
      action={<Segmented label="Nhóm vật tư" options={MOVEMENT_OPTIONS} value={group} onChange={setGroup} />}
    >
      {points.every((point) => !point.in && !point.out) ? (
        <EmptyNote>Kỳ này không có phiếu nhập hay xuất nào.</EmptyNote>
      ) : (
        <FlowLineChart
          buckets={data.movements.buckets}
          points={points}
          format={isGram ? (value) => `${grams(value)} g` : moneyShort}
          formatAxis={isGram ? grams : moneyShort}
          onSelect={(bucket) => open({ kind: 'moves', type: group, from: bucket.from, to: bucket.to })}
          today={data.today}
        />
      )}
    </OverviewCard>
  )
}

const SCRAP_SERIES = [{ key: 'gram', label: 'Mạt thu hồi', color: ACCOUNTING_COLOR.repair }]
const COLUMN_WORD = { week: 'ngày', month: 'tuần', quarter: 'tháng' } as const

/** Mạt vụn bạc thợ nộp. */
export function ScrapCard({ data }: { data: AccountingOverview }) {
  const { open } = useDrill()
  const { scrap, period, silver } = data
  const whole: DrillSpec | null = scrap.count ? { kind: 'scrap', from: period.from, to: period.to } : null
  const diff = change(scrap.gram, scrap.previousGram)
  const ratio = silver.total.out > 0 ? (scrap.gram / silver.total.out) * 100 : null
  const number = (value: string) => (
    <Typography sx={{ fontSize: '1.625rem', lineHeight: 1.25, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
      {value}
    </Typography>
  )
  return (
    <OverviewCard title={`Mạt thu hồi trong ${unitWord(period.unit)}`} subtitle="Mạt vụn bạc thợ nộp, theo ngày thủ kho nhận">
      <Tiles>
        <Tile to={whole} label="Thu hồi">
          {number(`${grams(scrap.gram)} g`)}
        </Tile>
        <Tile
          label={`So với ${period.partial ? 'cùng kỳ ' : ''}${unitWord(period.unit)} trước`}
          note={`${unitWord(period.unit)[0].toUpperCase()}${unitWord(period.unit).slice(1)} trước: ${grams(scrap.previousGram)} g`}
        >
          {number(diff == null ? '—' : diff === 0 ? 'Bằng' : `${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))}%`)}
        </Tile>
        <Tile to={whole} label="Số lần thu hồi">
          {number(fmt(scrap.count))}
        </Tile>
        <Tile label="Tỷ lệ trên bạc xuất" note={ratio == null ? 'Kỳ này chưa xuất bạc' : undefined}>
          {number(ratio == null ? '—' : `${fmt1(ratio)}%`)}
        </Tile>
      </Tiles>
      {scrap.count ? (
        <>
          <SubTitle>Mạt thu hồi theo {COLUMN_WORD[period.unit]} (gram)</SubTitle>
          <GroupedBarChart
            height={150}
            series={SCRAP_SERIES}
            valueSeries="gram"
            format={grams}
            onSelect={(key) => {
              const bucket = scrap.buckets.find((item) => item.from === key)!
              open({ kind: 'scrap', from: bucket.from, to: bucket.to })
            }}
            buckets={scrap.buckets.map((bucket) => ({
              key: bucket.from,
              label: bucketLabel(bucket),
              title: `${rangeLabel(bucket.from, bucket.to)} · ${fmt(bucket.count)} lần`,
              values: { gram: bucket.gram },
            }))}
          />
        </>
      ) : null}
    </OverviewCard>
  )
}
