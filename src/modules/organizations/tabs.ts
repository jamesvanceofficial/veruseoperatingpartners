/** The sections of a business page, in order (Stage 70). */
export const SECTIONS = [
  { id: "next", label: "What to do next" },
  { id: "script", label: "Call script" },
  { id: "follow-up", label: "Follow-up plan" },
  { id: "conversation", label: "Conversation" },
  { id: "timeline", label: "What has happened" },
  { id: "about", label: "About this business" },
  { id: "assessment", label: "Assessment" },
  { id: "calls", label: "Calls" },
  { id: "proposal", label: "Proposal" },
  { id: "payments", label: "Payments" },
  { id: "build", label: "Build" },
  { id: "support", label: "Support" },
  { id: "notes", label: "Notes" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

/** Before Stage 65 each of these was a page of its own. The old addresses land on the right section. */
const OLD_PAGES: Record<string, SectionId> = {
  contacts: "about",
  logins: "about",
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
