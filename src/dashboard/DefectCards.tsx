import { Box, Link, Typography } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { ProductionOverview } from '../api/productionOrders'
import { DRILL_ROW_SX, DrillArea } from './DrillTrigger'
import { dayLabel, EmptyNote, fmt, fmt1, OVERVIEW_COLOR, OverviewCard, percent } from './overviewShared'

type DefectProps = Pick<ProductionOverview, 'defects' | 'period'>

const rateOf = (row: { defect: number; checked: number }) => (row.checked ? (row.defect / row.checked) * 100 : null)

/** Tỷ lệ hàng lỗi QC / thủ kho tách ra ở từng khâu trong kỳ, khâu lỗi nhiều nhất lên đầu. */
export function DefectByStage({ defects, period }: DefectProps) {
  const overall = rateOf(defects)
  const max = Math.max(1, ...defects.stages.map((stage) => rateOf(stage) ?? 0))
  return (
    <OverviewCard
      title="Tỷ lệ hàng lỗi theo khâu"
      subtitle={
        overall == null
          ? 'SL lỗi trên tổng SL đã kiểm trong kỳ'
          : `Chung ${fmt1(overall)}% · ${fmt(defects.defect)} / ${fmt(defects.checked)} sp đã kiểm trong kỳ`
      }
    >
      {overall == null ? (
        <EmptyNote>Chưa có hàng nào được kiểm trong kỳ này.</EmptyNote>
      ) : (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25 }}>
          {defects.stages.map((stage) => {
            const rate = rateOf(stage)
            return (
              <Box component="li" key={stage.stage}>
                <DrillArea
                  to={stage.checked ? { kind: 'defects', from: period.from, to: period.to, stage: stage.stage } : null}
                  sx={{
                    ...DRILL_ROW_SX,
                    display: 'grid',
                    alignItems: 'center',
                    columnGap: 1.5,
                    gridTemplateColumns: { xs: '76px minmax(0, 1fr) 52px', sm: '88px minmax(0, 1fr) 52px 104px' },
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {stage.label}
                  </Typography>
                  <Box aria-hidden sx={{ height: 12, borderRadius: '2px 4px 4px 2px', bgcolor: OVERVIEW_COLOR.track }}>
                    <Box
                      sx={{
                        height: '100%',
                        width: `${((rate ?? 0) / max) * 100}%`,
                        minWidth: rate ? 3 : 0,
                        borderRadius: '2px 4px 4px 2px',
                        bgcolor: OVERVIEW_COLOR.defect,
                      }}
                    />
                  </Box>
                  <Typography
                    variant="body2"
                    sx={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {rate == null ? '—' : `${fmt1(rate)}%`}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                  >
                    {stage.checked ? `${fmt(stage.defect)} / ${fmt(stage.checked)} sp` : 'chưa kiểm'}
                  </Typography>
                </DrillArea>
              </Box>
            )
          })}
        </Box>
      )}
    </OverviewCard>
  )
}

/** Hàng lỗi trong kỳ gom theo loại QC / thủ kho chọn; lượt ghi trước khi có danh mục nằm cuối. */
export function DefectByType({ defects, period }: DefectProps) {
  const total = defects.types.reduce((sum, type) => sum + type.qty, 0)
  const max = Math.max(1, ...defects.types.map((type) => type.qty))
  return (
    <OverviewCard
      title="Lỗi theo loại"
      subtitle={total ? `${fmt(total)} sp lỗi trong kỳ` : 'Theo loại lỗi QC chọn lúc nhận lại hàng'}
    >
      {total === 0 ? (
        <EmptyNote>Không có hàng lỗi trong kỳ này.</EmptyNote>
      ) : (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25 }}>
          {defects.types.map((type) => (
            <Box component="li" key={type.id ?? 'none'}>
              <DrillArea
                to={{ kind: 'defects', from: period.from, to: period.to, type: type.id ?? 'none' }}
                sx={DRILL_ROW_SX}
              >
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, mb: 0.5 }}>
                  <Typography
                    variant="body2"
                    sx={{ flex: 1, minWidth: 0, fontWeight: 600, color: type.id ? 'text.primary' : 'text.secondary' }}
                  >
                    {type.name}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {fmt(type.qty)} sp
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ width: 40, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                  >
                    {percent(type.qty, total)}%
                  </Typography>
                </Box>
                <Box aria-hidden sx={{ height: 8, borderRadius: '2px 4px 4px 2px', bgcolor: OVERVIEW_COLOR.track }}>
                  <Box
                    sx={{
                      height: '100%',
                      width: `${(type.qty / max) * 100}%`,
                      minWidth: 3,
                      borderRadius: '2px 4px 4px 2px',
                      // Chưa phân loại không phải một loại lỗi — tô màu nền để không lẫn.
                      bgcolor: type.id ? OVERVIEW_COLOR.defect : OVERVIEW_COLOR.previous,
                    }}
                  />
                </Box>
              </DrillArea>
            </Box>
          ))}
        </Box>
      )}
    </OverviewCard>
  )
}

/** Lượt lỗi mới nhất kèm loại lỗi và ghi chú của QC. */
export function RecentDefects({ defects }: { defects: ProductionOverview['defects'] }) {
  return (
    <OverviewCard title="Lý do lỗi mới ghi" subtitle="Lượt QC có hàng lỗi gần nhất trong kỳ">
      {defects.recent.length === 0 ? (
        <EmptyNote>Không có lượt QC nào ghi lỗi trong kỳ.</EmptyNote>
      ) : (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
          {defects.recent.map((item, index) => (
            <Box
              component="li"
              key={item.id}
              sx={{ py: 1, pt: index ? 1 : 0, borderTop: index ? '1px solid #eee6d9' : 0 }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {item.reason?.trim() || 'Chưa ghi lý do'}
                </Typography>
                <Typography variant="body2" sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
                  {fmt(item.qty)} sp
                </Typography>
              </Box>
              <Typography variant="caption" color="text.secondary">
                {item.stageLabel} ·{' '}
                <Link
                  component={RouterLink}
                  to={item.isTicket ? `/tickets/${item.code}` : `/orders/${item.code}`}
                  underline="hover"
                >
                  {item.code}
                </Link>{' '}
                · {dayLabel(item.day)}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
    </OverviewCard>
  )
}
