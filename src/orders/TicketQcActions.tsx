import { useState } from 'react'
import { Button, Stack } from '@mui/material'
import { ReworkChildren } from './ReworkChildren'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { can, Permission } from '../auth/permissions'
import { confirmStageApi, createReworkApi, type ProductionOrderDetail, type StageEntry } from '../api/productionOrders'
import {
  canReportStageDefect,
  defectScopeText,
  isReceiptStage,
  keeperConfirmNote,
  productionClosed,
  skipsStone,
  STAGE_LABEL,
  ticketReworks,
} from './catalog'
import { invalidateBtpStock } from './btpStock'
import { invalidateNvlStock } from './nvlStock'
import { KeeperConfirmDialog } from './KeeperConfirmDialog'
import { scheduleMyTicketsRefresh } from './myTicketsRefresh'
import { useOrderMutation } from './useOrderMutation'

/** Xác nhận kho và tạo phiếu bù cho đúng phiếu mẹ / con đang xem. */
export function TicketQcActions({ order, ticketNo = null, busy = false }: {
  order: ProductionOrderDetail
  ticketNo?: number | null
  busy?: boolean
}) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const isAdmin = user?.roleCode === 'ADMIN' || Boolean(user?.extraRoles?.includes('ADMIN'))
  const canKeeper = isAdmin || can(user, Permission.WAREHOUSE_KEEPER)
  const [target, setTarget] = useState<StageEntry | null>(null)
  const allReworks = order.reworks ?? []
  const entries = order.stages.filter((entry) => entry.subTicketNo === ticketNo)
  const pending = entries.find((entry) => isReceiptStage(entry.stage) && entry.returnedAt && !entry.confirmedAt)
  const reworks = ticketReworks(order, ticketNo)
  const reworkable = entries.filter((entry) =>
    canReportStageDefect(entry.stage) && entry.confirmedAt && (entry.defectQty ?? 0) > 0 &&
    !allReworks.some((item) => item.entryId === entry.id),
  )
  const active = order.status !== 'DELIVERED' && !productionClosed(order)
  const confirm = useOrderMutation(
    order.code,
    (entry: StageEntry) => confirmStageApi(order.code, entry.id),
    (entry: StageEntry) => `Đã xác nhận — ${keeperConfirmNote(entry.stage)}`,
  )
  const rework = useOrderMutation(
    order.code,
    (entry: StageEntry) => createReworkApi(order.code, entry.id),
    'Đã tạo phiếu bù — đi lại từ bước sáp',
  )
  const refreshStock = () => {
    invalidateBtpStock(queryClient)
    invalidateNvlStock(queryClient)
    scheduleMyTicketsRefresh(queryClient)
  }
  const ticketCode = ticketNo == null ? order.code : order.subTickets.find((ticket) => ticket.no === ticketNo)?.code ?? order.code

  return (
    <Stack spacing={1}>
      <ReworkChildren reworks={reworks} ticketCode={ticketCode} orderCode={order.code} />
      {/* Phiếu bù là lệnh riêng nên vẫn tạo được khi đơn đã hoàn thiện / đã giao (khớp BE). */}
      {canKeeper && ((active && pending) || reworkable.length > 0) ? (
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {active && pending ? (
            <Button size="large" variant="contained" disabled={busy || confirm.isPending} onClick={() => setTarget(pending)}>
              Thủ kho xác nhận{defectScopeText(pending)}
            </Button>
          ) : null}
          {reworkable.map((entry) => (
            <Button key={entry.id} size="large" variant="contained" color="warning" disabled={busy || rework.isPending}
              onClick={() => rework.mutate(entry, { onSuccess: refreshStock })}>
              Tạo phiếu bù · {entry.defectQty} sp lỗi {STAGE_LABEL[entry.stage]}
            </Button>
          ))}
        </Stack>
      ) : null}
      <KeeperConfirmDialog entry={target} ticketCode={ticketCode} skipsStone={skipsStone(order)}
        metalType={order.metalType} stoneOnWax={order.stoneOnWax} stone3dWeight={order.stoneWeight}
        orderQty={order.qty} saving={confirm.isPending}
        onClose={() => setTarget(null)}
        onConfirm={(entry) => confirm.mutate(entry, {
          onSuccess: () => {
            setTarget(null)
            refreshStock()
          },
        })} />
    </Stack>
  )
}
