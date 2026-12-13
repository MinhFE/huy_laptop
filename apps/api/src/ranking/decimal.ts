export type Fraction = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => {
  while (b) {
    [a, b] = [b, a % b];
  }
  return a;
};
export function ratio(n: bigint, d: bigint): Fraction {
  if (n < 0n || d <= 0n) throw new Error("Expected a nonnegative ratio");
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
/** Parse the canonical decimal representation of a JSON number, including exponents. */
export function fraction(value: number): Fraction {
  if (!Number.isFinite(value) || value < 0)
    throw new Error("Expected a finite nonnegative decimal");
  const [mantissa, exponent = "0"] = String(value).toLowerCase().split("e");
  const [whole, decimal = ""] = mantissa.split(".");
  const scale = decimal.length - Number(exponent),
    n = BigInt(whole + decimal);
  return scale >= 0
    ? ratio(n, 10n ** BigInt(scale))
    : ratio(n * 10n ** BigInt(-scale), 1n);
}
export const add = (a: Fraction, b: Fraction) =>
  ratio(a.n * b.d + b.n * a.d, a.d * b.d);
export const divide = (a: Fraction, b: Fraction) => ratio(a.n * b.d, a.d * b.n);
export const cap = (a: Fraction): Fraction =>
  a.n >= a.d ? { n: 1n, d: 1n } : a;
export function rounded(value: Fraction, digits: number): bigint {
  if (!Number.isInteger(digits) || digits < 0 || digits > 12)
    throw new Error("Invalid decimal precision");
  const scaled = value.n * 10n ** BigInt(digits);
  return (2n * scaled + value.d) / (2n * value.d);
}
export function fixed(value: bigint, digits: number): string {
  if (!Number.isInteger(digits) || digits < 0 || digits > 12 || value < 0n)
    throw new Error("Invalid fixed decimal");
  if (!digits) return String(value);
  const s = String(value).padStart(digits + 1, "0");
  return s.slice(0, -digits) + "." + s.slice(-digits);
}
