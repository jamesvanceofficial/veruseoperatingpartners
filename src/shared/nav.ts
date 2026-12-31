import { isVerusStaff } from "./roles";

export type NavEntry = {
  key: string;
  label: string;
  href: string;
  group: string;
  /** The owner only (verus_admin). The page still checks for itself. */
  adminOnly?: boolean;
};

/** Sections whose page is still an empty shell. They sit in one collapsed group at the bottom, for VERUS staff only. */
export const NOT_BUILT_GROUP = "Not built yet";

/**
 * The VERUS staff menu. Every one of these pages still checks the role itself (requireStaffPage).
 * Every sidebar entry lives HERE and nowhere else, in the order it shows.
 * Entries in a row with the same group sit under one heading. When a section
 * under "Not built yet" gets built, move it to its own group: Website &
 * Funnel Builds to Delivery, Client Health to Clients, the rest to Library.
 */
export const NAV_REGISTRY: NavEntry[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", group: "Overview" },
  { key: "marketing", label: "Overview", href: "/marketing", group: "Marketing" },
  { key: "marketing-campaigns", label: "Campaigns", href: "/marketing/campaigns", group: "Marketing" },
  { key: "marketing-funnels", label: "Funnels", href: "/marketing/funnels", group: "Marketing" },
  { key: "marketing-leads", label: "Leads", href: "/marketing/leads", group: "Marketing" },
  { key: "marketing-outreach", label: "Outreach", href: "/marketing/outreach", group: "Marketing" },
  { key: "marketing-traffic", label: "Traffic", href: "/marketing/traffic", group: "Marketing" },
  { key: "crm-pipeline", label: "CRM Pipeline", href: "/crm-pipeline", group: "Sales" },
  { key: "conversations", label: "Conversations", href: "/conversations", group: "Sales" },
  { key: "organizations", label: "Organizations", href: "/organizations", group: "Sales" },
  { key: "business-assessments", label: "Business Assessments", href: "/business-assessments", group: "Sales" },
  { key: "proposals", label: "Proposals", href: "/proposals", group: "Sales" },
  { key: "build-packages", label: "Build Packages", href: "/build-packages", group: "Delivery" },
  { key: "projects", label: "Projects", href: "/projects", group: "Delivery" },
  { key: "tasks", label: "Tasks", href: "/tasks", group: "Delivery" },
  { key: "meetings", label: "Meetings", href: "/meetings", group: "Delivery" },
  { key: "subscriptions", label: "Subscriptions", href: "/subscriptions", group: "Clients" },
  { key: "support-tickets", label: "Support Tickets", href: "/support-tickets", group: "Clients" },
  { key: "finance", label: "Overview", href: "/finance", group: "Finance", adminOnly: true },
  { key: "finance-clients", label: "Clients", href: "/finance/clients", group: "Finance", adminOnly: true },
  { key: "finance-costs", label: "Costs", href: "/finance/costs", group: "Finance", adminOnly: true },
  { key: "settings", label: "Settings", href: "/settings", group: "Settings" },
  { key: "assistant", label: "Assistant", href: "/settings/assistant", group: "Settings", adminOnly: true },
  { key: "integrations", label: "Integrations", href: "/settings/integrations", group: "Settings", adminOnly: true },
  { key: "website-funnel-builds", label: "Website & Funnel Builds", href: "/website-funnel-builds", group: NOT_BUILT_GROUP },
  { key: "client-health", label: "Client Health", href: "/client-health", group: NOT_BUILT_GROUP },
  { key: "sop-library", label: "SOP Library", href: "/sop-library", group: NOT_BUILT_GROUP },
  { key: "documents", label: "Documents", href: "/documents", group: NOT_BUILT_GROUP },
  { key: "kpis", label: "KPIs", href: "/kpis", group: NOT_BUILT_GROUP },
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

/** The one entry to mark for an address: the longest match, so /marketing/leads/123 lights Leads and not the Marketing overview. */
export function activeKey(entries: Pick<NavEntry, "key" | "href">[], pathname: string): string | null {
  const hits = entries.filter((e) => pathname === e.href || pathname.startsWith(`${e.href}/`));
  return hits.sort((a, b) => b.href.length - a.href.length)[0]?.key ?? null;
}
