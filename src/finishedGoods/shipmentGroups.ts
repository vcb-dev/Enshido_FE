import type { ShipmentLine, ShipmentPayload } from '../api/finishedGoods'
import { gramOf } from './invoice'

/**
 * Phiếu xuất gộp theo đơn hàng (2026-12-15): một đơn hàng DH… có thể tách nhiều lệnh SX (lô SX SLL,
 * lệnh bù) — mỗi lệnh một dòng tồn thành phẩm. Form và phiếu in gộp lại thành một dòng mỗi đơn
 * hàng; lúc lưu tách ra từng lệnh (BE vẫn khoá tồn, giá vốn, Đã giao theo lệnh). Đơn không có mã
 * DH (tạo tay / tồn đầu kỳ) vẫn một dòng một lệnh.
 */
export function shipmentGroupKey(intakeCode: string | null | undefined, orderCode: string) {
  return intakeCode?.trim() || orderCode
}

/** Thứ tự trừ tồn trong một đơn hàng: mã lệnh nhỏ trước (đơn gốc tạo trước lô / lệnh bù). */
export function compareOrderCode(a: string, b: string) {
  return a.localeCompare(b, 'en', { numeric: true })
}

export type GroupMember = {
  orderCode: string
  remaining: number
  /** TL tính tiền một chiếc hệ thống tự tính; null = lệnh chưa có TL QC cân, nhập tay. */
  netWeightPerUnit: string | null
}

/**
 * Chia `qty` cho các lệnh theo thứ tự, lệnh trước lấy hết tồn rồi mới sang lệnh sau. `first`: lệnh
 * ưu tiên lấy trước (sửa phiếu cũ — giữ đúng lệnh đã xuất, không đổi sang lệnh khác).
 */
export function allocateGroup<M extends GroupMember>(
  members: readonly M[],
  qty: number,
  first?: ReadonlySet<string>,
) {
  const rank = (member: M) => (first?.has(member.orderCode) ? 0 : 1)
  const out: Array<M & { qty: number }> = []
  let left = qty
  const ordered = [...members].sort((a, b) => rank(a) - rank(b) || compareOrderCode(a.orderCode, b.orderCode))
  for (const member of ordered) {
    if (left <= 0) break
    const take = Math.min(left, Math.max(0, member.remaining))
    if (take > 0) out.push({ ...member, qty: take })
    left -= take
  }
  return { parts: out, short: Math.max(0, left) }
}

/**
 * Chia một khoản tiền (đồng, chuỗi chữ số) theo tỷ lệ `weights`, làm tròn đồng, phần lẻ dồn vào
 * phần cuối để tổng đúng bằng số nhập. Ô trống giữ trống (chưa nhập) cho mọi phần.
 */
export function splitMoney(total: string, weights: readonly number[]): string[] {
  if (total === '') return weights.map(() => '')
  const value = Math.round(Number(total) || 0)
  const sum = weights.reduce((acc, w) => acc + w, 0)
  if (!(sum > 0)) return weights.map((_, i) => (i === weights.length - 1 ? String(value) : '0'))
  let used = 0
  return weights.map((w, i) => {
    if (i === weights.length - 1) return String(value - used)
    const part = Math.round((value * w) / sum)
    used += part
    return String(part)
  })
}

/** Chia TL nhập tay (g, 2 số lẻ) theo tỷ lệ SL, phần lẻ dồn vào phần cuối. */
function splitGram(total: string, weights: readonly number[]): string[] {
  if (total === '') return weights.map(() => '')
  const cents = Math.round((Number(total) || 0) * 100)
  const sum = weights.reduce((acc, w) => acc + w, 0)
  let used = 0
  return weights.map((w, i) => {
    const part = i === weights.length - 1 ? cents - used : Math.round((cents * w) / (sum || 1))
    used += part
    return (part / 100).toString()
  })
}

/** TL hệ thống tự tính cho phần lấy từ các lệnh có TL, và SL còn phải nhập TL tay. */
export function groupAutoWeight(parts: ReadonlyArray<GroupMember & { qty: number }>) {
  let auto = 0
  let hasAuto = false
  let manualQty = 0
  for (const part of parts) {
    const gram = gramOf(part.netWeightPerUnit, part.qty)
    if (gram == null) manualQty += part.qty
    else {
      auto += Number(gram)
      hasAuto = true
    }
  }
  return { auto: hasAuto ? Math.round(auto * 100) / 100 : null, manualQty }
}

