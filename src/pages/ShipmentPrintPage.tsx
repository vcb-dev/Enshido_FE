import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Alert, Box, Button, GlobalStyles, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material'
import PrintIcon from '@mui/icons-material/Print'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { getShipmentApi, markShipmentPrintedApi, type ShipmentDetail } from '../api/finishedGoods'
import { formatMoney } from '../api/inventory'
import { PrintSheetSkeleton } from '../components/ui'
import { formatGram } from '../finishedGoods/invoice'
import { moneyInWords } from '../finishedGoods/moneyWords'
import { REQUEST_TYPE_META } from '../orders/catalog'
import { mergeShipmentLines } from '../finishedGoods/shipmentGroups'

type Paper = 'A5' | 'A4'

const PAPER_WIDTH: Record<Paper, string> = { A5: '210mm', A4: '297mm' }

/**
 * Phiếu xuất kho thành phẩm in theo mẫu 01-TT, giữ các cột tiền của hoá đơn xưởng. Chỉ in khi mọi
 * dòng đã đủ TL, đơn giá NL, tiền công, tiền đá (`printable`; chi phí khác không bắt buộc).
 */
export function ShipmentPrintPage() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [paper, setPaper] = useState<Paper>('A4')
  const autoPrinted = useRef(false)

  const detail = useQuery({ queryKey: ['shipment', code], queryFn: () => getShipmentApi(code), staleTime: 0 })

  async function print() {
    window.print()
    try {
      const { lastPrintedAt } = await markShipmentPrintedApi(code)
      queryClient.setQueryData<ShipmentDetail>(['shipment', code], (prev) => (prev ? { ...prev, lastPrintedAt } : prev))
    } catch {
      /* in giấy vẫn xong; lần in chỉ không được ghi nhận */
    }
  }

  useEffect(() => {
    if (!detail.data?.printable || autoPrinted.current) return
    autoPrinted.current = true
    void print()
  }, [detail.data])

  if (detail.isLoading) return <PrintSheetSkeleton />
  if (!detail.data) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="error">{detail.error instanceof Error ? detail.error.message : 'Không tải được phiếu xuất'}</Alert>
      </Box>
    )
  }

  if (!detail.data.printable) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => navigate(`/finished-goods/shipments/${code}`)}>
              Về phiếu
            </Button>
          }
        >
          Phiếu {detail.data.code} chưa in được — nhập đủ TL, đơn giá NL, tiền công, tiền đá cho mọi dòng.
        </Alert>
      </Box>
    )
  }

  return (
    <Box className="sheet-screen" sx={{ height: '100dvh', overflow: 'auto', bgcolor: '#e5e8eb', px: 2, pb: 3 }}>
      <GlobalStyles
        styles={{
          '@page': { size: `${paper} landscape`, margin: '6mm' },
          '@media print': {
            'html, body, #root': { height: 'auto !important', overflow: 'visible !important', background: '#fff !important' },
            '.sheet-toolbar': { display: 'none !important' },
            '.sheet-screen': { padding: '0 !important', background: '#fff !important', height: 'auto !important', overflow: 'visible !important' },
            '.sheet': { boxShadow: 'none !important', margin: '0 !important', width: 'auto !important', padding: '0 !important' },
          },
        }}
      />
      <Stack
        className="sheet-toolbar"
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ py: 1.5, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}
      >
        <Button variant="contained" startIcon={<PrintIcon />} onClick={() => void print()}>
          In phiếu
        </Button>
        <ToggleButtonGroup size="small" exclusive value={paper} onChange={(_, value: Paper | null) => value && setPaper(value)}>
          <ToggleButton value="A5">A5 ngang</ToggleButton>
          <ToggleButton value="A4">A4 ngang</ToggleButton>
        </ToggleButtonGroup>
        <Button
          onClick={() => {
            window.close()
            setTimeout(() => navigate(`/finished-goods/shipments/${code}`), 150)
          }}
        >
          Đóng
        </Button>
      </Stack>

      <Box
        className="sheet"
        sx={{
          width: PAPER_WIDTH[paper],
          maxWidth: '100%',
          mx: 'auto',
          p: '6mm',
          bgcolor: '#fff',
          color: '#000',
          boxShadow: '0 1px 6px rgba(0,0,0,.2)',
          fontFamily: '"Times New Roman", Times, serif',
          fontSize: paper === 'A5' ? '7.5pt' : '10pt',
          lineHeight: 1.25,
          '& table': { width: '100%', borderCollapse: 'collapse' },
          '& th, & td': { border: '0.6pt solid #000', padding: '0.8mm 1mm', verticalAlign: 'middle', textAlign: 'center' },
          '& th': { background: '#f2f2f2', fontWeight: 700 },
          '& .sum td': { background: '#f2f2f2', fontWeight: 700 },
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        <ShipmentSheet shipment={detail.data} />
      </Box>
    </Box>
  )
}

const right: CSSProperties = { textAlign: 'right', whiteSpace: 'nowrap' }

/** Thông tin công ty in trên đầu phiếu xuất kho (mẫu 01-TT). */
const COMPANY = {
  name: 'CÔNG TY TNHH THỦ CÔNG MỸ NGHỆ ENSHIDO',
  taxCode: '0111483680',
  address: 'Tầng 5, số 39 đường Cầu Diễn, Phường Xuân Phương, Thành phố Hà Nội, Việt Nam',
  phone: '0945876662',
  email: 'Enshido.com@gmail.com',
}

function dateLine(ymd: string) {
  const [year, month, day] = ymd.split('-')
  return `Ngày ${day} tháng ${month} năm ${year}`
}

