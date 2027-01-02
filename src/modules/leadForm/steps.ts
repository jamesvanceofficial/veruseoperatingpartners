// Pure, and safe in the browser. The lead form, one question per screen (Stage 74): what is asked, in which
// order, and the short line that answers each choice. The choices themselves are in qualify/rules.ts.
// Every line is true and plain: no promise, no figure, and never that VERUS runs their company.
import { companyProblem, nameProblem, NO_ANSWERS, phoneKey, type Answers, type BusinessRole, type BusinessType, type TeamSize } from "../qualify/rules";

export const HURTS = ["leads", "jobs", "invoices", "me", "other"] as const;
export type Hurt = (typeof HURTS)[number];
export const HURT_LABELS: Record<Hurt, string> = {
  leads: "Leads have dried up",
  jobs: "Jobs are getting lost",
  invoices: "Invoices go out late",
  me: "Everything runs through me",
  other: "Something else",
};

export const HURT_REPLIES: Record<Hurt, string> = {
  leads: "When everyone is busy working, following up is the first thing to slip.",
  jobs: "That is usually a handoff problem, and it is fixable.",
  invoices: "That usually happens when the office is waiting on paperwork from the job.",
  me: "That usually means the answers live in your head and not in a system.",
  other: "Thank you. That tells us where to look first.",
};
export const ROLE_REPLIES: Record<BusinessRole, string> = {
  owner: "Then you feel every one of these problems first.",
  manager: "Then you see up close where the work gets stuck.",
  employee: "Good to know. You see the daily work up close.",
  none: "Thank you for telling us.",
};
export const TEAM_REPLIES: Record<TeamSize, string> = {
  "1": "So every call, job and invoice is on you.",
  "2-5": "At that size, everyone is covering more than one job.",
  "6-20": "That is often where texts and spreadsheets stop keeping up.",
  "21-50": "At that size, the work passes through a lot of hands.",
  "51+": "With a team that size, everyone needs to see the same information.",
};
export const TYPE_REPLIES: Record<BusinessType, string> = {
  construction: "Lots of moving parts, and most of them are out on a job site.",
  home_services: "Then scheduling and follow-up carry a lot of the day.",
  field_services: "Then the day depends on the right person getting to the right job.",
  security: "Then coverage and clean records matter on every shift.",
  transportation: "Then one late update can throw off the whole day.",
  healthcare: "Then the schedule and the front desk carry a lot.",
  professional: "Then your people's time is what you sell.",
  real_estate: "Then quick replies and clear next steps matter.",
  retail: "Then orders, stock and customers all have to line up.",
  manufacturing: "Then every order depends on the step before it.",
  restaurant: "Then every shift brings the same rush of details.",
  other: "Thank you. Every trade has its own way of working.",
};

export const STEP_COUNT = 7;
/** What the funnel calls a form that was sent: one past the last step. */
export const SENT = STEP_COUNT + 1;
export type StepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const QUESTIONS: Record<StepNumber, string> = {
  1: "What is hurting most right now?",
  2: "What is your role?",
  3: "How many people work in the business?",
  4: "What kind of business is it?",
  5: "What is the business called?",
  6: "And your name?",
  7: "Where should we send your results?",
};
/** For the funnel in COMPASS. */
export const STEP_NAMES: Record<StepNumber, string> = { 1: "What hurts", 2: "Role", 3: "Team size", 4: "Kind of business", 5: "Business name", 6: "Their name", 7: "Phone and email" };

export type FormState = Answers & { step: StepNumber; hurt: Hurt | null; hurtOther: string; companyName: string; fullName: string; email: string; phone: string };
export const NEW_FORM: FormState = { ...NO_ANSWERS, step: 1, hurt: null, hurtOther: "", companyName: "", fullName: "", email: "", phone: "" };

/** Someone without a business isn't asked about one. */
const asked = (role: BusinessRole | null): StepNumber[] => (role === "none" ? [1, 2, 6, 7] : [1, 2, 3, 4, 5, 6, 7]);
export const stepAfter = (f: Pick<FormState, "step" | "role">): StepNumber => asked(f.role).find((s) => s > f.step) ?? 7;
export const stepBefore = (f: Pick<FormState, "step" | "role">): StepNumber => asked(f.role).filter((s) => s < f.step).pop() ?? 1;

