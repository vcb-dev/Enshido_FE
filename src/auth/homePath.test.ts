import { describe, expect, it } from 'vitest'
import { canAccessPath, homePathForUser } from './homePath'
import { isWorkerOnly, Permission, type PermissionUser } from './permissions'

const admin: PermissionUser = { roleCode: 'ADMIN' }
const worker: PermissionUser = {
  roleCode: 'WORKER',
  permissions: [Permission.PRODUCTION_WORKER],
}
const staff: PermissionUser = {
  roleCode: 'USER',
  permissions: [Permission.SCREEN_DASHBOARD, Permission.SCREEN_WAREHOUSE_NVL_CHINH],
}
const stockKeeper: PermissionUser = {
  roleCode: 'USER',
  permissions: [Permission.SCREEN_WAREHOUSE_THANH_PHAM],
}

describe('isWorkerOnly — khớp với bản ở backend', () => {
  it('đúng với tài khoản chỉ làm thợ', () => {
    expect(isWorkerOnly(worker)).toBe(true)
  })

  it('sai với nhân viên, admin và khi chưa đăng nhập', () => {
    expect(isWorkerOnly(staff)).toBe(false)
    expect(isWorkerOnly(admin)).toBe(false)
    expect(isWorkerOnly(null)).toBe(false)
    expect(isWorkerOnly(undefined)).toBe(false)
  })

  it('thợ kiêm admin thì KHÔNG bị chặn', () => {
    expect(isWorkerOnly({ roleCode: 'WORKER', extraRoles: ['ADMIN'] })).toBe(false)
  })
})

describe('canAccessPath — thợ không có màn quản lý đơn', () => {
  it('chặn danh sách đơn với thợ sản xuất', () => {
    expect(canAccessPath(worker, '/orders')).toBe(false)
    expect(canAccessPath(admin, '/orders')).toBe(true)
    expect(canAccessPath(staff, '/orders')).toBe(true)
  })

  it('cho thợ 3D vào Lệnh sản xuất', () => {
    const worker3d: PermissionUser = {
      roleCode: 'WORKER',
      permissions: [Permission.PRODUCTION_MODEL3D],
    }
    expect(canAccessPath(worker3d, '/orders')).toBe(true)
    expect(canAccessPath(worker3d, '/my-tickets')).toBe(false)
  })

  it('cho thợ sáp vào Cấy cây thông, không vào Phiếu khâu', () => {
    const workerWax: PermissionUser = {
      roleCode: 'WORKER',
      permissions: [Permission.PRODUCTION_WAX, Permission.SCREEN_WAX_TREE],
    }
    expect(canAccessPath(workerWax, '/wax-tree')).toBe(true)
    expect(canAccessPath(workerWax, '/my-tickets')).toBe(false)
    expect(canAccessPath(worker, '/wax-tree')).toBe(false)
  })

  it('vẫn cho mở /orders/:code — rơi vào trang tham khảo chỉ-đọc', () => {
    // QR trên phiếu mẹ đã in trỏ vào đây, chặn cứng là thợ quét ra trang trắng.
    expect(canAccessPath(worker, '/orders/A012')).toBe(true)
  })

  it('thủ kho mở được Yêu cầu xuất NVL từ thông báo, không bị đẩy về Tổng quan', () => {
    const keeper: PermissionUser = { roleCode: 'USER', permissions: [Permission.WAREHOUSE_KEEPER] }
    expect(canAccessPath(keeper, '/material-requests')).toBe(true)
    expect(canAccessPath(admin, '/material-requests')).toBe(true)
    expect(canAccessPath(worker, '/material-requests')).toBe(false)
  })

  it('chặn trang in', () => {
    expect(canAccessPath(worker, '/orders/A012/print')).toBe(false)
    expect(canAccessPath(admin, '/orders/A012/print')).toBe(true)
  })

  // Kho thành phẩm giờ là một kho — mở theo quyền kho, thợ vẫn bị chặn.
  it('chặn kho thành phẩm', () => {
    expect(canAccessPath(worker, '/finished-goods')).toBe(false)
    expect(canAccessPath(staff, '/finished-goods')).toBe(false)
    expect(canAccessPath(stockKeeper, '/finished-goods')).toBe(true)
    expect(canAccessPath(admin, '/finished-goods')).toBe(true)
  })

  it('cho mở phiếu con và màn Phiếu của tôi', () => {
    expect(canAccessPath(worker, '/tickets/A012-1')).toBe(true)
    expect(canAccessPath(worker, '/my-tickets')).toBe(true)
  })

  it('nhân viên không có quyền Thợ thì không vào Phiếu của tôi', () => {
    expect(canAccessPath(staff, '/my-tickets')).toBe(false)
  })

  it('chặn màn Nhân sự và Cấu hình với thợ', () => {
    expect(canAccessPath(worker, '/users')).toBe(false)
    expect(canAccessPath(worker, '/settings/locations')).toBe(false)
  })

  it('bỏ qua query và dấu / thừa ở cuối', () => {
    expect(canAccessPath(worker, '/orders?tab=production')).toBe(false)
    expect(canAccessPath(worker, '/orders/')).toBe(false)
    expect(canAccessPath(worker, '/my-tickets?x=1')).toBe(true)
  })
})