function ShipmentSheet({ shipment }: { shipment: ShipmentDetail }) {
  const reason = shipment.autoIssued ? shipment.note || 'Chuyển nội bộ' : 'Xuất bán'
  const signers = [
    { title: 'Người lập phiếu', hint: '(Ký, họ tên)', name: '' },
    { title: 'Người nhận hàng', hint: '(Ký, họ tên)', name: shipment.receiverName ?? '' },
    { title: 'Thủ kho', hint: '(Ký, họ tên)', name: '' },
    { title: 'Kế toán trưởng', hint: '(Ký, họ tên)', name: '' },
  ]
  return (
    <>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: '6mm', mb: '3mm' }}>
        <Box sx={{ lineHeight: 1.35 }}>
          <div style={{ fontWeight: 700 }}>{COMPANY.name}</div>
          <div>MST: {COMPANY.taxCode}</div>
          <div>Địa chỉ: {COMPANY.address}</div>
          <div>
            SĐT: {COMPANY.phone} · Email: {COMPANY.email}
          </div>
        </Box>
        <Box sx={{ textAlign: 'center', flex: '0 0 auto', maxWidth: '42%' }}>
          <div style={{ fontWeight: 700 }}>Mẫu số 01-TT</div>
          <i>
            (Ban hành theo Thông tư 133/2016/TT-BTC
            <br />
            ngày 26/08/2016 của Bộ Tài Chính)
          </i>
        </Box>
      </Box>

      <Box sx={{ position: 'relative', textAlign: 'center', mb: '3mm' }}>
        <Box sx={{ fontWeight: 700, fontSize: '1.7em', letterSpacing: '.02em' }}>PHIẾU XUẤT KHO</Box>
        <i>{dateLine(shipment.shippedAt)}</i>
        <Box sx={{ position: 'absolute', right: 0, bottom: 0 }}>
          Số: <b>{shipment.code}</b>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: '6mm', rowGap: '0.8mm', mb: '2.5mm' }}>
        <div>
          Khách hàng: <b>{shipment.customerName}</b>
        </div>
        <div>
          Họ và tên người nhận hàng: <b>{shipment.receiverName || '……………………'}</b>
        </div>
        <div>Lý do xuất kho: {reason}</div>
        <div>Hình thức thanh toán: {shipment.paymentMethod || '……………………'}</div>
        <div>Xuất tại kho: Kho thành phẩm</div>
        <div>Địa điểm: {COMPANY.address}</div>
        {shipment.note && !shipment.autoIssued ? <div style={{ gridColumn: '1 / -1' }}>Ghi chú: {shipment.note}</div> : null}
      </Box>

      <table>
        <thead>
          <tr>
            <th style={{ width: '3.5%' }}>STT</th>
            <th style={{ width: '7%' }}>Mã đơn hàng</th>
            <th>Tên sản phẩm - Mã đặt hàng</th>
            <th style={{ width: '7%' }}>Mã của khách</th>
            <th style={{ width: '7%' }}>Loại đơn hàng</th>
            <th style={{ width: '5%' }}>Số lượng</th>
            <th style={{ width: '6%' }}>Loại vàng/ bạc</th>
            <th style={{ width: '6.5%' }}>Trọng lượng (g)</th>
            <th style={{ width: '7.5%' }}>Đơn giá NL</th>
            <th style={{ width: '8%' }}>Tiền công</th>
            <th style={{ width: '8%' }}>Tiền đá</th>
            <th style={{ width: '7.5%' }}>Chi phí khác</th>
            <th style={{ width: '9%' }}>Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {/* Gộp dòng các lệnh cùng đơn hàng (lô SX SLL, lệnh bù) thành một dòng mỗi đơn hàng. */}
          {mergeShipmentLines(shipment.lines).map((line, index) => (
            <tr key={line.id}>
              <td>{index + 1}</td>
              <td>{line.intakeCode ?? '—'}</td>
              <td style={{ textAlign: 'left' }}>
                {line.description}
                {line.sizeLabel ? ` ${line.sizeLabel}` : ''}
              </td>
              <td>{line.customerCode ?? ''}</td>
              <td>{REQUEST_TYPE_META[line.requestType]?.label ?? ''}</td>
              <td>{line.qty}</td>
              <td>{line.mainMaterial ?? ''}</td>
              <td>{formatGram(line.weightGram)}</td>
              <td style={right}>{formatMoney(line.materialUnitPrice ?? '0')}</td>
              <td style={right}>{formatMoney(line.laborAmount ?? '0')}</td>
              <td style={right}>{formatMoney(line.stoneAmount ?? '0')}</td>
              <td style={right}>{formatMoney(line.otherAmount ?? '0')}</td>
              <td style={right}>{formatMoney(line.amount)}</td>
            </tr>
          ))}
          <tr className="sum">
            <td colSpan={5}>Cộng</td>
            <td>{shipment.totals.qty}</td>
            <td colSpan={6} />
            <td style={right}>{formatMoney(shipment.totals.amount)}</td>
          </tr>
        </tbody>
      </table>

      <Box sx={{ mt: '2mm' }}>
        Tổng số tiền (<i>Viết bằng chữ</i>): <i>{moneyInWords(shipment.totals.amount)}</i>
      </Box>

      <Box sx={{ textAlign: 'right', fontStyle: 'italic', mt: '2mm', pr: '4mm' }}>{dateLine(shipment.shippedAt)}</Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          textAlign: 'center',
          mt: '1.5mm',
          breakInside: 'avoid',
        }}
      >
        {signers.map((signer) => (
          <Box key={signer.title} sx={{ display: 'flex', flexDirection: 'column', minHeight: '28mm' }}>
            <b>{signer.title}</b>
            <i>{signer.hint}</i>
            <Box sx={{ mt: 'auto' }}>{signer.name}</Box>
          </Box>
        ))}
      </Box>
    </>
  )
}
