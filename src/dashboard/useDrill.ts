import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DRILL_PARAM, encodeDrill, parseDrill, type DrillSpec } from './drill'

/** Ngăn chi tiết đang mở, lưu trên URL. `open` thêm một bước lịch sử nên nút Back đóng ngăn. */
export function useDrill() {
  const [params, setParams] = useSearchParams()
  const value = params.get(DRILL_PARAM)
  const spec = useMemo(() => parseDrill(value), [value])
  const write = (next: DrillSpec | null, replace: boolean) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next) updated.set(DRILL_PARAM, encodeDrill(next))
        else updated.delete(DRILL_PARAM)
        return updated
      },
      { replace },
    )
  return {
    spec,
    open: (next: DrillSpec) => write(next, false),
    /** Đổi nút lọc trong ngăn đang mở. */
    update: (patch: Partial<DrillSpec>) => spec && write({ ...spec, ...patch }, true),
    close: () => write(null, true),
  }
}
