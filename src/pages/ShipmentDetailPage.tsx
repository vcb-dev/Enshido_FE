import { useState, type ReactNode } from 'react'
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material'
import PrintIcon from '@mui/icons-material/Print'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../auth/AuthContext'
import { can, Permission } from '../auth/permissions'
import {
  approveShipmentApi,
  deleteShipmentApi,
  getFinishedGoodsLookupsApi,
  getFinishedGoodsStockApi,
  getShipmentApi,
  updateShipmentApi,
  type ShipmentPayload,
} from '../api/finishedGoods'
import { formatMoney, formatStockedDate } from '../api/inventory'
import { ImageLightbox, ZoomThumb, type LightboxImage } from '../components/ImageLightbox'
import { PageHeader, ShipmentDetailSkeleton } from '../components/ui'
import { formatGram } from '../finishedGoods/invoice'
import { ShipmentFormDialog } from '../finishedGoods/ShipmentFormDialog'
import { formatDateTime } from '../orders/catalog'
import { ConfirmDeleteDialog } from '../warehouses/ConfirmDeleteDialog'
import { mergeShipmentLines } from '../finishedGoods/shipmentGroups'

const NUM = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const

export function ShipmentDetailPage() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isAdmin = user?.roleCode === 'ADMIN' || Boolean(user?.extraRoles?.includes('ADMIN'))
  const isKeeper = can(user, Permission.WAREHOUSE_KEEPER)
  const isAccountant = can(user, Permission.ACCOUNTING_APPROVE)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)

  const detail = useQuery({ queryKey: ['shipment', code], queryFn: () => getShipmentApi(code), staleTime: 60_000 })
  const stock = useQuery({
    queryKey: ['finished-goods-stock'],
    queryFn: () => getFinishedGoodsStockApi(),
    enabled: editing,
    staleTime: 60_000,
  })
  const lookups = useQuery({
    queryKey: ['finished-goods-lookups'],
    queryFn: getFinishedGoodsLookupsApi,
    enabled: editing,
    staleTime: 5 * 60_000,
  })

  const refreshRelated = () =>
    Promise.all(
      [['finished-goods-stock'], ['finished-goods-shipments'], ['production-orders'], ['production-order']].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    )

  const update = useMutation({
    mutationFn: (payload: ShipmentPayload) => updateShipmentApi(code, payload),
    onSuccess: async (shipment) => {
      queryClient.setQueryData(['shipment', code], shipment)
      toast.success('Đã lưu phiếu xuất')
      setEditing(false)
      await refreshRelated()
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const approve = useMutation({
    mutationFn: () => approveShipmentApi(code),
    onSuccess: async (shipment) => {
      queryClient.setQueryData(['shipment', code], shipment)
      toast.success(`Đã xác nhận phiếu ${code}`)
      await refreshRelated()
    },
    onError: (error: Error) => toast.error(error.message),
  })
  const remove = useMutation({
    mutationFn: () => deleteShipmentApi(code),
    onSuccess: async () => {
      toast.success(`Đã xóa phiếu ${code}`)
      await refreshRelated()
      navigate('/warehouses/thanh-pham/outbound', { replace: true })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  if (detail.isLoading) return <ShipmentDetailSkeleton />
  if (!detail.data) {
    return (
      <Alert severity="error">
        {detail.error instanceof Error ? detail.error.message : 'Không tải được phiếu xuất hàng'}
      </Alert>
    )
  }

  const shipment = detail.data
  // Ảnh các dòng có ảnh, lướt qua lại trong một hộp xem ảnh; chú thích theo mã đơn.
  const lineImages: LightboxImage[] = shipment.lines.flatMap((line) =>
    line.imageUrl ? [{ id: line.id, url: line.imageUrl, caption: `${line.orderCode} · ${line.description}` }] : [],
  )
  const margin = Number(shipment.totals.amount) - Number(shipment.totals.costAmount)
  const stale = shipment.lastPrintedAt != null && shipment.dataChangedAt > shipment.lastPrintedAt
  const canEdit = isKeeper && !shipment.autoIssued && shipment.approvedAt == null

  return (
    <Stack spacing={1.5} sx={{ pb: 3 }}>
      <PageHeader
        title={`Phiếu xuất ${shipment.code}`}
        subtitle={`Lập bởi ${shipment.createdByName} · ${formatDateTime(shipment.createdAt)}`}
        breadcrumbs={
          <Breadcrumbs>
            <Link component={RouterLink} to="/warehouses/thanh-pham/outbound" underline="hover" color="inherit">
              Kho thành phẩm
            </Link>
            <Typography color="text.primary">{shipment.code}</Typography>
          </Breadcrumbs>
        }
        actions={
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {shipment.pendingApproval && isAccountant ? (
              <Tooltip title={shipment.printable ? '' : 'Thủ kho nhập đủ các khoản rồi mới xác nhận được'}>
                <span>
                  <Button
                    variant="contained"
                    color="success"
                    loading={approve.isPending}
                    disabled={!shipment.printable}
                    onClick={() => approve.mutate()}
                  >
                    Kế toán xác nhận
                  </Button>
                </span>
              </Tooltip>
            ) : null}
            {canEdit ? (
              <Button variant="outlined" onClick={() => setEditing(true)}>
                Sửa phiếu
              </Button>
            ) : null}
            <Tooltip title={shipment.printable ? '' : 'Nhập đủ TL, đơn giá NL, tiền công, tiền đá để in'}>
              <span>
                <Button
                  variant="contained"
                  startIcon={<PrintIcon fontSize="small" />}
                  component={RouterLink}
                  to={`/finished-goods/shipments/${shipment.code}/print`}
                  target="_blank"
                  disabled={!shipment.printable}
                >
                  In phiếu
                </Button>
              </span>
            </Tooltip>
            {isAdmin ? (
              <Button color="error" onClick={() => setDeleting(true)}>
                Xóa phiếu
              </Button>
            ) : null}
          </Stack>
        }
      />

      {shipment.pendingApproval ? (
        <Alert severity="warning">
          Phiếu chờ kế toán xác nhận — hàng đã ra khỏi kho thành phẩm nhưng đơn chưa tính Đã giao.
        </Alert>
      ) : shipment.approvedAt ? (
        <Alert severity="success">
          Kế toán {shipment.approvedByName ?? ''} đã xác nhận lúc {formatDateTime(shipment.approvedAt)}.
        </Alert>
      ) : null}

      {!shipment.printable ? (
        <Alert
          severity="info"
          action={
            canEdit ? (
              <Button color="inherit" size="small" onClick={() => setEditing(true)}>
                Nhập
              </Button>
            ) : undefined
          }
        >
          Phiếu chưa in được — còn dòng thiếu TL, đơn giá NL, tiền công hoặc tiền đá (khoản không có thì nhập 0).
        </Alert>
      ) : null}

      {stale ? (
        <Alert severity="warning">Phiếu đã sửa sau lần in gần nhất ({formatDateTime(shipment.lastPrintedAt)}) — nên in lại.</Alert>
      ) : null}

      <Paper sx={{ p: { xs: 1.5, md: 2 } }}>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5, minmax(0, 1fr))' } }}>
          <Field label="Ngày xuất" value={formatStockedDate(shipment.shippedAt)} />
          <Field label="Khách hàng" value={shipment.customerName} />
          <Field label="Người nhận hàng" value={shipment.receiverName} />
          <Field label="Hình thức thanh toán" value={shipment.paymentMethod} />
          <Field label="Ghi chú" value={shipment.note} />
        </Box>
      </Paper>

      <Paper sx={{ p: { xs: 1.5, md: 2 } }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1100, '& td, & th': { px: 1 } }}>
            <TableHead>
              <TableRow>
                <TableCell>Mã đơn hàng</TableCell>
                <TableCell>Sản phẩm</TableCell>
                <TableCell sx={NUM}>SL</TableCell>
                <TableCell sx={NUM}>TL (g)</TableCell>
                <TableCell sx={NUM}>Đơn giá NL</TableCell>
                <TableCell sx={NUM}>Tiền công</TableCell>
                <TableCell sx={NUM}>Tiền đá</TableCell>
                <TableCell sx={NUM}>Chi phí khác</TableCell>
                <TableCell sx={NUM}>Thành tiền</TableCell>
                <TableCell sx={NUM}>Giá vốn</TableCell>
                <TableCell>Ghi chú</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {/* Một dòng mỗi đơn hàng: gộp đơn gốc, lô SX SLL, lệnh bù (giống phiếu in). */}
              {mergeShipmentLines(shipment.lines).map((line) => (
                <TableRow key={line.id}>
                  <TableCell>
                    {line.intakeCode ? (
                      <Link component={RouterLink} to={`/orders/${line.orderCode}`} sx={{ fontWeight: 700 }}>
                        {line.intakeCode}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      {line.imageUrl ? (
                        <ZoomThumb
                          url={line.imageUrl}
                          size={36}
                          label={`Xem ảnh lớn ${line.orderCode}`}
                          onClick={() => setViewing(lineImages.findIndex((image) => image.id === line.id))}
                          sx={{ borderRadius: 0.5 }}
                        />
                      ) : null}
                      <Box>
                        <Typography variant="body2">{line.description}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[
                            line.sizeLabel && `Size ${line.sizeLabel}`,
                            line.mainMaterial,
                            line.orderCodes.length > 1 ? `gồm lệnh ${line.orderCodes.join(', ')}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell sx={NUM}>{line.qty}</TableCell>
                  <TableCell sx={NUM}>{formatGram(line.weightGram)}</TableCell>
                  <TableCell sx={NUM}>{moneyOrDash(line.materialUnitPrice)}</TableCell>
                  <TableCell sx={NUM}>{moneyOrDash(line.laborAmount)}</TableCell>
                  <TableCell sx={NUM}>{moneyOrDash(line.stoneAmount)}</TableCell>
                  <TableCell sx={NUM}>{moneyOrDash(line.otherAmount)}</TableCell>
                  <TableCell sx={{ ...NUM, fontWeight: 700 }}>{formatMoney(line.amount)}</TableCell>
                  <TableCell sx={NUM}>{formatMoney(line.costAmount)}</TableCell>
                  <TableCell>{line.note ?? '—'}</TableCell>
                </TableRow>
              ))}
              <TableRow sx={{ '& td': { fontWeight: 700, bgcolor: '#f8f3eb' } }}>
                <TableCell colSpan={2}>Cộng</TableCell>
                <TableCell sx={NUM}>{shipment.totals.qty}</TableCell>
                <TableCell colSpan={5} />
                <TableCell sx={NUM}>{formatMoney(shipment.totals.amount)}</TableCell>
                <TableCell sx={NUM}>{formatMoney(shipment.totals.costAmount)}</TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        <Typography variant="body2" sx={{ mt: 1.25 }}>
          Chênh lệch thành tiền − chi phí: <b>{formatMoney(String(Math.round(margin)))}</b>
          <Typography component="span" variant="caption" color="text.secondary">
            {' '}
            (chi phí chụp theo giá vốn lúc lập / sửa phiếu)
          </Typography>
        </Typography>
      </Paper>

      <ImageLightbox
        images={lineImages}
        index={viewing}
        title="Ảnh sản phẩm"
        onIndexChange={setViewing}
        onClose={() => setViewing(null)}
      />
      <ShipmentFormDialog
        open={editing}
        shipment={shipment}
        stock={stock.data?.items ?? []}
        paymentMethods={lookups.data?.paymentMethods ?? []}
        saving={update.isPending}
        onClose={() => setEditing(false)}
        onSave={(payload) => update.mutate(payload)}
      />
      <ConfirmDeleteDialog
        open={deleting}
        title="Xóa phiếu xuất hàng"
        description={`Xóa phiếu ${shipment.code}? Hàng trả lại kho thành phẩm, "Đã trả" và trạng thái các đơn được tính lại.`}
        deleting={remove.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate()}
      />
    </Stack>
  )
}

function moneyOrDash(value: string | null) {
  return value == null ? '—' : formatMoney(value)
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ overflowWrap: 'anywhere' }}>
        {value == null || value === '' ? '—' : value}
      </Typography>
    </Box>
  )
}
