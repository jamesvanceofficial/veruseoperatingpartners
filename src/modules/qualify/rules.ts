// Pure, and safe in the browser. The questions on the lead forms (Stages 61
// and 62), who counts as qualified, and the checks on what people type.

export const ROLES = ["owner", "manager", "employee", "none"] as const;
export type BusinessRole = (typeof ROLES)[number];
export const ROLE_LABELS: Record<BusinessRole, string> = {
  owner: "Owner or partner",
  manager: "Manager or director",
  employee: "Employee",
  none: "I don't have a business",
};

export const TEAM_SIZES = ["1", "2-5", "6-20", "21-50", "51+"] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];
export const TEAM_SIZE_LABELS: Record<TeamSize, string> = { "1": "Just me", "2-5": "2 to 5", "6-20": "6 to 20", "21-50": "21 to 50", "51+": "More than 50" };

export const BUSINESS_TYPES = ["construction", "home_services", "field_services", "security", "transportation", "healthcare", "professional", "real_estate", "retail", "manufacturing", "restaurant", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  construction: "Construction and contracting",
  home_services: "Home and property services",
  field_services: "Field services and dispatch",
  security: "Security and safety",
  transportation: "Transportation and logistics",
  healthcare: "Healthcare and medical office",
  professional: "Professional services",
  real_estate: "Real estate",
  retail: "Retail and e-commerce",
  manufacturing: "Manufacturing and industrial",
  restaurant: "Restaurant and hospitality",
  other: "Other",
};

export const isBusinessType = (v: unknown): v is BusinessType => BUSINESS_TYPES.includes(v as BusinessType);
/** For our own screens and emails: "Other: Dog grooming". */
export const businessTypeLabel = (type: string | null | undefined, other?: string | null): string | null => (isBusinessType(type) ? (type === "other" && other ? `Other: ${other}` : BUSINESS_TYPE_LABELS[type]) : null);
/** For the company's industry field: their own words when they chose Other. */
export const industryFrom = (a: Pick<Answers, "businessType" | "businessTypeOther">): string | null => (a.businessType === "other" ? a.businessTypeOther : a.businessType ? BUSINESS_TYPE_LABELS[a.businessType] : null);

export const isRole = (v: unknown): v is BusinessRole => ROLES.includes(v as BusinessRole);
export const isTeamSize = (v: unknown): v is TeamSize => TEAM_SIZES.includes(v as TeamSize);
export const roleLabel = (v: string | null | undefined): string | null => (isRole(v) ? ROLE_LABELS[v] : null);
export const teamSizeLabel = (v: string | null | undefined): string | null => (isTeamSize(v) ? TEAM_SIZE_LABELS[v] : null);

/** The one rule. null: never asked (the /contact form, a direct booking, or a lead from before Stage 61). */
export function isQualified(role: BusinessRole | null): boolean | null {
  return role === null ? null : role === "owner" || role === "manager";
}
export const NOT_QUALIFIED_ROLES: readonly BusinessRole[] = ROLES.filter((r) => !isQualified(r));
/** The plain reason kept when their own answer disqualifies them. */
export const notQualifiedReason = (role: string | null): string => (role === "none" ? "they said they don't have a business" : "they said they are an employee, not an owner or manager");

/** The CRM's older contact role, which only has a word for two of the answers. Without an answer it stays what it always was. */
export const contactRoleFor = (role: BusinessRole | null): string | null => (role === null || role === "owner" ? "owner" : role === "manager" ? "manager" : null);

const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
const STREET = /(^|\s)#?\d+[a-z]?,?\s+(?:[\p{L}\d.'-]+\s+){0,4}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|circle|cir|place|pl|way|highway|hwy|parkway|pkwy|terrace|ter|trail|trl|pike|route)\b/iu;

/** What is wrong with a full name, or null. */
export function nameProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return "Enter your name.";
  if (!letters(v)) return "Enter your name in letters, so we know what to call you.";
  if (STREET.test(v)) return "That looks like an address. Enter your name here.";
  return null;
}

/** What is wrong with a company name, or null. */
export function companyProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return "Enter your company's name.";
  if (letters(v) < 2) return "Enter your company's name, with at least two letters.";
  return null;
}

const OTHER_MAX = 80;
const WEBSITE_MAX = 200;
const TRACKING = /^(utm_|fbclid$|gclid$|mibextid$|ref$|refsrc$|igshid$|si$)/i;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\s\p{C}]+/gu, " ").trim().slice(0, max).trim() : "");

/**
 * Tidies what someone typed as their website or Facebook page. A web address
 * comes back complete and without tracking codes, "@name" becomes that
 * Facebook page, and anything else is kept as the page name it is.
 */
