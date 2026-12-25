export type WarehouseCode = 'nvl-chinh' | 'btp-cho-vao-da' | 'nvl-tieu-hao' | 'thanh-pham' | 'dung-cu' | 'sua-chua'

export const THANH_PHAM_WAREHOUSE = 'thanh-pham' as const

/** Kho dụng cụ — tab Xuất là xuất cho thợ (theo dõi từng thợ đang giữ + lịch sử phiếu của thợ). */
export const TOOL_WAREHOUSE = 'dung-cu' as const

/** Kho sửa chữa — chỉ một bảng sổ phiếu sửa chữa, không có Tồn / Nhập / Xuất. */
export const REPAIR_WAREHOUSE = 'sua-chua' as const

export type WarehouseSectionCode = 'stock' | 'inbound' | 'outbound' | 'drafts'

export type WarehouseDef = {
  code: WarehouseCode
  name: string
  shortName: string
  description: string
  sections?: boolean
}

export const WAREHOUSE_SECTIONS: Array<{
  code: WarehouseSectionCode
  name: string
  /** Chỉ hiện ở các kho này; bỏ trống = mọi kho có mục. */
  only?: WarehouseCode[]
}> = [
  { code: 'stock', name: 'Tồn' },
  { code: 'inbound', name: 'Nhập' },
  { code: 'outbound', name: 'Xuất' },
  /** Phiếu xuất nháp — đá cấp cho khâu Vào đá, chưa trừ tồn. */
  { code: 'drafts', name: 'Xuất nháp', only: ['nvl-chinh'] },
]

/** Các mục của một kho (Xuất nháp chỉ có ở kho NVL chính). */
export function sectionsOf(warehouse: WarehouseDef) {
  return WAREHOUSE_SECTIONS.filter((s) => !s.only || s.only.includes(warehouse.code))
}

/** Mã mục kho trên URL cũ (/kho/nvl-chinh/ton) → mã hiện tại. */
export const LEGACY_SECTION_CODES: Record<string, WarehouseSectionCode> = {
  ton: 'stock',
  nhap: 'inbound',
  xuat: 'outbound',
}

export const WAREHOUSES: WarehouseDef[] = [
  {
    code: 'nvl-chinh',
    name: 'Kho nguyên vật liệu chính',
    shortName: 'Kho NVL chính',
    description: 'Nhập, xuất và tồn nguyên vật liệu chính.',
    sections: true,
  },
  {
    code: 'btp-cho-vao-da',
    name: 'Kho BTP',
    shortName: 'Kho BTP',
    description: 'Nhập, xuất và tồn bán thành phẩm. Xuất từ kho khác có thể chuyển sang đây.',
    sections: true,
  },
  {
    code: 'nvl-tieu-hao',
    name: 'Kho nguyên vật liệu tiêu hao',
    shortName: 'Kho NVL tiêu hao',
    description: 'Nhập, xuất và tồn vật tư tiêu hao phục vụ sản xuất.',
    sections: true,
  },
  {
    code: 'thanh-pham',
    name: 'Kho thành phẩm',
    shortName: 'Kho thành phẩm',
    description: 'Nhập khi QC nhận lại khâu Ngoại Quan. Xuất hàng cho khách.',
    sections: true,
  },
  {
    code: 'dung-cu',
    name: 'Kho dụng cụ',
    shortName: 'Kho dụng cụ',
    description: 'Sổ tài sản xưởng: thêm tài sản, xuất cho người giữ, theo dõi trạng thái và xác nhận kiểm kê.',
    sections: true,
  },
  {
    code: 'sua-chua',
    name: 'Kho sửa chữa',
    shortName: 'Kho sửa chữa',
    description: 'Sổ phiếu sửa chữa: hàng trước khi nhập kho / trong kho, hàng VPC / VCB.',
  },
]

const CONSUMABLE_TYPE_CODES = ['ccdc', 'nvl-phu']

