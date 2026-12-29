import { useEffect, useState, type ReactNode } from 'react'
import { Box } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import logo from '../assets/logo.png'
import { getTvDisplayApi, TvLinkError, type TvDisplayData, type TvOutputBoard } from '../api/tvBoard'
import { paceOf, STALE_AFTER_MS } from '../tv/tvBoard'

const WIDTH = 1920
const HEIGHT = 1080
const REFRESH_MS = 60_000
const CLOCK_MS = 15_000
/** Tải lại trang định kỳ để lên bản app mới — TV mở liên tục, không ai bấm tải lại. */
const RELOAD_AFTER_MS = 12 * 60 * 60_000

const COLOR = {
  canvas: '#f4f0e8',
  card: '#fffdfa',
  border: '#ded3c3',
  text: '#2b241c',
  muted: '#5f5346',
  day: '#b8803a',
  today: '#4a2c0c',
  track: '#eadfcd',
  good: '#22693f',
  behind: '#8a5200',
}

const fmt = (value: number) => value.toLocaleString('vi-VN')
const timeOf = (iso: string | number) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
const dateText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  })

/**
 * Màn chiếu TV trong xưởng (/tv/<mã link>): không đăng nhập, chỉ xem. Dàn trên khung 1920×1080 rồi co
 * giãn theo màn hình. Mất mạng thì giữ số cũ kèm cảnh báo và tự hỏi lại mỗi phút.
 */
export function TvDisplayPage() {
  const { token = '' } = useParams()
  const scale = useFrameScale()
  const now = useNow()
  useWakeLock()

  const display = useQuery({
    queryKey: ['tv-display', token],
    queryFn: () => getTvDisplayApi(token),
    // Không chờ cờ trực tuyến của app: cứ đến giờ là hỏi, có mạng lại thì số tự về.
    networkMode: 'always',
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: true,
    retry: false,
  })
  const { data, dataUpdatedAt, error } = display

  useEffect(() => {
    // Chỉ tải lại ngay sau khi vừa lấy được số, tức là đang có mạng.
    if (dataUpdatedAt && performance.now() > RELOAD_AFTER_MS) window.location.reload()
  }, [dataUpdatedAt])

  return (
    <Box
      sx={{ position: 'fixed', inset: 0, bgcolor: COLOR.canvas, overflow: 'hidden', cursor: 'none' }}
      onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
    >
      <Box
        sx={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: WIDTH,
          height: HEIGHT,
          transform: `translate(-50%, -50%) scale(${scale})`,
          boxSizing: 'border-box',
          // Lề an toàn 3% mỗi cạnh: nhiều TV cắt mất mép hình.
          px: '58px',
          py: '33px',
          color: COLOR.text,
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1.2,
        }}
      >
        {error instanceof TvLinkError ? (
          <Notice title="Link chiếu không còn dùng được">
            Vào phần mềm, mục Cấu hình, Màn chiếu TV để lấy link mới.
          </Notice>
        ) : data ? (
          <OutputBoard data={data} stale={now - dataUpdatedAt > STALE_AFTER_MS} />
        ) : (
          <Notice title={error ? 'Chưa kết nối được máy chủ' : 'Đang tải số liệu…'}>
            {error ? 'Màn hình tự thử lại mỗi phút.' : null}
          </Notice>
        )}
      </Box>
    </Box>
  )
}

