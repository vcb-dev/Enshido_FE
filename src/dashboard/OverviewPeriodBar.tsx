import { useState } from 'react'
import { Box, Button, Popover, Stack, Typography } from '@mui/material'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import type { OverviewGroup } from '../api/productionOrders'
import { DateField, SelectInput } from '../components/ui'
import { todayKey } from './lossReport'
import {
  GROUP_OPTIONS,
  MAX_DAY_BUCKETS,
  periodDays,
  presetPeriod,
  PRESET_OPTIONS,
  rangeLabel,
  type OverviewPeriod,
  type PeriodPreset,
} from './overviewPeriod'
import { Segmented } from './overviewShared'

/** Kỳ hay dùng, bấm một lần; các kỳ còn lại nằm trong nút chọn ngày. */
const QUICK: PeriodPreset[] = ['last7', 'last30', 'thisMonth', 'lastMonth']
const QUICK_OPTIONS = PRESET_OPTIONS.filter((option) => QUICK.includes(option.value)).map((option) => ({
  ...option,
  label: option.label.replace(' gần nhất', ''),
}))

/**
 * Thanh kỳ của tab Tổng quan, áp cho mọi khối tính theo kỳ: chọn nhanh, chọn ngày tuỳ ý, gom số theo
 * ngày / tuần / tháng. Kỳ trước để so sánh do server tính.
 */
export function OverviewPeriodBar({
  value,
  onChange,
  previous,
}: {
  value: OverviewPeriod
  onChange: (next: OverviewPeriod) => void
  previous?: { from: string; to: string }
}) {
  const today = todayKey()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const tooLongForDays = periodDays(value.from, value.to) > MAX_DAY_BUCKETS
  const quick = QUICK.includes(value.preset)

  const applyPreset = (preset: PeriodPreset) => {
    const next = presetPeriod(preset, today)
    onChange(next ? { preset, ...next } : { ...value, preset: 'custom' })
  }

  // Sửa tay ngày → Tuỳ chọn; kỳ dài quá thì tự chuyển sang xem theo tuần.
  const setRange = (from: string, to: string) => {
    if (!from || !to) return
    const groupBy: OverviewGroup =
      value.groupBy === 'day' && periodDays(from, to) > MAX_DAY_BUCKETS ? 'week' : value.groupBy
    onChange({ preset: 'custom', from, to, groupBy })
  }

  return (
    <Stack
      direction={{ xs: 'column', lg: 'row' }}
      sx={{ gap: 1.25, justifyContent: 'space-between', alignItems: { lg: 'center' } }}
    >
      <Typography variant="body2" color="text.secondary">
        Kỳ{' '}
        <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
          {rangeLabel(value.from, value.to)}
        </Box>
        {previous ? ` · so với ${rangeLabel(previous.from, previous.to)}` : ''}
      </Typography>
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center', minWidth: 0 }}>
        <Segmented
          label="Kỳ xem"
          options={QUICK_OPTIONS}
          value={quick ? value.preset : null}
          onChange={applyPreset}
        />
        <Button
          variant="outlined"
          color={quick ? 'inherit' : 'primary'}
          startIcon={<CalendarMonthIcon />}
          aria-haspopup="dialog"
          aria-expanded={Boolean(anchor)}
          onClick={(event) => setAnchor(event.currentTarget)}
          sx={{ minHeight: 36, borderColor: 'divider', borderRadius: '8px', bgcolor: 'background.paper' }}
        >
          {quick ? 'Chọn ngày' : (PRESET_OPTIONS.find((option) => option.value === value.preset)?.label ?? 'Tuỳ chọn')}
        </Button>
        <Segmented
          label="Gom số theo"
          options={GROUP_OPTIONS.map((option) => ({
            ...option,
            disabled: option.value === 'day' && tooLongForDays,
          }))}
          value={value.groupBy}
          onChange={(groupBy) => onChange({ ...value, groupBy })}
        />
      </Stack>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 0.5, p: 2, width: 320, maxWidth: 'calc(100vw - 32px)', borderRadius: '12px' } } }}
      >
        <Stack spacing={1.5}>
          <SelectInput<PeriodPreset>
            size="small"
            label="Kỳ xem"
            options={PRESET_OPTIONS}
            value={value.preset}
            onChange={(preset) => applyPreset(preset || 'custom')}
          />
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: '1fr 1fr' }}>
            <DateField
              size="small"
              label="Từ ngày"
              value={value.from}
              onChange={(from) => setRange(from, value.to)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: value.to } }}
            />
            <DateField
              size="small"
              label="Đến ngày"
              value={value.to}
              onChange={(to) => setRange(value.from, to)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: value.from, max: today } }}
            />
          </Box>
          {tooLongForDays ? (
            <Typography variant="caption" color="text.secondary">
              Kỳ dài hơn {MAX_DAY_BUCKETS} ngày chỉ xem theo tuần hoặc tháng.
            </Typography>
          ) : null}
          <Button variant="contained" onClick={() => setAnchor(null)}>
            Xong
          </Button>
        </Stack>
      </Popover>
    </Stack>
  )
}
