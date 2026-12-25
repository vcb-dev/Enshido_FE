import { useState } from 'react'
import { Box } from '@mui/material'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { deleteCashEntryApi, getCashEntriesApi, type CashEntry } from '../api/accounting'
import { confirmDialog, RowActions } from '../components/ui'
import { Caption, DrillView } from '../dashboard/DrillView'
import { dateLabel, rangeLabel } from '../dashboard/overviewPeriod'
import { OverviewCard } from '../dashboard/overviewShared'
import { cashLabel, isCountedIncome, isIncome, isLegacy, moneyFull, moneyShort } from './accounting'

type Show = 'all' | 'in' | 'out'

/** Sổ thu chi của kỳ đang xem: khoản kế toán ghi tay, sửa / xoá được. */
export function LedgerPanel({ from, to, onEdit }: { from: string; to: string; onEdit: (entry: CashEntry) => void }) {
  const queryClient = useQueryClient()
  const [show, setShow] = useState<Show>('all')
  const query = useQuery({
    queryKey: ['accounting', 'entries', from, to],
    queryFn: () => getCashEntriesApi({ from, to }),
    placeholderData: keepPreviousData,
  })
  const remove = useMutation({
    mutationFn: (entry: CashEntry) => deleteCashEntryApi(entry.id),
    onSuccess: () => {
      toast.success('Đã xoá khoản thu chi')
      void queryClient.invalidateQueries({ queryKey: ['accounting'] })
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const askRemove = async (entry: CashEntry) => {
    const ok = await confirmDialog({
      title: 'Xoá khoản thu chi?',
      message: `${cashLabel(entry.category)}, ${moneyFull(entry.amount)}, ngày ${dateLabel(entry.entryDate)}: ${entry.description}`,
      confirmLabel: 'Xoá',
      tone: 'error',
    })
    if (ok) remove.mutate(entry)
  }

  const all = query.data ?? []
  const rows = all.filter((row) => show === 'all' || isIncome(row.category) === (show === 'in'))
  const total = (match: (category: CashEntry['category']) => boolean) =>
    all.reduce((sum, row) => (match(row.category) ? sum + row.amount : sum), 0)
  return (
    <OverviewCard
      title="Sổ thu chi"
      subtitle={`${rangeLabel(from, to)} · khoản ghi tay, ngoài phiếu xuất, hàng sửa chữa và phiếu nhập kho`}
    >
      <DrillView<CashEntry>
        loading={query.isPending || query.isPlaceholderData}
        error={query.isError && !query.data ? query.error : null}
        onRetry={() => void query.refetch()}
        filters={[
          {
            label: 'Loại',
            value: show,
            options: [
              { value: 'all', label: 'Tất cả' },
              { value: 'in', label: 'Thu' },
              { value: 'out', label: 'Chi' },
            ],
            onChange: (value) => setShow(value as Show),
          },
        ]}
        summary={[
          { label: 'Thu', value: moneyShort(total(isCountedIncome)) },
          { label: 'Chi', value: moneyShort(total((category) => !isIncome(category))) },
        ]}
        rows={rows}
        rowKey={(row) => row.id}
        columns={[
          { key: 'day', header: 'Ngày', render: (row) => dateLabel(row.entryDate) },
          {
            key: 'description',
            header: 'Nội dung',
            render: (row) => (
              <>
                {row.description}
                <Caption>{[cashLabel(row.category), row.partnerName].filter(Boolean).join(' · ')}</Caption>
                {isLegacy(row.category) ? (
                  <Caption>Không tính doanh thu, tiền sửa chữa đã lấy từ Kho sửa chữa</Caption>
                ) : null}
              </>
            ),
          },
          {
            key: 'amount',
            header: 'Số tiền',
            num: true,
            render: (row) => (
              <Box component="span" sx={{ fontWeight: 700, color: isIncome(row.category) ? '#1f6243' : '#a8431f' }}>
                {isIncome(row.category) ? '+' : '−'}
                {moneyFull(row.amount)}
              </Box>
            ),
          },
          { key: 'by', header: 'Người ghi', wide: true, render: (row) => row.createdByName },
          {
            key: 'actions',
            header: '',
            num: true,
            render: (row) => (
              <RowActions
                onEdit={() => onEdit(row)}
                onDelete={() => void askRemove(row)}
                deleteDisabled={remove.isPending}
                titles={{ edit: 'Sửa', delete: 'Xoá' }}
              />
            ),
          },
        ]}
        searchText={(row) => [row.description, cashLabel(row.category), row.partnerName, row.createdByName]}
        empty="Kỳ này chưa ghi khoản nào. Bấm Ghi thu chi để thêm."
      />
    </OverviewCard>
  )
}
