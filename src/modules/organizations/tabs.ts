/** The sections of a business page, in order. */
export const SECTIONS = [
  { id: "next", label: "What to do next" },
  { id: "contacts", label: "Contacts" },
  { id: "assessment", label: "Free assessment" },
  { id: "full-assessment", label: "Full assessment" },
  { id: "calls", label: "Calls and meetings" },
  { id: "conversations", label: "Conversations" },
  { id: "proposals", label: "Proposals" },
  { id: "payments", label: "Payments" },
  { id: "build", label: "Build and projects" },
  { id: "support", label: "Support and subscription" },
  { id: "history", label: "Notes and history" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

/** Before Stage 65 each of these was a page of its own. The old addresses land on the right section. */
const OLD_PAGES: Record<string, SectionId> = {
  contacts: "contacts",
  logins: "contacts",
  opportunities: "next",
  assessments: "assessment",
  meetings: "calls",
  "build-packages": "build",
  projects: "build",
  tasks: "build",
  subscription: "support",
  "support-tickets": "support",
};

export const businessUrl = (orgId: string, section?: SectionId): string => `/organizations/${orgId}${section ? `#${section}` : ""}`;
/** Where an old company page goes now. */
export const oldPageUrl = (orgId: string, page: string): string => businessUrl(orgId, OLD_PAGES[page]);
