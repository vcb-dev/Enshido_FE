import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  Typography,
} from '@mui/material'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  getTvSettingsApi,
  renewTvLinkApi,
  saveTvBasisApi,
  saveTvTargetApi,
  type TvOutputBasis,
  type TvSettings,
} from '../api/tvBoard'
import {
  confirmDialog,
  EditReasonBlock,
  PageHeader,
  QtyTextField,
  SelectInput,
  TableSkeleton,
} from '../components/ui'
import { todayKey } from '../dashboard/lossReport'
import { recentMonths } from '../dashboard/overviewMetrics'
import { EmptyNote, fmt, NUM_CELL, OverviewCard } from '../dashboard/overviewShared'
import { daysOfMonth, sundaysOf, TV_PATH, weekdayOf } from '../tv/tvBoard'

const BASIS_LABEL: Record<TvOutputBasis, string> = {
  FINAL_QC: 'QC chốt đạt ở khâu cuối',
  STOCKED: 'Thủ kho nhập kho thành phẩm',
  SHIPPED: 'Có phiếu xuất (gồm phiếu chờ kế toán)',
  SHIPPED_APPROVED: 'Có phiếu xuất đã được kế toán xác nhận',
}
const BASES = Object.keys(BASIS_LABEL) as TvOutputBasis[]
const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

