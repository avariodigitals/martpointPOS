/** Parse a decimal major-currency amount into integer minor units without floats. */
export function parseNairaToMinor(value: string): number | null {
  const match = value.trim().match(/^(\d+)(?:\.(\d{1,2}))?$/)
  if (!match) return null
  const amount = BigInt(match[1]) * BigInt(100) + BigInt((match[2] || "").padEnd(2, "0"))
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null
}
