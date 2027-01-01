import { isVerusStaff } from "./roles";

export type NavEntry = {
  key: string;
  label: string;
  href: string;
  group: string;
  /** The owner only (verus_admin). The page still checks for itself. */
  adminOnly?: boolean;
  /** Other addresses that belong to this entry. */
  also?: string[];
};

/** The five steps of the business, numbered in the menu and on the Dashboard. Any other group has no number. */
export const NUMBERED_GROUPS = ["Marketing", "Acquisitions", "Delivery", "Clients", "Finance"] as const;
/** The entry at the top, under no heading. */
export const TOP_GROUP = "";
/** The one heading in grey: it isn't a step of the business. */
export const SETUP_GROUP = "Setup";

/**
 * The VERUS staff menu (Stage 70). Every one of these pages still checks the role itself (requireStaffPage).
 * Every sidebar entry lives HERE and nowhere else, in the order it shows.
 * Entries in a row with the same group sit under one heading. These pages are still
 * empty shells and stay out of the menu until they are built: /website-funnel-builds,
 * /client-health, /sop-library, /documents, /kpis.
 */
export const NAV_REGISTRY: NavEntry[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", group: TOP_GROUP },
  { key: "marketing", label: "Overview", href: "/marketing", group: "Marketing" },
  { key: "marketing-ads", label: "Ads", href: "/marketing/campaigns", group: "Marketing" },
  { key: "marketing-outreach", label: "Outreach", href: "/marketing/outreach", group: "Marketing" },
  { key: "marketing-follow-ups", label: "Follow-ups", href: "/marketing/follow-ups", group: "Marketing" },
  { key: "marketing-funnels", label: "Funnels", href: "/marketing/funnels", group: "Marketing" },
  { key: "marketing-traffic", label: "Traffic", href: "/marketing/traffic", group: "Marketing" },
  { key: "pipeline", label: "Pipeline", href: "/crm-pipeline", group: "Acquisitions", also: ["/organizations"] },
  { key: "conversations", label: "Conversations", href: "/conversations", group: "Acquisitions" },
  { key: "assessments", label: "Assessments", href: "/business-assessments", group: "Acquisitions" },
  { key: "proposals", label: "Proposals", href: "/proposals", group: "Acquisitions" },
  { key: "calls", label: "Calls", href: "/meetings", group: "Acquisitions" },
  { key: "builds", label: "Builds", href: "/build-packages", group: "Delivery" },
  { key: "projects", label: "Projects", href: "/projects", group: "Delivery" },
  { key: "tasks", label: "Tasks", href: "/tasks", group: "Delivery" },
  { key: "clients", label: "All clients", href: "/clients", group: "Clients" },
  { key: "billing", label: "Billing", href: "/subscriptions", group: "Clients" },
  { key: "support", label: "Support", href: "/support-tickets", group: "Clients" },
  { key: "finance", label: "Overview", href: "/finance", group: "Finance", adminOnly: true },
  { key: "finance-clients", label: "Income by client", href: "/finance/clients", group: "Finance", adminOnly: true },
  { key: "finance-costs", label: "Costs", href: "/finance/costs", group: "Finance", adminOnly: true },
  { key: "settings", label: "Settings", href: "/settings", group: SETUP_GROUP },
  { key: "assistant", label: "Assistant", href: "/settings/assistant", group: SETUP_GROUP, adminOnly: true },
  { key: "integrations", label: "Integrations", href: "/settings/integrations", group: SETUP_GROUP, adminOnly: true },
];

/** Everything a client login gets. */
const CLIENT_NAV: NavEntry[] = [
  { key: "home", label: "Home", href: "/dashboard", group: "Your build" },
  { key: "projects", label: "Projects", href: "/projects", group: "Your build" },
  { key: "meetings", label: "Meetings", href: "/meetings", group: "Your build" },
  { key: "support-tickets", label: "Support", href: "/support-tickets", group: "Your build" },
];

/** A login with no role, or whose access was removed, gets no menu at all. */
export function navFor(role: string | null | undefined): NavEntry[] {
  return isVerusStaff(role) ? NAV_REGISTRY.filter((e) => !e.adminOnly || role === "verus_admin") : role ? CLIENT_NAV : [];
}

/** The one entry to mark for an address: the longest match, so /marketing/outreach/123 lights Outreach and not the Marketing overview. */
export function activeKey(entries: Pick<NavEntry, "key" | "href" | "also">[], pathname: string): string | null {
  const hits = entries.flatMap((e) => [e.href, ...(e.also ?? [])].filter((h) => pathname === h || pathname.startsWith(`${h}/`)).map((h) => ({ key: e.key, length: h.length })));
  return hits.sort((a, b) => b.length - a.length)[0]?.key ?? null;
}
