/** "(662) 555-0196". Anything that isn't a ten-digit North American number is shown as it was given. */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 && !/[a-z]/i.test(value) ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : value;
}

export const PHONE_PROBLEMS = { phone_short: "Phone number is too short", phone_long: "Phone number is too long", phone_same: "Phone number is one digit over and over", phone_words: "Not a phone number" } as const;
export type PhoneProblem = keyof typeof PHONE_PROBLEMS;
/** One clean form: "+16624757196". `extension` is kept apart. */
export type PhoneRead = { phone: string; extension: string | null; problem: null } | { phone: null; extension: null; problem: PhoneProblem };

/** What somebody typed in a search box, when it is a phone number or part of one: only its digits, so any way of writing it finds them. */
export const phoneSearch = (q: string | undefined): string | null => (q && /^[\d\s().+-]+$/.test(q) && q.replace(/\D/g, "").length > 2 ? q.replace(/\D/g, "") : null);

const KEYPAD = "22233344455566677778889999";
/** Reads a phone number the ways people write one. American unless it comes with a country code. null: nothing was given. */
export function readPhone(value: unknown): PhoneRead | null {
  let s = (typeof value === "string" || typeof value === "number" ? String(value) : "").normalize("NFKC").replace(/[\s\p{C}]+/gu, " ").trim().replace(/^'/, "");
  if (!s) return null;
  const no = (problem: PhoneProblem): PhoneRead => ({ phone: null, extension: null, problem });
  const ext = /[\s,;]*(?:\b|(?<=\d))(?:extension|ext|x)\.?\s*:?\s*#?(\d{1,6})\s*$|\s*#\s*(\d{1,6})\s*$/i.exec(s);
  if (ext) s = s.slice(0, ext.index);
  // "662-475-7196 / 662-475-7197": the first one.
  const first = s.split(/[,;/|]|\bor\b/i)[0];
  if (first !== s && first.replace(/\D/g, "").length >= 10) s = first;
  s = s.replace(/^\s*(?:tel|telephone|phone|ph|mobile|mob|cell|office|work|home|direct|main|p|t|m|c|o|w|d)\b\.?\s*:?\s*(?=[+(\d])/i, "").replace(/\s*\((?:cell|mobile|office|work|home|direct|main|c|m|o|w|h)\)\s*$/i, "").replace(/(\d)\s+(?:cell|mobile|office|work|home|direct|main)$/i, "$1").trim();
  // A spreadsheet's idea of a number.
  if (/^\d{10,11}\.0$/.test(s)) s = s.slice(0, -2);
  // 1-800-FLOWERS, and the longer ones people dial past the end of.
  const spelled = /^((?:\+?1[\s.-]*)?\(?\d{3}\)?[\s.-]*)([a-z\d][a-z\d\s.-]{5,14})$/i.exec(s);
  if (spelled && /[a-z]/i.test(spelled[2])) s = spelled[1] + spelled[2].replace(/[^a-z\d]/gi, "").slice(0, 7).replace(/[a-z]/gi, (c) => KEYPAD[c.toLowerCase().charCodeAt(0) - 97]);
  if (/\p{L}/u.test(s) || !/\d/.test(s)) return no("phone_words");
  let digits = s.replace(/\D/g, "");
  let abroad = /^\(?\s*\+/.test(s);
  if (!abroad && /^(?:011|00)[1-9]/.test(digits) && digits.length > 11) {
    digits = digits.replace(/^(?:011|00)/, "");
    abroad = true;
  }
  // +44 (0)20 7946 0958: the 0 is only dialed at home.
  if (abroad && /\(0\)/.test(s)) digits = s.replace("(0)", "").replace(/\D/g, "").replace(/^(?:011|00)/, "");
  if (!abroad && !(digits.length === 11 && digits[0] === "1")) {
    if (digits.length !== 10) return no(digits.length < 10 ? "phone_short" : "phone_long");
    digits = `1${digits}`;
  }
  if (digits.length < (digits[0] === "1" ? 11 : 8)) return no("phone_short");
  if (digits.length > (digits[0] === "1" ? 11 : 15)) return no("phone_long");
  if (/^(\d)\1+$/.test(digits[0] === "1" ? digits.slice(1) : digits)) return no("phone_same");
  return { phone: `+${digits}`, extension: ext ? (ext[1] ?? ext[2]) : null, problem: null };
}