const monthLabel = (month: string) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`
const dayText = (day: string) => day.split('-').reverse().join('/')

/** 3 tháng gần nhất và tháng sau (đặt mục tiêu trước khi sang tháng). */
function monthOptions() {
  const today = todayKey()
  const [year, month] = today.split('-').map(Number)
  const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7)
  return [next, ...recentMonths(today, 3).reverse()]
}

/** Cấu hình → Màn chiếu TV: link chiếu, cách tính xuất xưởng, mục tiêu tháng và các phiếu làm nên con số. */
export function TvSettingsPage() {
  const months = monthOptions()
  const [month, setMonth] = useState(months[1])
  const settings = useQuery({
    queryKey: ['tv-settings', month],
    queryFn: () => getTvSettingsApi(month),
    placeholderData: keepPreviousData,
  })
  const data = settings.data

  return (
    <Stack spacing={2} sx={{ width: '100%', maxWidth: 1100, mx: 'auto', pb: 3 }}>
      <PageHeader title="Màn chiếu TV" subtitle="Bảng sản lượng xuất xưởng trên TV trong xưởng" />
      {settings.isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={() => void settings.refetch()}>
              Thử lại
            </Button>
          }
        >
          Không tải được cấu hình: {settings.error.message}
        </Alert>
      ) : !data ? (
        <TableSkeleton />
      ) : (
        <Stack spacing={2} sx={{ opacity: settings.isPlaceholderData ? 0.6 : 1 }}>
          <LinkCard token={data.token} />
          <BasisCard key={data.basis ?? ''} data={data} />
          <OverviewCard
            title="Mục tiêu tháng"
            subtitle="Số sản phẩm cần xuất xưởng và các ngày xưởng nghỉ"
            action={
              <Box sx={{ width: 180 }}>
                <SelectInput
                  size="small"
                  label="Tháng"
                  options={months.map((value) => ({ value, label: monthLabel(value) }))}
                  value={month}
                  onChange={setMonth}
                />
              </Box>
            }
          >
            <TargetForm key={`${data.month}:${data.target?.updatedAt ?? ''}`} data={data} />
          </OverviewCard>
          <LinesCard data={data} />
        </Stack>
      )}
    </Stack>
  )
}

function useRefreshSettings() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['tv-settings'] })
    void queryClient.invalidateQueries({ queryKey: ['edit-logs'] })
  }
}

function LinkCard({ token }: { token: string | null }) {
  const refresh = useRefreshSettings()
  const renew = useMutation({
    mutationFn: renewTvLinkApi,
    onSuccess: () => {
      toast.success(token ? 'Đã đổi link. Mở link mới trên TV' : 'Đã tạo link chiếu')
      refresh()
    },
    onError: (error) => toast.error(error.message),
  })
  const url = token ? `${window.location.origin}${TV_PATH}${token}` : ''

  const onRenew = async () => {
    if (
      token &&
      !(await confirmDialog({
        title: 'Đổi link chiếu?',
        message: 'TV đang mở link cũ sẽ ngừng nhận số cho tới khi mở link mới.',
        confirmLabel: 'Đổi link',
        tone: 'warning',
      }))
    )
      return
    renew.mutate()
  }
  const copy = () =>
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success('Đã sao chép link'))
      .catch(() => toast.error('Trình duyệt không cho sao chép, hãy chọn và chép tay'))

  return (
    <OverviewCard
      title="Link chiếu"
      subtitle="Mở link này trên trình duyệt của TV. Không cần đăng nhập, chỉ xem được số chung của xưởng"
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ alignItems: { md: 'center' } }}>
        {token ? (
          <>
            <TextField
              value={url}
              slotProps={{ htmlInput: { readOnly: true, 'aria-label': 'Link chiếu TV' } }}
              onFocus={(event) => event.target.select()}
            />
            <Button variant="contained" onClick={() => void copy()} sx={{ flexShrink: 0 }}>
              Sao chép
            </Button>
            <Button variant="outlined" href={url} target="_blank" rel="noreferrer" sx={{ flexShrink: 0 }}>
              Mở thử
            </Button>
          </>
        ) : null}
        <Button
          variant={token ? 'text' : 'contained'}
          disabled={renew.isPending}
          onClick={() => void onRenew()}
          sx={{ flexShrink: 0 }}
        >
          {token ? 'Đổi link' : 'Tạo link chiếu'}
        </Button>
      </Stack>
    </OverviewCard>
  )
}

function BasisCard({ data }: { data: TvSettings }) {
  const refresh = useRefreshSettings()
  const [basis, setBasis] = useState<TvOutputBasis | ''>(data.basis ?? '')
  const [reason, setReason] = useState('')
  const changed = basis !== '' && basis !== data.basis
  const needReason = changed && data.basis != null
  const save = useMutation({
    mutationFn: () => saveTvBasisApi({ basis: basis as TvOutputBasis, editReason: reason.trim() || undefined }),
    onSuccess: () => {
      toast.success('Đã lưu cách tính')
      refresh()
    },
    onError: (error) => toast.error(error.message),
  })
  return (
    <OverviewCard title="Thời điểm tính xuất xưởng" subtitle="Câu định nghĩa hiện ở chân màn hình TV">
      <Stack spacing={1.5}>
        {data.basis ? null : <Alert severity="warning">Chưa chọn cách tính nên TV chưa hiện số.</Alert>}
        <Box sx={{ maxWidth: 460 }}>
          <SelectInput
            size="small"
            label="Tính khi"
            options={BASES.map((value) => ({ value, label: BASIS_LABEL[value] }))}
            value={basis}
            onChange={(value) => setBasis(value as TvOutputBasis)}
          />
        </Box>
        {basis ? (
          <Typography variant="body2" color="text.secondary">
            Trên TV: “Xuất xưởng: {data.definitions[basis]}.”
          </Typography>
        ) : null}
        <EditReasonBlock
          entityType="tv_display"
          entityId="1"
          reason={reason}
          onReasonChange={setReason}
          required={needReason}
          readOnly={!needReason}
        />
        <Box>
          <Button
            variant="contained"
            disabled={!changed || save.isPending || (needReason && !reason.trim())}
            onClick={() => save.mutate()}
          >
            Lưu cách tính
          </Button>
        </Box>
      </Stack>
    </OverviewCard>
  )
}

function TargetForm({ data }: { data: TvSettings }) {
  const refresh = useRefreshSettings()
  const { month, target } = data
  const [qty, setQty] = useState(target ? String(target.targetQty) : '')
  const [offDays, setOffDays] = useState<ReadonlySet<number>>(() => new Set(target?.offDays ?? sundaysOf(month)))
  const [reason, setReason] = useState('')
  const days = daysOfMonth(month)
  const workDays = days.length - offDays.size
  const targetQty = Number(qty)
  const valid = Number.isInteger(targetQty) && targetQty > 0
  const changed =
    !target ||
    targetQty !== target.targetQty ||
    offDays.size !== target.offDays.length ||
    target.offDays.some((day) => !offDays.has(day))

  const save = useMutation({
    mutationFn: () =>
      saveTvTargetApi(month, { targetQty, offDays: [...offDays], editReason: reason.trim() || undefined }),
    onSuccess: () => {
      toast.success(`Đã lưu mục tiêu ${monthLabel(month).toLowerCase()}`)
      refresh()
    },
    onError: (error) => toast.error(error.message),
  })
  const toggle = (day: number) =>
    setOffDays((before) => {
      const next = new Set(before)
      if (!next.delete(day)) next.add(day)
      return next
    })

  return (
    <Stack spacing={1.5}>
      {target ? null : (
        <Alert severity="info">
          {monthLabel(month)} chưa có mục tiêu. Các Chủ nhật đang được chọn sẵn là ngày nghỉ, kiểm tra lại rồi lưu.
        </Alert>
      )}
      <Box sx={{ maxWidth: 260 }}>
        <QtyTextField
          label="Mục tiêu (sản phẩm)"
          value={qty}
          onChange={setQty}
          error={qty !== '' && !valid}
          helperText={qty !== '' && !valid ? 'Nhập số nguyên lớn hơn 0' : undefined}
        />
      </Box>
      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Bấm vào ngày xưởng nghỉ. Còn <b>{workDays} ngày làm việc</b>
          {valid && workDays ? `, trung bình ${fmt(Math.ceil(targetQty / workDays))} sản phẩm mỗi ngày` : ''}.
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5, maxWidth: 460 }}>
          {WEEKDAYS.map((label) => (
            <Typography key={label} variant="caption" color="text.secondary" sx={{ textAlign: 'center' }}>
              {label}
            </Typography>
          ))}
          {days.map((day) => (
            <ToggleButton
              key={day}
              value={day}
              size="small"
              selected={offDays.has(day)}
              onChange={() => toggle(day)}
              aria-label={`Ngày ${day}${offDays.has(day) ? ', xưởng nghỉ' : ''}`}
              // Tuần bắt đầu Thứ Hai.
              sx={{
                ...(day === 1 ? { gridColumnStart: ((weekdayOf(month, 1) + 6) % 7) + 1 } : null),
                flexDirection: 'column',
                lineHeight: 1.2,
                minHeight: 44,
                color: 'text.primary',
              }}
            >
              {day}
              {offDays.has(day) ? (
                <Box component="span" sx={{ fontSize: 11, textTransform: 'none' }}>
                  nghỉ
                </Box>
              ) : null}
            </ToggleButton>
          ))}
        </Box>
      </Box>
      <EditReasonBlock
        entityType="tv_target"
        entityId={month}
        reason={reason}
        onReasonChange={setReason}
        required={Boolean(target) && changed}
        readOnly={!target || !changed}
      />
      <Box>
        <Button
          variant="contained"
          disabled={!valid || !workDays || !changed || save.isPending || (Boolean(target) && !reason.trim())}
          onClick={() => save.mutate()}
        >
          Lưu mục tiêu
        </Button>
      </Box>
    </Stack>
  )
}

function LinesCard({ data }: { data: TvSettings }) {
  const total = data.lines.reduce((sum, line) => sum + line.qty, 0)
  return (
    <OverviewCard
      title={`Căn cứ số ${monthLabel(data.month).toLowerCase()}: ${fmt(total)} sản phẩm`}
      subtitle="Từng phiếu cộng ra con số đã xuất trên TV"
    >
      {data.lines.length ? (
        <TableContainer sx={{ maxHeight: 420 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Ngày</TableCell>
                <TableCell>Phiếu</TableCell>
                <TableCell>Mã đơn hàng</TableCell>
                <TableCell>Sản phẩm</TableCell>
                <TableCell sx={NUM_CELL}>SL</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.lines.map((line, index) => (
                // Một phiếu xuất có thể có hai dòng cùng đơn, không có khoá riêng.
                <TableRow key={index}>
                  <TableCell>{dayText(line.day)}</TableCell>
                  <TableCell>{line.code}</TableCell>
                  <TableCell>{line.orderCode}</TableCell>
                  <TableCell>{line.productName}</TableCell>
                  <TableCell sx={NUM_CELL}>{fmt(line.qty)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <EmptyNote>{data.basis ? 'Tháng này chưa có sản phẩm xuất xưởng.' : 'Chọn thời điểm tính trước.'}</EmptyNote>
      )}
    </OverviewCard>
  )
}