function OutputBoard({ data, stale }: { data: TvDisplayData; stale: boolean }) {
  const { board, definition } = data
  const { target } = board
  const [year, month] = board.month.split('-')
  const pace = paceOf(board)
  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '36px' }}>
        <Box component="img" src={logo} alt="Enshido" sx={{ height: 124 }} />
        <Box sx={{ flex: 1 }}>
          <Box component="h1" sx={{ m: 0, fontSize: 60, fontWeight: 700 }}>
            Sản lượng xuất xưởng
          </Box>
          <Box sx={{ fontSize: 34, color: COLOR.muted }}>
            Tháng {Number(month)}/{year}
          </Box>
        </Box>
        <Box sx={{ fontSize: 34, color: COLOR.muted, '&::first-letter': { textTransform: 'uppercase' } }}>
          {dateText(board.today)}
        </Box>
      </Box>

      {definition ? (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 700px', gap: '24px' }}>
            <Card>
              <Box sx={{ fontSize: 34, color: COLOR.muted }}>Đã xuất trong tháng</Box>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: '28px' }}>
                <Box sx={{ fontSize: 176, fontWeight: 700, lineHeight: 1.08 }}>{fmt(board.actual)}</Box>
                <Box sx={{ fontSize: 44, color: COLOR.muted }}>
                  {target ? `/ ${fmt(target.qty)} sản phẩm` : 'sản phẩm'}
                </Box>
              </Box>
              {target ? (
                <TargetBar actual={board.actual} qty={target.qty} required={target.requiredToday} />
              ) : (
                <Box sx={{ mt: '20px', fontSize: 34, color: COLOR.muted }}>Chưa đặt mục tiêu cho tháng này</Box>
              )}
              {pace ? (
                <Box
                  sx={{
                    mt: '14px',
                    fontSize: 38,
                    fontWeight: 700,
                    color: pace.tone === 'good' ? COLOR.good : COLOR.behind,
                  }}
                >
                  {pace.text}
                </Box>
              ) : null}
            </Card>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
              <Stat label="Còn thiếu" value={target ? fmt(target.shortfall) : '—'} />
              <Stat
                label="Cần mỗi ngày"
                value={target?.perDay == null ? '—' : fmt(target.perDay)}
                note={target ? `${target.remainingDays} ngày làm, gồm hôm nay` : undefined}
              />
              <Stat label="Hôm nay" value={fmt(board.todayQty)} />
              <Stat label="Hôm qua" value={fmt(board.yesterdayQty)} />
            </Box>
          </Box>
          <DayChart board={board} />
        </>
      ) : (
        <Notice title="Chưa chọn thời điểm tính xuất xưởng">
          Vào phần mềm, mục Cấu hình, Màn chiếu TV để chọn.
        </Notice>
      )}

      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: '40px', fontSize: 26, color: COLOR.muted }}>
        <Box>{definition ? `Xuất xưởng: ${definition}.` : null}</Box>
        {stale ? (
          <Box sx={{ flexShrink: 0, fontWeight: 700, color: COLOR.behind }}>
            ⚠ Số cũ từ {timeOf(data.generatedAt)}, đang kết nối lại
          </Box>
        ) : (
          <Box sx={{ flexShrink: 0 }}>Cập nhật {timeOf(data.generatedAt)}</Box>
        )}
      </Box>
    </Box>
  )
}

/** Thanh tiến độ kèm vạch mức cần có hôm nay. Vượt mục tiêu thì thanh đầy, không tràn. */
function TargetBar({ actual, qty, required }: { actual: number; qty: number; required: number | null }) {
  const at = (value: number) => Math.min(100, (value / qty) * 100)
  const mark = required == null ? null : at(required)
  return (
    <Box sx={{ mt: '14px', pb: '54px', position: 'relative' }}>
      <Box sx={{ height: 40, borderRadius: '8px', bgcolor: COLOR.track, overflow: 'hidden' }}>
        <Box sx={{ width: `${at(actual)}%`, height: '100%', bgcolor: COLOR.day }} />
      </Box>
      {mark == null ? null : (
        <>
          <Box
            sx={{
              position: 'absolute',
              top: -8,
              left: `${mark}%`,
              ml: '-3px',
              width: 6,
              height: 56,
              borderRadius: '3px',
              bgcolor: COLOR.text,
              boxShadow: `0 0 0 3px ${COLOR.card}`,
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              top: 56,
              fontSize: 30,
              whiteSpace: 'nowrap',
              // Vạch nằm nửa phải thì chữ canh về bên trái vạch để không tràn khỏi thẻ.
              ...(mark > 50 ? { right: `${100 - mark}%` } : { left: `${mark}%` }),
            }}
          >
            Mức cần có hôm nay: <b>{fmt(required!)}</b>
          </Box>
        </>
      )}
    </Box>
  )
}

