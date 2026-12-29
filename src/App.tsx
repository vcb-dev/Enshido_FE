import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { AppShell } from './components/AppShell'
import { WorkerShell } from './worker/WorkerShell'
import { LoginPage } from './pages/LoginPage'
import { useAuth } from './auth/AuthContext'
import { can, isWorkerOnly, Permission } from './auth/permissions'
import { LegacyRedirect } from './components/LegacyRedirect'
import { PrintSheetSkeleton } from './components/ui'

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const LossReportPage = lazy(() =>
  import('./pages/LossReportPage').then((m) => ({ default: m.LossReportPage })),
)
const AccountingPage = lazy(() =>
  import('./pages/AccountingPage').then((m) => ({ default: m.AccountingPage })),
)
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })))
const WarehousesPage = lazy(() =>
  import('./pages/WarehousesPage').then((m) => ({ default: m.WarehousesPage })),
)
const WarehouseDetailPage = lazy(() =>
  import('./pages/WarehouseDetailPage').then((m) => ({ default: m.WarehouseDetailPage })),
)
const LocationsPage = lazy(() =>
  import('./pages/LocationsPage').then((m) => ({ default: m.LocationsPage })),
)
const CatalogsPage = lazy(() =>
  import('./pages/CatalogsPage').then((m) => ({ default: m.CatalogsPage })),
)
const ProductionOrdersPage = lazy(() =>
  import('./pages/ProductionOrdersPage').then((m) => ({ default: m.ProductionOrdersPage })),
)
const CastingOrdersPage = lazy(() =>
  import('./pages/CastingOrdersPage').then((m) => ({ default: m.CastingOrdersPage })),
)
const IntakeOrdersPage = lazy(() =>
  import('./pages/IntakeOrdersPage').then((m) => ({ default: m.IntakeOrdersPage })),
)
const CastingCutsPage = lazy(() =>
  import('./pages/CastingCutsPage').then((m) => ({ default: m.CastingCutsPage })),
)
const WaxTreePage = lazy(() => import('./pages/WaxTreePage').then((m) => ({ default: m.WaxTreePage })))
const CastingSlipPrintPage = lazy(() =>
  import('./pages/CastingSlipPrintPage').then((m) => ({ default: m.CastingSlipPrintPage })),
)
const ProductionOrderDetailPage = lazy(() =>
  import('./pages/ProductionOrderDetailPage').then((m) => ({ default: m.ProductionOrderDetailPage })),
)
const OrderReferencePage = lazy(() =>
  import('./pages/OrderReferencePage').then((m) => ({ default: m.OrderReferencePage })),
)
const ProductionTicketPrintPage = lazy(() =>
  import('./pages/ProductionTicketPrintPage').then((m) => ({ default: m.ProductionTicketPrintPage })),
)
const ProductionTicketBatchPrintPage = lazy(() =>
  import('./pages/ProductionTicketPrintPage').then((m) => ({ default: m.ProductionTicketBatchPrintPage })),
)
const MyTicketsPage = lazy(() =>
  import('./pages/MyTicketsPage').then((m) => ({ default: m.MyTicketsPage })),
)
const QcTicketsPage = lazy(() =>
  import('./pages/QcTicketsPage').then((m) => ({ default: m.QcTicketsPage })),
)
const MaterialRequestsPage = lazy(() =>
  import('./pages/MaterialRequestsPage').then((m) => ({ default: m.MaterialRequestsPage })),
)
const SubTicketPage = lazy(() =>
  import('./pages/SubTicketPage').then((m) => ({ default: m.SubTicketPage })),
)
const ShipmentDetailPage = lazy(() =>
  import('./pages/ShipmentDetailPage').then((m) => ({ default: m.ShipmentDetailPage })),
)
const ShipmentPrintPage = lazy(() =>
  import('./pages/ShipmentPrintPage').then((m) => ({ default: m.ShipmentPrintPage })),
)
const TvSettingsPage = lazy(() =>
  import('./pages/TvSettingsPage').then((m) => ({ default: m.TvSettingsPage })),
)
const TvDisplayPage = lazy(() =>
  import('./pages/TvDisplayPage').then((m) => ({ default: m.TvDisplayPage })),
)

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* TV trong xưởng: vào bằng link riêng, không có phiên đăng nhập. */}
      <Route
        path="/tv/:token"
        element={
          <Suspense fallback={null}>
            <TvDisplayPage />
          </Suspense>
        }
      />
      {/* Đường dẫn tiếng Việt cũ — QR đã in và bookmark cũ vẫn mở được. */}
      <Route path="/don-hang/*" element={<LegacyRedirect />} />
      <Route path="/kho/*" element={<LegacyRedirect />} />
      <Route path="/cau-hinh/*" element={<LegacyRedirect />} />
      <Route path="/cau-hinh-gia" element={<LegacyRedirect />} />
      <Route element={<ProtectedRoute />}>
        {/* Phiếu in không nằm trong khung app để trang in chỉ còn nội dung phiếu. */}
        <Route
          path="/orders/print-batch"
          element={
            <Suspense fallback={<PrintSheetSkeleton />}>
              <ProductionTicketBatchPrintPage />
            </Suspense>
          }
        />
        <Route
          path="/orders/:code/print"
          element={
            <Suspense fallback={<PrintSheetSkeleton />}>
              <ProductionTicketPrintPage />
            </Suspense>
          }
        />
        <Route
          path="/orders/:code/tickets/print-all"
          element={
            <Suspense fallback={<PrintSheetSkeleton />}>
              <ProductionTicketPrintPage all />
            </Suspense>
          }
        />
        <Route
          path="/orders/:code/tickets/:no/print"
          element={
            <Suspense fallback={<PrintSheetSkeleton />}>
              <ProductionTicketPrintPage />
            </Suspense>
          }
        />
        <Route
          path="/casting/:code/print"
          element={
            <Suspense fallback={<PrintSheetSkeleton />}>
              <CastingSlipPrintPage />
            </Suspense>
          }
        />
        <Route
          path="/finished-goods/shipments/:code/print"
          element={
            <Suspense fallback={<PrintSheetSkeleton />}>
              <ShipmentPrintPage />
            </Suspense>
          }
        />
        <Route element={<ShellRoute />}>
          <Route path="/casting" element={<CastingOrdersPage />} />
          {/* Thợ đúc quét QR trên phiếu đúc giấy → mở thẳng phiếu (bước 8). */}
          <Route path="/casting/:code" element={<CastingOrdersPage />} />
          <Route path="/casting-cuts" element={<CastingCutsPage />} />
          <Route path="/wax-tree" element={<WaxTreePage />} />
          <Route path="/intake-orders" element={<IntakeOrdersPage />} />
          <Route path="/orders" element={<ProductionOrdersPage />} />
          {/* Thợ quét QR phiếu giấy đã in vào đây: bản chỉ-đọc, không phải màn quản lý đơn. */}
          <Route path="/orders/:code" element={<OrderDetailRoute />} />
          <Route path="/my-tickets" element={<MyTicketsPage />} />
          <Route path="/qc-tickets" element={<QcTicketsPage />} />
          <Route path="/material-requests" element={<MaterialRequestsPage />} />
          <Route path="/tickets/:ticketCode" element={<SubTicketPage />} />
          <Route path="/" element={<DashboardPage />} />
          <Route path="/loss-report" element={<LossReportPage />} />
          <Route path="/accounting" element={<AccountingPage />} />
          <Route path="/warehouses" element={<WarehousesPage />} />
          <Route path="/finished-goods" element={<FinishedGoodsRedirect />} />
          <Route path="/finished-goods/shipments/:code" element={<ShipmentDetailPage />} />
          <Route path="/settings" element={<SettingsRedirect />} />
          <Route path="/settings/locations" element={<LocationsPage />} />
          <Route path="/settings/catalogs" element={<CatalogsPage />} />
          <Route path="/settings/tv" element={<TvSettingsPage />} />
          <Route path="/warehouses/:code" element={<WarehouseDetailPage />} />
          <Route path="/warehouses/:code/:bin" element={<WarehouseDetailPage />} />
          <Route path="/warehouses/:code/:bin/:section" element={<WarehouseDetailPage />} />
          <Route path="/users" element={<UsersPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/** Thợ chỉ được xem thông tin tham khảo; người quản lý mở màn đơn đầy đủ. */
/** Tài khoản chỉ làm thợ dùng khung gọn riêng; các tài khoản khác dùng khung có sidebar. */
function ShellRoute() {
  const { user } = useAuth()
  return isWorkerOnly(user) ? <WorkerShell /> : <AppShell />
}

function OrderDetailRoute() {
  const { user } = useAuth()
  return isWorkerOnly(user) ? <OrderReferencePage /> : <ProductionOrderDetailPage />
}

/** `/settings`: vào Vị trí nếu được, không thì Danh mục (thủ kho chỉ có tab Nhà cung cấp). */
function SettingsRedirect() {
  const { user } = useAuth()
  const to = can(user, Permission.SCREEN_LOCATIONS) ? '/settings/locations' : '/settings/catalogs'
  return <Navigate to={to} replace />
}

function FinishedGoodsRedirect() {
  const [params] = useSearchParams()
  const create = params.get('create')
  const tab = params.get('tab')
  if (create || tab === 'shipments') {
    const query = new URLSearchParams()
    if (create) query.set('create', create)
    const suffix = query.toString()
    return <Navigate to={`/warehouses/thanh-pham/outbound${suffix ? `?${suffix}` : ''}`} replace />
  }
  if (tab === 'inbound') return <Navigate to="/warehouses/thanh-pham/inbound" replace />
  return <Navigate to="/warehouses/thanh-pham/stock" replace />
}
