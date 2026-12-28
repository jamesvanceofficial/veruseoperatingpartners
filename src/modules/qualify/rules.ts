// Pure, and safe in the browser. The two questions on the lead forms (Stage
// 61), who counts as qualified, and the checks on a name and a company.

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

export const isRole = (v: unknown): v is BusinessRole => ROLES.includes(v as BusinessRole);
export const isTeamSize = (v: unknown): v is TeamSize => TEAM_SIZES.includes(v as TeamSize);
export const roleLabel = (v: string | null | undefined): string | null => (isRole(v) ? ROLE_LABELS[v] : null);
export const teamSizeLabel = (v: string | null | undefined): string | null => (isTeamSize(v) ? TEAM_SIZE_LABELS[v] : null);

/** The one rule. null: never asked (the /contact form, a direct booking, or a lead from before Stage 61). */
export function isQualified(role: BusinessRole | null): boolean | null {
  return role === null ? null : role === "owner" || role === "manager";
}
export const NOT_QUALIFIED_ROLES: readonly BusinessRole[] = ROLES.filter((r) => !isQualified(r));
export const NOT_QUALIFIED_REASON = "not a business owner or manager";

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

export type Answers = { role: BusinessRole | null; teamSize: TeamSize | null };

export function answerProblems(role: unknown, teamSize: unknown): { role?: string; teamSize?: string } {
  if (!isRole(role)) return { role: "Choose the role that fits you best." };
  if (role !== "none" && !isTeamSize(teamSize)) return { teamSize: "Choose how many people work in the business." };
  return {};
}

/** Server side: reads the two answers from a submitted form. A form that never asks sends no role at all. */
export function readAnswers(body: { role?: unknown; teamSize?: unknown } | null, fullName: string, companyName: string): { answers: Answers } | { problem: string } {
  if (body?.role === undefined) return { answers: { role: null, teamSize: null } };
  const wrong = answerProblems(body.role, body.teamSize);
  const problem = nameProblem(fullName) ?? companyProblem(companyName) ?? wrong.role ?? wrong.teamSize;
  if (problem) return { problem };
  const role = body.role as BusinessRole;
  return { answers: { role, teamSize: role === "none" ? null : (body.teamSize as TeamSize) } };
}