export function tidyWebsite(value: unknown): string | null {
  const v = clean(value, WEBSITE_MAX * 2);
  if (!/[\p{L}\p{N}]/u.test(v) || /^(n\/?a|none|no|nope|no website|don'?t have (one|a website))\.?$/i.test(v)) return null;
  const handle = v.match(/^@([A-Za-z0-9.]{3,50})$/);
  if (handle) return `https://www.facebook.com/${handle[1]}`;
  if (/^(https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/iu.test(v)) {
    try {
      const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      if (/^(m|mobile|web|mbasic)\.facebook\.com$|^(facebook|fb)\.com$/.test(url.hostname)) url.hostname = "www.facebook.com";
      for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
      url.hash = "";
      const tidy = url.href.replace(/\/+$/, "");
      if (tidy.length <= WEBSITE_MAX) return tidy;
    } catch {
      // Not an address after all: kept as typed.
    }
  }
  return v.slice(0, WEBSITE_MAX).trim();
}

/** Only a full web address may become a link. */
export const isWebAddress = (v: string | null | undefined): v is string => /^https?:\/\//i.test(v ?? "");

/** The last ten digits, to recognize a phone number however it was typed. null: too short or made up, so it matches nobody. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  const key = digits.slice(-10);
  return digits.length < 10 || /^(\d)\1+$/.test(key) || key === "1234567890" || key === "0123456789" ? null : key;
}

export type Answers = { role: BusinessRole | null; teamSize: TeamSize | null; businessType: BusinessType | null; businessTypeOther: string | null; website: string | null };
export const NO_ANSWERS: Answers = { role: null, teamSize: null, businessType: null, businessTypeOther: null, website: null };
export type AnswerProblems = { role?: string; teamSize?: string; businessType?: string; businessTypeOther?: string };
/** In the order they are asked. */
export const ANSWER_FIELDS = ["role", "teamSize", "businessType", "businessTypeOther"] as const;

/** Every answer that is missing. Someone without a business is only asked their role. */
export function answerProblems(a: { [K in keyof Answers]?: unknown }): AnswerProblems {
  if (!isRole(a.role)) return { role: "Choose the role that fits you best." };
  if (a.role === "none") return {};
  return {
    ...(isTeamSize(a.teamSize) ? {} : { teamSize: "Choose how many people work in the business." }),
    ...(isBusinessType(a.businessType) ? {} : { businessType: "Choose the kind of business." }),
    ...(a.businessType === "other" && letters(clean(a.businessTypeOther, OTHER_MAX)) < 2 ? { businessTypeOther: "Tell us what kind of business it is." } : {}),
  };
}

/** While someone fills in what was missing: only the messages already on screen that still apply. */
export function stillWrong(shown: AnswerProblems, a: Answers): AnswerProblems {
  const now = answerProblems(a);
  return Object.fromEntries(ANSWER_FIELDS.filter((f) => shown[f] && now[f]).map((f) => [f, now[f]]));
}

/**
 * Server side: reads the answers from a submitted form. A page still open
 * from before a question was added sends nothing for it, and isn't refused
 * over a question it never showed.
 */
export function readAnswers(body: { [K in keyof Answers]?: unknown } | null, fullName: string, companyName: string): { answers: Answers } | { problem: string } {
  if (body?.role === undefined) return { answers: NO_ANSWERS };
  const wrong = answerProblems(body);
  if (body.businessType === undefined) delete wrong.businessType;
  const problem = nameProblem(fullName) ?? companyProblem(companyName) ?? ANSWER_FIELDS.map((f) => wrong[f]).find(Boolean);
  if (problem) return { problem };
  const role = body.role as BusinessRole;
  if (role === "none") return { answers: { ...NO_ANSWERS, role } };
  const businessType = (body.businessType as BusinessType | undefined) ?? null;
  return { answers: { role, teamSize: body.teamSize as TeamSize, businessType, businessTypeOther: businessType === "other" ? clean(body.businessTypeOther, OTHER_MAX) : null, website: tidyWebsite(body.website) } };
}

// ---------- someone who writes again (Stage 62) ----------

/** live: a lead like any other. review: waiting for staff. disqualified: turned away. */
export type LeadState = "live" | "review" | "disqualified";
export type RepeatDecision = "new" | "attach" | "review";

/**
 * What to do with a form, given the leads already here under the same email
 * (or, when there are none, the same phone). Anyone still in play is kept as
 * one lead. Someone turned away before who now claims a qualifying role waits
 * for staff. Everyone else is a new lead.
 */
export function repeatRule(states: LeadState[], role: BusinessRole | null): RepeatDecision {
  if (states.includes("live") || states.includes("review")) return "attach";
  return states.includes("disqualified") && isQualified(role) ? "review" : "new";
}