/** What hurts, in their words. */
export const hurtWords = (f: Pick<FormState, "hurt" | "hurtOther">): string => (f.hurt === "other" ? f.hurtOther.trim() : f.hurt ? HURT_LABELS[f.hurt] : "");
export const answersIn = (f: FormState): Answers => (f.role === "none" ? { ...NO_ANSWERS, role: "none" } : { role: f.role, teamSize: f.teamSize, businessType: f.businessType, businessTypeOther: f.businessType === "other" ? f.businessTypeOther : null, website: f.website });
/** A person without a business is filed under their own name. */
export const companyIn = (f: Pick<FormState, "role" | "companyName" | "fullName">): string => (f.role === "none" ? f.fullName : f.companyName).trim();

export type Problems = Partial<Record<"hurt" | "role" | "teamSize" | "businessType" | "companyName" | "fullName" | "email" | "phone", string>>;
export const emailOk = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());
/** What is missing or wrong on one step. */
export function problemsOn(step: StepNumber, f: FormState): Problems {
  const few = (v: string | null) => ((v ?? "").match(/\p{L}/gu) ?? []).length < 2;
  const is = (key: keyof Problems, text: string | null): Problems => (text ? { [key]: text } : {});
  switch (step) {
    case 1: return is("hurt", !f.hurt ? "Choose the one that hurts most." : f.hurt === "other" && few(f.hurtOther) ? "Tell us in a few words." : null);
    case 2: return is("role", f.role ? null : "Choose the role that fits you best.");
    case 3: return is("teamSize", f.teamSize ? null : "Choose how many people work in the business.");
    case 4: return is("businessType", !f.businessType ? "Choose the kind of business." : f.businessType === "other" && few(f.businessTypeOther) ? "Tell us what kind of business it is." : null);
    case 5: return is("companyName", companyProblem(f.companyName));
    case 6: return is("fullName", nameProblem(f.fullName));
    case 7: return { ...is("phone", f.phone.replace(/\D/g, "").length >= 7 ? null : "Enter a phone number we can call."), ...is("email", emailOk(f.email) ? null : "Enter an email we can reply to.") };
  }
}
/** The first step with something missing, so nobody lands on step 7 with a hole behind them. */
export const firstOpen = (f: FormState): StepNumber => asked(f.role).find((s) => Object.keys(problemsOn(s, f)).length) ?? 7;
/** Enough to reach them. Until then nothing they typed leaves the browser. */
export const canSaveStart = (f: FormState): boolean => f.step === 7 && (emailOk(f.email) || phoneKey(f.phone) !== null);

/** What the browser kept, checked before it is trusted. null: nothing usable. */
export function readForm(v: unknown): FormState | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const text = (k: string) => (typeof o[k] === "string" ? (o[k] as string).slice(0, 300) : "");
  const pick = <T extends string>(k: string, labels: Record<T, string>): T | null => (typeof o[k] === "string" && Object.hasOwn(labels, o[k] as string) ? (o[k] as T) : null);
  const f: FormState = {
    step: 1, hurt: pick("hurt", HURT_LABELS), hurtOther: text("hurtOther"), role: pick("role", ROLE_REPLIES), teamSize: pick("teamSize", TEAM_REPLIES), businessType: pick("businessType", TYPE_REPLIES),
    businessTypeOther: text("businessTypeOther") || null, website: text("website") || null, companyName: text("companyName"), fullName: text("fullName"), email: text("email"), phone: text("phone"),
  };
  const at = Number(o.step);
  const step = asked(f.role).includes(at as StepNumber) ? (at as StepNumber) : 1;
  return { ...f, step: Math.min(step, firstOpen(f)) as StepNumber };
}

/** The pain point an ad is about, from the ad's saved name. null: none of them. */
export function hurtOfAd(name: string | null | undefined): Hurt | null {
  const n = (name ?? "").toLowerCase();
  return /invoice|paid|billing/.test(n) ? "invoices" : /\bleads?\b.*(dri|dry|slow|gone)|dried up/.test(n) ? "leads" : /job|dispatch|whiteboard/.test(n) ? "jobs" : /through (me|you)|phone (never|won)|owner|day off/.test(n) ? "me" : null;
}
/** Nothing is preselected: the one from their ad only comes first. */
export const hurtOrder = (first: Hurt | null): Hurt[] => (first && first !== "other" ? [first, ...HURTS.filter((h) => h !== first)] : [...HURTS]);
