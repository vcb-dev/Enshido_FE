import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import type { IntakeOrder } from '../api/intakeOrders'
import { formatQty } from '../api/inventory'
import { formatIntakeGram, formatStone3d } from './intakeDisplay'
import { intakeShowsWaxQty, intakeWaxEnteredQty } from './intakeActions'
import { intakeCastingTreeImages, intakeDetailImages, intakeProductOnlyImages } from './intakeImages'
import { IntakeImageThumbs } from './IntakeImageThumbs'
import { IntakeOrderStatusChips } from './IntakeStatusChip'
import { RequestTypeChip } from '../orders/OrderChips'
import { formatDate, formatDateTime } from '../orders/catalog'
import { Model3dVariantsList } from './Model3dVariantsList'
import { FilingPointsValue } from './FilingPointsValue'

type IntakeOrderDetailDialogProps = {
  order: IntakeOrder | null
  onClose: () => void
  /** Khách VCB không vào được lệnh sản xuất — ẩn nút chuyển sang phiếu SX. */
  showProductionLink?: boolean
}

export function IntakeOrderDetailDialog({
  order,
  onClose,
  showProductionLink = true,
}: IntakeOrderDetailDialogProps) {
  const waxWeight = order ? formatIntakeGram(order.productWeightGram) : null
  const treeWeight = order ? formatIntakeGram(order.castingTreeWeightGram) : null
  const checkedWeight = order ? formatIntakeGram(order.waxCheckedWeightGram) : null
  const stone3d = order ? formatStone3d(order) : null
  const stoneLine = !stone3d ? '' : stone3d === 'Không có đá' ? 'Không có đá — bỏ khâu Vào đá' : stone3d
  // Thông số in phiếu — ô nào trống thì không hiện.
  const specs = (
    [
      ['Size', order?.sizeLabel],
      ['Kích thước', order?.size],
      ['Màu xi', order?.platingColor],
      ['Loại đá', order?.stoneTypes?.join(', ')],
      ['Nội dung khắc laser', order?.laserEngraving],
    ] as Array<[string, string | null | undefined]>
  ).filter((spec): spec is [string, string] => Boolean(spec[1]?.trim()))
  const detailImages = order ? intakeDetailImages(order.images) : []
  const waxImages = order ? intakeProductOnlyImages(order.images) : []
  const treeImages = order ? intakeCastingTreeImages(order.images) : []
  const hasWaxSpecs = Boolean(
    waxWeight ||
      checkedWeight ||
      stoneLine ||
      order?.hasMold === true ||
      order?.hasMold === false,
  )
  const hasStages = Boolean(detailImages.length || hasWaxSpecs || waxImages.length || treeWeight || treeImages.length)

  return (
    <Dialog open={Boolean(order)} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Chi tiết đơn — {order?.code ?? ''}{order?.reworkOfOrderId ? ` · Lệnh bù ${order.sxCode}` : ''}</DialogTitle>
      <DialogContent>
        {order ? (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Stack spacing={0.75}>
              <Typography variant="body2">
                <strong>Tên SP:</strong> {order.productName?.trim() || '—'}
              </Typography>
              <Typography variant="body2">
                <strong>Khách hàng:</strong> {order.customerName?.trim() || '—'}
                {order.customerCode?.trim() ? ` · Mã của khách ${order.customerCode.trim()}` : null}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <IntakeOrderStatusChips order={order} />
                <RequestTypeChip type={order.requestType} />
                <Typography variant="body2" color="text.secondary">
                  SL {order.qty}
                </Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                Ngày tạo {formatDate(order.createdDate ?? order.createdAt)}
                {order.dueDate ? ` · Trả ${formatDate(order.dueDate)}` : null}
              </Typography>
              {specs.map(([label, value]) => (
                <Typography key={label} variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  <strong>{label}:</strong> {value}
                </Typography>
              ))}
              {order.description?.trim() ? (
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                  <strong>Yêu cầu khác:</strong> {order.description}
                </Typography>
              ) : null}
              {/* Tài khoản khách không nhận điểm; đơn chờ duyệt nhập điểm ngay ở hộp duyệt. */}
              {order.filingPoints !== undefined && order.status !== 'PENDING_APPROVAL' && order.status !== 'REJECTED' ? (
                <Typography variant="body2" component="div">
                  <strong>Điểm khâu Nguội (1 sp):</strong>{' '}
                  <FilingPointsValue orderId={order.id} orderCode={order.code} points={order.filingPoints} />
                </Typography>
              ) : null}
              <Model3dVariantsList variants={order.model3dVariants} model3dUrl={order.model3dUrl} />
            </Stack>

            {order.status === 'REJECTED' ? (
              <Alert severity="error" sx={{ py: 0.25 }}>
                <Typography variant="body2">
                  <strong>Lý do từ chối:</strong> {order.rejectReason?.trim() || 'Không ghi lý do'}
                </Typography>
                {order.rejectedByName || order.rejectedAt ? (
                  <Typography variant="caption" color="text.secondary">
                    {[order.rejectedByName, order.rejectedAt ? formatDateTime(order.rejectedAt) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </Typography>
                ) : null}
              </Alert>
            ) : null}

            {showProductionLink && order.productionOrderCode ? (
              <Button
                component={RouterLink}
                to={`/orders/${order.productionOrderCode}`}
                variant="contained"
                onClick={onClose}
                sx={{ alignSelf: 'flex-start' }}
              >
                Xem chi tiết phiếu sản xuất
              </Button>
            ) : null}

            <Divider />

            {detailImages.length ? (
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Chờ duyệt — ảnh chi tiết
                </Typography>
                <IntakeImageThumbs label="Ảnh chi tiết" images={detailImages} />
              </Stack>
            ) : null}

            {hasWaxSpecs || waxImages.length ? (
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Số liệu sáp / sản phẩm
                </Typography>
                {order.hasMold === true ? (
                  <Typography variant="body2">
                    <strong>Khuôn:</strong> Đã có khuôn
                  </Typography>
                ) : order.hasMold === false ? (
                  <Typography variant="body2">
                    <strong>Khuôn:</strong> Cần vẽ 3D in resin
                  </Typography>
                ) : null}
                {order && intakeShowsWaxQty(order) ? (
                  <Typography variant="body2">
                    <strong>Số lượng:</strong> {formatQty(String(intakeWaxEnteredQty(order)))}
                  </Typography>
                ) : null}
                {waxWeight ? (
                  <Typography variant="body2">
                    <strong>Trọng lượng sáp:</strong> {waxWeight}
                  </Typography>
                ) : null}
                {stoneLine ? (
                  <Typography variant="body2">
                    <strong>Đá theo 3D:</strong> {stoneLine}
                  </Typography>
                ) : null}
                {checkedWeight ? (
                  <Typography variant="body2">
                    <strong>TL thủ kho cân kiểm:</strong> {checkedWeight}
                    {order.waxCheckedByName ? ` · ${order.waxCheckedByName}` : null}
                  </Typography>
                ) : null}
                {waxImages.length ? <IntakeImageThumbs label="Số liệu sáp / sản phẩm" images={waxImages} /> : null}
              </Stack>
            ) : null}

            {treeWeight || treeImages.length ? (
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Cấy cây thông
                </Typography>
                {treeWeight ? (
                  <Typography variant="body2">
                    <strong>Trọng lượng cây thông:</strong> {treeWeight}
                  </Typography>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    Chưa có số liệu.
                  </Typography>
                )}
                {treeImages.length ? <IntakeImageThumbs label="Cấy cây thông" images={treeImages} /> : null}
              </Stack>
            ) : null}

            {!hasStages ? (
              <Typography variant="body2" color="text.secondary">
                Chưa có số liệu hay ảnh công đoạn.
              </Typography>
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