export type GroupLineInput = {
  qty: number
  /** TL nhập tay cho phần lấy từ lệnh chưa có TL tự tính. */
  manualWeightGram: string
  materialUnitPrice: string
  laborAmount: string
  stoneAmount: string
  otherAmount: string
  note: string
  customerCode: string
}

/** Một dòng gộp trên form → các dòng phiếu xuất theo từng lệnh (SL theo thứ tự, tiền theo SL). */
export function expandGroupLine(
  line: GroupLineInput,
  members: readonly GroupMember[],
  first?: ReadonlySet<string>,
): ShipmentPayload['lines'] {
  const { parts } = allocateGroup(members, line.qty, first)
  if (!parts.length) return []
  const qtys = parts.map((part) => part.qty)
  const labor = splitMoney(line.laborAmount, qtys)
  const stone = splitMoney(line.stoneAmount, qtys)
  const other = splitMoney(line.otherAmount, qtys)
  const manual = parts.filter((part) => part.netWeightPerUnit == null)
  const manualWeights = splitGram(
    line.manualWeightGram,
    manual.map((part) => part.qty),
  )
  return parts.map((part, i) => {
    const manualAt = manual.indexOf(part)
    return {
      orderCode: part.orderCode,
      qty: part.qty,
      weightGram: manualAt >= 0 ? manualWeights[manualAt] || undefined : undefined,
      materialUnitPrice: line.materialUnitPrice || undefined,
      laborAmount: labor[i] || undefined,
      stoneAmount: stone[i] || undefined,
      otherAmount: other[i] || undefined,
      note: line.note.trim() || undefined,
      customerCode: line.customerCode.trim() || undefined,
    }
  })
}

const addMoney = (a: string | null, b: string | null) =>
  a == null && b == null ? null : String(Math.round(Number(a ?? 0) + Number(b ?? 0)))
const addGram = (a: string | null, b: string | null) =>
  a == null && b == null ? null : String(Math.round((Number(a ?? 0) + Number(b ?? 0)) * 100) / 100)

/** Các dòng cùng đơn hàng gộp được khi cùng đơn giá NL, mã của khách, tên + size sản phẩm. */
function mergeKey(line: ShipmentLine) {
  return [
    shipmentGroupKey(line.intakeCode, line.orderCode),
    line.materialUnitPrice ?? '',
    line.customerCode ?? '',
    line.description,
    line.sizeLabel ?? '',
  ].join('\u0001')
}

export type MergedShipmentLine = ShipmentLine & {
  /** Các lệnh SX gộp trong dòng (đơn gốc, lô SLL, lệnh bù). */
  orderCodes: string[]
}

/** Gộp dòng phiếu xuất theo đơn hàng để hiện / in: cộng SL, TL, tiền; giữ thứ tự dòng đầu tiên. */
export function mergeShipmentLines(lines: readonly ShipmentLine[]): MergedShipmentLine[] {
  const out: MergedShipmentLine[] = []
  const byKey = new Map<string, MergedShipmentLine>()
  for (const line of lines) {
    const key = mergeKey(line)
    const hit = byKey.get(key)
    if (!hit) {
      const row = { ...line, orderCodes: [line.orderCode] }
      byKey.set(key, row)
      out.push(row)
      continue
    }
    hit.orderCodes.push(line.orderCode)
    hit.qty += line.qty
    hit.weightGram = addGram(hit.weightGram, line.weightGram)
    hit.laborAmount = addMoney(hit.laborAmount, line.laborAmount)
    hit.stoneAmount = addMoney(hit.stoneAmount, line.stoneAmount)
    hit.otherAmount = addMoney(hit.otherAmount, line.otherAmount)
    hit.amount = addMoney(hit.amount, line.amount) ?? '0'
    hit.costAmount = addMoney(hit.costAmount, line.costAmount) ?? '0'
    hit.unitPrice = hit.qty > 0 ? String(Math.round(Number(hit.amount) / hit.qty)) : hit.unitPrice
    hit.unitCost = hit.qty > 0 ? String(Math.round(Number(hit.costAmount) / hit.qty)) : hit.unitCost
    if (!hit.note && line.note) hit.note = line.note
  }
  return out
}