/// Cột nào hiện trên bảng tồn kho, tuỳ đặc thù từng kho.
export type StockProfile = {
  showSku: boolean
  showLocation: boolean
  showShapeColor: boolean
  showType: boolean
  showBodyMetal: boolean
  showProductKind: boolean
  showBtpCategory: boolean
  /// Màu xi, màu đá, size — thông tin sản phẩm BTP lấy sang Đơn BTP. Ảnh xem ở chi tiết.
  showProductInfo: boolean
  showNvlCategory: boolean
  showStatus: boolean
  /// Size trên bảng Tồn / form nhập NVL (BTP dùng `showProductInfo`).
  showSize: boolean
  /// Trọng lượng (g) trên Tồn / form nhập NVL.
  showWeight: boolean
  /// Nhóm cột "Thực tế" (tồn thực / giữ chỗ / khả dụng / TL tồn) trên bảng Tồn.
  showRealStock: boolean
  /// Cột TL (g) trên Tồn / Nhập / Xuất — cân thực, không phải trọng lượng định mức.
  showGramQty?: boolean
  /// Kho chỉ tính theo TL (g) — bỏ hẳn cột SL trên Tồn (kho BTP từ 2026-11-16).
  weightOnly?: boolean
  /// Kho có mã cố định, không tạo hay sửa mã từ Tồn (kho BTP chỉ có BTP S925 / S999) — tồn chỉ đổi
  /// qua tab Nhập / Xuất.
  fixedMaterials?: boolean
  /// Bỏ ô Danh mục ở form Thêm / sửa mã trên Tồn (kho dụng cụ).
  hideCategory?: boolean
  /// Chỉ cho chọn các đơn vị này (so theo tên, không phân biệt hoa thường) ở Thêm mã / Nhập. Bỏ trống = mọi đơn vị.
  unitNames?: string[]
  /// Bỏ NCC + Mã hàng NCC ở form và bảng Nhập (kho dụng cụ).
  hideSupplier?: boolean
  /// Form Nhập chọn theo mã (hiện mã + tên) thay vì theo tên — kho có nhiều món trùng tên khác mã.
  pickByCode?: boolean
  typeLabel: string
  /// Whitelist mã nhóm NVL. Bỏ trống = tất cả trừ nhóm của kho tiêu hao.
  typeCodes?: string[]
  noun: string
  nameLabel: string
  skuLabel: string
  categoryLabel: string
  createLabel: string
  inboundLabel: string
  outboundLabel: string
  searchPlaceholder: string
  emptyText: string
  emptyFiltered: string
}

const NVL_COPY = {
  noun: 'NVL',
  nameLabel: 'Tên NVL',
  skuLabel: 'Mã NVL',
  categoryLabel: 'Danh mục NVL',
  createLabel: 'Nhập NVL',
  inboundLabel: 'Nhập NVL',
  outboundLabel: 'Xuất NVL',
  searchPlaceholder: 'Tìm tên NVL hoặc mã…',
  emptyText: 'Chưa có hàng tồn. Bấm Nhập NVL để tạo tên hàng.',
  emptyFiltered: 'Không có NVL khớp bộ lọc.',
}

const DEFAULT_STOCK_PROFILE: StockProfile = {
  showSku: true,
  showLocation: true,
  showShapeColor: true,
  showType: true,
  showBodyMetal: false,
  showProductKind: false,
  showBtpCategory: false,
  showProductInfo: false,
  showNvlCategory: true,
  showStatus: true,
  showSize: true,
  showWeight: true,
  showRealStock: true,
  typeLabel: 'Chất loại',
  ...NVL_COPY,
}

