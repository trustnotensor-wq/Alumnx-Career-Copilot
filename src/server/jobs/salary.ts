// Exact annual rupees only. LPA denotes lakh rupees per annum. Other units
// need an explicit INR marker and annual period, even on portal listings.
const amount =
  /^(₹|INR\s+)?\s*(\d{1,9}|\d{1,2}(?:,\d{2}){1,3},\d{3}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d{1,2}))?\s*(LPA|(?:lakhs?\s*)?(?:per (?:annum|year)|annual(?:ly)?|\/\s*year|p\.a\.?))?$/i

const annualRange = (input: string) => {
  const [first, second, extra] = input.trim().split(/\s*(?:[-–—]| to )\s*/i)
  const low = first.match(amount)
  const high = (second ?? first).match(amount)
  if (!low || !high?.[4] || extra !== undefined) return null
  const lakhs = (unit: string) => /^(?:lpa|lakh)/i.test(unit)
  if (low[4] && lakhs(low[4]) !== lakhs(high[4])) return null
  if (!/^lpa$/i.test(high[4]) && !low[1]) return null
  const rupees = (match: RegExpMatchArray) => {
    const whole = Number(match[2].replaceAll(",", ""))
    if (lakhs(high[4]))
      return whole * 100000 + Number((match[3] ?? "").padEnd(2, "0")) * 1000
    return match[3] ? 0 : whole
  }
  const min = rupees(low)
  const max = rupees(high)
  return min > 0 && min <= max
    ? { min, max, single: second === undefined }
    : null
}

export const salaryFloor = (input: string) => {
  const range = annualRange(input)
  return range?.single ? range.min : null
}

export const salaryCheck = (
  value: string | null | undefined,
  floor: number,
) => {
  if (!value) return null
  const ceiling = /^up to\s+/i.test(value)
  const minimum = /\d\+\s*LPA$/i.test(value)
  const range = annualRange(
    value.replace(/^up to\s+/i, "").replace(/(\d)\+(?=\s*LPA$)/i, "$1"),
  )
  if (!range || (ceiling && minimum) || ((ceiling || minimum) && !range.single))
    return null
  if (!ceiling && range.min >= floor) return true
  return !minimum && range.max < floor ? false : null
}

export const salaryLabel = (floor: number) =>
  "at least ₹" + floor.toLocaleString("en-IN") + "/year"
