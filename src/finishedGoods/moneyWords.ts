const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']
const UNITS = ['', ' nghìn', ' triệu']

/** Đọc một nhóm ba chữ số. `full` = nhóm không đứng đầu, phải đọc cả "không trăm" / "linh". */
function readGroup(value: number, full: boolean) {
  const hundreds = Math.floor(value / 100)
  const tens = Math.floor((value % 100) / 10)
  const ones = value % 10
  const words: string[] = []
  if (full || hundreds > 0) words.push(`${DIGITS[hundreds]} trăm`)
  if (tens === 0) {
    if (ones > 0 && words.length) words.push('linh')
  } else if (tens === 1) {
    words.push('mười')
  } else {
    words.push(`${DIGITS[tens]} mươi`)
  }
  if (ones === 1 && tens > 1) words.push('mốt')
  else if (ones === 5 && tens > 0) words.push('lăm')
  else if (ones > 0) words.push(DIGITS[ones])
  return words.join(' ')
}

/** Đọc số nguyên dưới một tỷ. */
function readBelowBillion(value: number, full: boolean) {
  const groups = [value % 1000, Math.floor(value / 1000) % 1000, Math.floor(value / 1_000_000)]
  const top = groups[2] > 0 ? 2 : groups[1] > 0 ? 1 : 0
  const parts: string[] = []
  for (let index = top; index >= 0; index -= 1) {
    if (groups[index] === 0) continue
    parts.push(readGroup(groups[index], full || index < top) + UNITS[index])
  }
  return parts.join(' ')
}

function readNumber(value: number, full = false): string {
  if (value >= 1_000_000_000) {
    const billions = Math.floor(value / 1_000_000_000)
    const rest = value % 1_000_000_000
    return `${readNumber(billions, full)} tỷ${rest ? ` ${readBelowBillion(rest, true)}` : ''}`
  }
  return readBelowBillion(value, full)
}

/**
 * Số tiền viết bằng chữ cho phiếu kế toán, vd 9000000 → "Chín triệu đồng chẵn./.".
 * Làm tròn tới đồng; số âm đọc có "Âm".
 */
export function moneyInWords(amount: number | string) {
  const value = Math.round(Math.abs(Number(amount) || 0))
  if (value === 0) return 'Không đồng./.'
  const words = readNumber(value)
  const sign = Number(amount) < 0 ? 'âm ' : ''
  const text = `${sign}${words} đồng${value % 1000 === 0 ? ' chẵn' : ''}./.`
  return text.charAt(0).toUpperCase() + text.slice(1)
}