const STOCK_PROFILES: Record<string, StockProfile> = {
  'nvl-chinh': {
    ...DEFAULT_STOCK_PROFILE,
    showSize: false,
    showWeight: false,
    showRealStock: false,
    showGramQty: true,
  },
  // Kho BTP chỉ còn BTP S925 / S999 tính theo gram: tên đã ghi chất liệu, không còn danh mục /
  // phân loại / màu xi / màu đá / size để hiện hay lọc.
  'btp-cho-vao-da': {
    showSku: true,
    showLocation: false,
    showShapeColor: false,
    showType: false,
    showBodyMetal: false,
    showProductKind: false,
    showBtpCategory: false,
    showProductInfo: false,
    showNvlCategory: false,
    showStatus: false,
    showSize: false,
    showWeight: false,
    showRealStock: false,
    showGramQty: true,
    weightOnly: true,
    fixedMaterials: true,
    unitNames: ['gram'],
    typeLabel: 'Chất loại',
    noun: 'BTP',
    nameLabel: 'Tên BTP',
    skuLabel: 'Mã sản phẩm',
    categoryLabel: 'Danh mục BTP',
    createLabel: 'Nhập BTP',
    inboundLabel: 'Nhập BTP',
    outboundLabel: 'Xuất BTP',
    searchPlaceholder: 'Tìm tên BTP hoặc mã…',
    emptyText: 'Chưa có hàng tồn. Bấm Nhập tồn BTP để nhập.',
    emptyFiltered: 'Không có BTP khớp bộ lọc.',
  },
  // Vật tư tiêu hao không có hình dạng / màu / vị trí kệ.
  'nvl-tieu-hao': {
    showSku: true,
    showLocation: false,
    showShapeColor: false,
    showType: true,
    showBodyMetal: false,
    showProductKind: false,
    showBtpCategory: false,
    showProductInfo: false,
    showNvlCategory: false,
    showStatus: true,
    showSize: false,
    showWeight: false,
    showRealStock: false,
    typeLabel: 'Danh mục',
    typeCodes: CONSUMABLE_TYPE_CODES,
    ...NVL_COPY,
  },
  // Dụng cụ: không hình dạng / màu / vị trí / size / TL — xuất cho thợ ở tab Xuất.
  'dung-cu': {
    showSku: true,
    showLocation: false,
    showShapeColor: false,
    showType: false,
    showBodyMetal: false,
    showProductKind: false,
    showBtpCategory: false,
    showProductInfo: false,
    showNvlCategory: false,
    showStatus: true,
    showSize: false,
    showWeight: false,
    showRealStock: false,
    hideCategory: true,
    unitNames: ['cái', 'bộ'],
    hideSupplier: true,
    pickByCode: true,
    typeLabel: 'Chất loại',
    noun: 'dụng cụ',
    nameLabel: 'Tên dụng cụ',
    skuLabel: 'Mã dụng cụ',
    categoryLabel: 'Danh mục',
    createLabel: 'Thêm dụng cụ',
    inboundLabel: 'Nhập dụng cụ',
    outboundLabel: 'Xuất dụng cụ',
    searchPlaceholder: 'Tìm tên dụng cụ hoặc mã…',
    emptyText: 'Chưa có dụng cụ. Bấm Thêm dụng cụ để tạo mã.',
    emptyFiltered: 'Không có dụng cụ khớp bộ lọc.',
  },
  'thanh-pham': {
    showSku: true,
    showLocation: false,
    showShapeColor: false,
    showType: false,
    showBodyMetal: false,
    showProductKind: false,
    showBtpCategory: false,
    showProductInfo: true,
    showNvlCategory: false,
    showStatus: true,
    showSize: false,
    showWeight: false,
    showRealStock: true,
    typeLabel: 'Chất loại',
    noun: 'TP',
    nameLabel: 'Tên thành phẩm',
    skuLabel: 'Mã sản xuất',
    categoryLabel: 'Danh mục',
    createLabel: 'Nhập thành phẩm',
    inboundLabel: 'Nhập thành phẩm',
    outboundLabel: 'Xuất thành phẩm',
    searchPlaceholder: 'Tìm mã sản xuất hoặc tên…',
    emptyText: 'Chưa có hàng tồn. Bấm Nhập thành phẩm để đưa đơn vào kho.',
    emptyFiltered: 'Không có thành phẩm khớp bộ lọc.',
  },
}

export function stockProfile(code: string): StockProfile {
  return STOCK_PROFILES[code] ?? DEFAULT_STOCK_PROFILE
}

/** Đơn vị được chọn ở kho này (theo `unitNames` của profile), giữ thứ tự khai báo. */
export function unitsForProfile<T extends { name: string }>(profile: StockProfile, units: T[]): T[] {
  if (!profile.unitNames) return units
  const allowed = profile.unitNames.map((name) => name.trim().toLowerCase())
  return allowed.flatMap((name) => units.filter((unit) => unit.name.trim().toLowerCase() === name))
}

