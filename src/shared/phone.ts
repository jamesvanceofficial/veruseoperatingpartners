/** "(662) 555-0196". Anything that isn't a ten-digit North American number is shown as it was given. */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 && !/[a-z]/i.test(value) ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : value;
}
