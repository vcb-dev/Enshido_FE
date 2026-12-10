import type { QueryClient } from '@tanstack/react-query'
import { THANH_PHAM_WAREHOUSE } from '../warehouses/catalog'

/** Chỉ kéo kho đang mở / sắp mở — không prefetch cả 4 kho lúc đăng nhập. */
export function prefetchWarehouseStock(queryClient: QueryClient, codes: string[]) {
  const unique = Array.from(new Set(codes)).slice(0, 1)
  const materialCodes = unique.filter((code) => code !== THANH_PHAM_WAREHOUSE)
  if (materialCodes.length) {
    void Promise.all([import('../api/inventory'), import('../warehouses/warehousePeriod')]).then(
      ([{ getWarehouseStockApi }, { getWarehousePeriod }]) => {
        // Trang Tồn xem theo kỳ đang chọn — kéo đúng key của bảng đó.
        const period = getWarehousePeriod()
        for (const code of materialCodes) {
          const queryKey = ['warehouse-stock', code, 'period', period.from, period.to]
          if (queryClient.getQueryState(queryKey)) continue
          void queryClient.prefetchQuery({
            queryKey,
            queryFn: () => getWarehouseStockApi(code, { period }),
            staleTime: 60_000,
          })
        }
      },
    )
  }
  if (unique.includes(THANH_PHAM_WAREHOUSE)) {
    void Promise.all([
      import('../api/finishedGoods'),
      import('../warehouses/warehousePeriod'),
      import('../finishedGoods/fgPeriod'),
    ]).then(([{ getFinishedGoodsStockApi }, { getWarehousePeriod }, { fgStockPeriodKey }]) => {
      // Tồn thành phẩm cũng xem theo kỳ đang chọn — kéo đúng key của bảng đó.
      const period = getWarehousePeriod()
      const queryKey = fgStockPeriodKey(period)
      if (queryClient.getQueryState(queryKey)) return
      void queryClient.prefetchQuery({
        queryKey,
        queryFn: () => getFinishedGoodsStockApi('', period),
        staleTime: 60_000,
      })
    })
  }
}

export function prefetchStaff(queryClient: QueryClient) {
  void import('../pages/UsersPage')
  void import('../api/auth').then(({ listUsersApi }) => {
    void queryClient.prefetchQuery({
      queryKey: ['users'],
      queryFn: listUsersApi,
      staleTime: 60_000,
    })
  })
}
