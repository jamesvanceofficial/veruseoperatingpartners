import { isVerusStaff } from "./roles";

export type NavEntry = {
  key: string;
  label: string;
  href: string;
  group: string;
  /** Hidden from client logins. The page itself must still check the role (requireStaffPage). */
  staffOnly?: boolean;
};

/** Sections whose page is still an empty shell. They sit in one collapsed group at the bottom, for VERUS staff only. */
export const NOT_BUILT_GROUP = "Not built yet";

/**
 * Every sidebar entry lives HERE and nowhere else, in the order it shows.
 * Entries in a row with the same group sit under one heading. When a section
 * under "Not built yet" gets built, move it to its own group: Website &
 * Funnel Builds to Delivery, Client Health to Clients, the rest to Library.
 */
export const NAV_REGISTRY: NavEntry[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", group: "Overview" },
  { key: "marketing", label: "Overview", href: "/marketing", staffOnly: true, group: "Marketing" },
  { key: "marketing-campaigns", label: "Campaigns", href: "/marketing/campaigns", staffOnly: true, group: "Marketing" },
  { key: "marketing-funnels", label: "Funnels", href: "/marketing/funnels", staffOnly: true, group: "Marketing" },
  { key: "marketing-leads", label: "Leads", href: "/marketing/leads", staffOnly: true, group: "Marketing" },
  { key: "marketing-traffic", label: "Traffic", href: "/marketing/traffic", staffOnly: true, group: "Marketing" },
  { key: "crm-pipeline", label: "CRM Pipeline", href: "/crm-pipeline", staffOnly: true, group: "Sales" },
  { key: "organizations", label: "Organizations", href: "/organizations", group: "Sales" },
  { key: "business-assessments", label: "Business Assessments", href: "/business-assessments", group: "Sales" },
  { key: "proposals", label: "Proposals", href: "/proposals", staffOnly: true, group: "Sales" },
  { key: "build-packages", label: "Build Packages", href: "/build-packages", group: "Delivery" },
  { key: "projects", label: "Projects", href: "/projects", group: "Delivery" },
  { key: "tasks", label: "Tasks", href: "/tasks", group: "Delivery" },
  { key: "meetings", label: "Meetings", href: "/meetings", group: "Delivery" },
  { key: "subscriptions", label: "Subscriptions", href: "/subscriptions", group: "Clients" },
  { key: "support-tickets", label: "Support Tickets", href: "/support-tickets", group: "Clients" },
  { key: "settings", label: "Settings", href: "/settings", staffOnly: true, group: "Settings" },
  { key: "website-funnel-builds", label: "Website & Funnel Builds", href: "/website-funnel-builds", staffOnly: true, group: NOT_BUILT_GROUP },
  { key: "client-health", label: "Client Health", href: "/client-health", staffOnly: true, group: NOT_BUILT_GROUP },
  { key: "sop-library", label: "SOP Library", href: "/sop-library", staffOnly: true, group: NOT_BUILT_GROUP },
  { key: "documents", label: "Documents", href: "/documents", staffOnly: true, group: NOT_BUILT_GROUP },
  { key: "kpis", label: "KPIs", href: "/kpis", staffOnly: true, group: NOT_BUILT_GROUP },
];

/** What a client login calls its own sections: "Sales" and "Clients" are VERUS's words, not theirs. */
const CLIENT_GROUPS: Record<string, string> = { Sales: "Your company", Delivery: "Your build", Clients: "Support" };
const CLIENT_LABELS: Record<string, string> = { organizations: "Company", "business-assessments": "Assessments" };

export function navFor(role: string | null | undefined): NavEntry[] {
  if (isVerusStaff(role)) return NAV_REGISTRY;
  return NAV_REGISTRY.filter((e) => !e.staffOnly).map((e) => ({ ...e, group: CLIENT_GROUPS[e.group] ?? e.group, label: CLIENT_LABELS[e.key] ?? e.label }));
}

/** The one entry to mark for an address: the longest match, so /marketing/leads/123 lights Leads and not the Marketing overview. */
export function activeKey(entries: Pick<NavEntry, "key" | "href">[], pathname: string): string | null {
  const hits = entries.filter((e) => pathname === e.href || pathname.startsWith(`${e.href}/`));
  return hits.sort((a, b) => b.href.length - a.href.length)[0]?.key ?? null;
}
