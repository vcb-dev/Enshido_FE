import { useState } from 'react'
import { Button, Link, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { ProductionOverview } from '../api/productionOrders'
import { EmptyNote, fmt, NUM_CELL, OverviewCard, Pill, PLAIN_TABLE_SX } from './overviewShared'

const COLLAPSED = 8

/** Đơn đã qua hạn giao mà chưa xuất đủ, trễ nhất lên đầu. */
export function DebtTable({ debts }: { debts: ProductionOverview['debts'] }) {
  const [open, setOpen] = useState(false)
  const rows = open ? debts.items : debts.items.slice(0, COLLAPSED)
  return (
    <OverviewCard
      title={debts.count ? `Đơn đang nợ (${fmt(debts.count)})` : 'Đơn đang nợ'}
      subtitle="Quá hạn giao, chưa xuất đủ. Khâu là nơi chậm nhất còn giữ hàng"
    >
      {debts.items.length === 0 ? (
        <EmptyNote>Mọi đơn tới hạn đều đã giao đủ.</EmptyNote>
      ) : (
        <>
          <TableContainer>
            <Table size="small" sx={PLAIN_TABLE_SX}>
              <TableHead>
                <TableRow>
                  <TableCell>Đơn</TableCell>
                  <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>Sản phẩm</TableCell>
                  <TableCell>Khâu</TableCell>
                  <TableCell sx={NUM_CELL}>Còn nợ</TableCell>
                  <TableCell sx={NUM_CELL}>Trễ</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((item) => (
                  <TableRow key={item.key} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                      <Link component={RouterLink} to={`/orders/${item.orderCode}`} underline="hover">
                        {item.code}
                      </Link>
                    </TableCell>
                    <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' }, width: '50%' }}>
                      {item.productName}
                    </TableCell>
                    <TableCell>{item.stageLabel}</TableCell>
                    <TableCell sx={NUM_CELL} title={`Đặt ${fmt(item.orderedQty)} sp`}>
                      {fmt(item.owedQty)} sp
                    </TableCell>
                    <TableCell sx={NUM_CELL}>
                      <Pill tone={item.daysLate > debts.lateDays ? 'error' : 'warning'}>
                        {fmt(item.daysLate)} ngày
                      </Pill>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {debts.items.length > COLLAPSED ? (
            <Button onClick={() => setOpen((v) => !v)} aria-expanded={open} sx={{ mt: 1 }}>
              {open ? 'Thu gọn' : `Xem cả ${fmt(debts.items.length)} đơn`}
            </Button>
          ) : null}
        </>
      )}
    </OverviewCard>
  )
}