function DayChart({ board }: { board: TvOutputBoard }) {
  const max = Math.max(1, ...board.days.map((day) => day.qty))
  return (
    <Card sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', py: '20px' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', fontSize: 30, color: COLOR.muted, mb: '10px' }}>
        <Box sx={{ flex: 1 }}>Số sản phẩm xuất xưởng từng ngày</Box>
        {board.days.some((day) => day.off) ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: 24 }}>
            <Box sx={{ width: 34, height: 28, borderRadius: '6px', bgcolor: COLOR.track }} />
            Ngày xưởng nghỉ
          </Box>
        ) : null}
      </Box>
      <Box
        role="img"
        aria-label={`Xuất xưởng từng ngày: ${board.days
          .filter((day) => day.qty)
          .map((day) => `ngày ${Number(day.day.slice(8))} ${day.qty}`)
          .join(', ')}`}
        sx={{ flex: 1, minHeight: 0, display: 'flex' }}
      >
        {board.days.map(({ day, qty, off }) => {
          const isToday = day === board.today
          return (
            <Box key={day} sx={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <Box
                sx={{
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  borderBottom: `2px solid ${COLOR.border}`,
                }}
              >
                {qty ? (
                  <Box sx={{ fontSize: 26, fontWeight: isToday ? 700 : 500, lineHeight: '34px', flexShrink: 0 }}>{fmt(qty)}</Box>
                ) : null}
                <Box
                  sx={{
                    // Chừa chỗ cho số trên đầu cột cao nhất.
                    height: `calc((100% - 34px) * ${qty / max})`,
                    width: 40,
                    borderRadius: '4px 4px 0 0',
                    bgcolor: isToday ? COLOR.today : COLOR.day,
                  }}
                />
              </Box>
              <Box
                sx={{
                  mt: '6px',
                  mx: 'auto',
                  px: '8px',
                  borderRadius: '6px',
                  fontSize: 24,
                  lineHeight: '34px',
                  ...(isToday
                    ? { bgcolor: COLOR.today, color: '#fff', fontWeight: 700 }
                    : { color: COLOR.muted, bgcolor: off ? COLOR.track : undefined }),
                }}
              >
                {Number(day.slice(8))}
              </Box>
            </Box>
          )
        })}
      </Box>
    </Card>
  )
}

function Card({ children, sx }: { children: ReactNode; sx?: object }) {
  return (
    <Box
      sx={{
        bgcolor: COLOR.card,
        border: `2px solid ${COLOR.border}`,
        borderRadius: '16px',
        px: '36px',
        py: '24px',
        minWidth: 0,
        ...sx,
      }}
    >
      {children}
    </Box>
  )
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card sx={{ px: '28px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <Box sx={{ fontSize: 32, color: COLOR.muted }}>{label}</Box>
      <Box sx={{ fontSize: 88, fontWeight: 700, lineHeight: 1.1 }}>{value}</Box>
      {note ? <Box sx={{ fontSize: 24, color: COLOR.muted, whiteSpace: 'nowrap' }}>{note}</Box> : null}
    </Card>
  )
}

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Box
      sx={{
        flex: 1,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '20px',
        textAlign: 'center',
      }}
    >
      <Box sx={{ fontSize: 60, fontWeight: 700 }}>{title}</Box>
      <Box sx={{ fontSize: 36, color: COLOR.muted }}>{children}</Box>
    </Box>
  )
}

function useFrameScale() {
  const fit = () => Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT)
  const [scale, setScale] = useState(fit)
  useEffect(() => {
    const onResize = () => setScale(fit())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}

function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Giữ màn hình không tự tắt. Trình duyệt nhả khoá khi tab bị ẩn nên hiện lại thì xin lại. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let disposed = false
    const request = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (disposed) void lock.release()
      } catch {
        // Trình duyệt không cho (pin yếu, bản TV cũ) — khi đó dựa vào cài đặt của thiết bị.
      }
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [])
}