describe('homePathForUser', () => {
  it('thợ vào thẳng phần việc của mình', () => {
    expect(homePathForUser(worker)).toBe('/my-tickets')
  })

  it('thợ được tick thêm màn hình khác vẫn vào Phiếu của tôi', () => {
    const kiemNhiem: PermissionUser = {
      roleCode: 'WORKER',
      permissions: [Permission.PRODUCTION_WORKER, Permission.SCREEN_DASHBOARD],
    }
    expect(homePathForUser(kiemNhiem)).toBe('/my-tickets')
  })

  it('admin và nhân viên có Tổng quan thì vào Tổng quan', () => {
    expect(homePathForUser(admin)).toBe('/')
    expect(homePathForUser(staff)).toBe('/')
  })
})

describe('khách VCB chỉ vào màn Tạo đơn', () => {
  const vcb: PermissionUser = {
    roleCode: 'USER',
    permissions: [Permission.SCREEN_INTAKE_ORDERS, Permission.INTAKE_CREATE, Permission.CUSTOMER],
  }

  it('đăng nhập vào thẳng Tạo đơn', () => {
    expect(homePathForUser(vcb)).toBe('/intake-orders')
  })

  it.each(['/', '/orders', '/orders/A010', '/tickets/A010-1', '/my-tickets', '/casting', '/users'])(
    'không vào được %s',
    (path) => expect(canAccessPath(vcb, path)).toBe(false),
  )

  it('vào được Tạo đơn; admin có mọi mã quyền vẫn không bị coi là khách', () => {
    expect(canAccessPath(vcb, '/intake-orders')).toBe(true)
    expect(canAccessPath({ ...admin, permissions: [Permission.CUSTOMER] }, '/orders')).toBe(true)
  })
  it('có quyền kho sửa chữa thì vào được Hàng sửa chữa, các kho khác vẫn không', () => {
    const withRepairs = { ...vcb, permissions: [...(vcb.permissions ?? []), Permission.SCREEN_WAREHOUSE_SUA_CHUA] }
    expect(canAccessPath(vcb, '/warehouses/sua-chua')).toBe(false)
    expect(canAccessPath(withRepairs, '/warehouses/sua-chua')).toBe(true)
    expect(canAccessPath(withRepairs, '/warehouses')).toBe(false)
    expect(canAccessPath(withRepairs, '/warehouses/nvl-chinh/stock')).toBe(false)
  })
})

describe('canAccessPath — màn Danh mục / Nhà cung cấp', () => {
  const keeper: PermissionUser = { roleCode: 'USER', permissions: [Permission.WAREHOUSE_KEEPER] }

  it('thủ kho vào được để thêm NCC', () => {
    expect(canAccessPath(keeper, '/settings/catalogs')).toBe(true)
    expect(canAccessPath(keeper, '/settings')).toBe(true)
    expect(canAccessPath(keeper, '/settings/locations')).toBe(false)
  })

  it('nhân viên không phải thủ kho, không có ô tích Danh mục thì không vào', () => {
    expect(canAccessPath(staff, '/settings/catalogs')).toBe(false)
    expect(canAccessPath(worker, '/settings/catalogs')).toBe(false)
  })

  it('ô tích màn Danh mục và admin vẫn vào được', () => {
    expect(canAccessPath({ roleCode: 'USER', permissions: [Permission.SCREEN_CATALOGS] }, '/settings/catalogs')).toBe(true)
    expect(canAccessPath(admin, '/settings/catalogs')).toBe(true)
  })
})