/** Đơn vị tính kho thành phẩm. Dòng cũ gram/viên vẫn hiện nếu đang lưu. */
export const FINISHED_GOODS_QTY_UNITS = [
  { value: 'chiếc', label: 'Chiếc' },
  { value: 'đôi', label: 'Đôi' },
] as const

export function finishedGoodsQtyUnitOptions(current?: string | null) {
  const units: Array<{ value: string; label: string }> = [...FINISHED_GOODS_QTY_UNITS]
  const extra = current?.trim()
  if (extra && !units.some((unit) => unit.value === extra)) {
    units.push({ value: extra, label: extra })
  }
  return units
}

/// Lọc danh mục nhóm NVL cho đúng kho đang mở.
export function materialTypesFor<T extends { code: string }>(profile: StockProfile, types: T[]) {
  if (profile.typeCodes) {
    return types.filter((item) => profile.typeCodes?.includes(item.code))
  }
  return types.filter((item) => !CONSUMABLE_TYPE_CODES.includes(item.code))
}

export function catalogChildren(
  parents: Array<{ code: string; children?: Array<{ id: string; code: string; name: string }> }> | undefined,
  code: string,
) {
  return (parents?.find((row) => row.code === code)?.children ?? []).map((item) => ({
    id: item.id,
    code: item.code,
    name: item.name,
  }))
}

export function withFallback<T>(primary: T[] | undefined, fallback: T[]) {
  return primary?.length ? primary : fallback
}

export type MetalKindCode = 'SILVER' | 'GOLD' | 'STONE' | 'ALLOY' | 'COPPER'

export const METAL_KINDS: Array<{ code: MetalKindCode; name: string }> = [
  { code: 'SILVER', name: 'Bạc' },
  { code: 'GOLD', name: 'Vàng' },
  { code: 'STONE', name: 'Đá' },
  { code: 'ALLOY', name: 'Hội pha' },
  { code: 'COPPER', name: 'Đồng' },
]

export const OTHER_CATEGORY = { code: 'OTHER' as const, name: 'Phân loại khác' }

export const CATEGORY_GROUPS: Array<{ code: MetalKindCode | 'OTHER'; name: string }> = [
  ...METAL_KINDS,
  OTHER_CATEGORY,
]

export const CONSUMABLE_CATEGORIES: Array<{ code: string; name: string }> = [
  { code: 'ccdc', name: 'CCDC' },
  { code: 'nvl-phu', name: 'NVL phụ' },
  { code: 'nvl-chinh', name: 'NVL chính' },
]

/** NVL tiêu hao cũ gắn materialType (ccdc/nvl-phu) — map sang id danh mục otherClass để lưu được. */
export function consumableCategoryIdOf(
  row: {
    otherClassId?: string | null
    otherClassCode?: string | null
    materialTypeId?: string | null
  },
  categories: Array<{ id: string; code: string }> | undefined,
  materialTypes?: Array<{ id: string; code: string }>,
) {
  if (row.otherClassId && categories?.some((item) => item.id === row.otherClassId)) {
    return row.otherClassId
  }
  const type = materialTypes?.find((item) => item.id === row.materialTypeId)
  const code = row.otherClassCode || type?.code
  const hit = code ? categories?.find((item) => item.code === code) : undefined
  return hit?.id || row.otherClassId || row.materialTypeId || ''
}

export function warehouseByCode(code: string) {
  return WAREHOUSES.find((w) => w.code === code)
}

export function stockWarehouseCode(warehouse: WarehouseDef) {
  return warehouse.code
}

/** State của link sang tab Nhập: mở sẵn form nhập (nút "Nhập tồn BTP" ở tab Tồn). */
export const OPEN_INBOUND_FORM = { openInboundForm: true } as const

export function warehousePath(warehouse: WarehouseDef, section?: WarehouseSectionCode) {
  if (warehouse.sections) {
    return `/warehouses/${warehouse.code}/${section ?? 'stock'}`
  }
  return `/warehouses/${warehouse.code}`
}
