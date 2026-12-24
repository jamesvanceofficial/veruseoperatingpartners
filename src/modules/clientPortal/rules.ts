// Pure. What a client login may see (Stage 58). The database says the same thing on its own (migration 0067): keep the two together.
import { isVerusStaff, type Profile } from "@/shared/roles";

/** The company a client login belongs to, or null for staff and for a login with no access. The only source of a client's org id. */
export function clientOrgOf(profile: Profile | null | undefined): string | null {
  return profile && !isVerusStaff(profile.role) && !profile.access_removed_at ? profile.org_id : null;
}

/** Sales calls and VERUS's own reviews are not theirs to read. */
export const HIDDEN_MEETING_TYPES = ["discovery_call", "internal_verus_review"];
export const meetingIsForClient = (m: { org_id: string | null; opportunity_id: string | null; meeting_type: string }, orgId: string) => m.org_id === orgId && m.opportunity_id === null && !HIDDEN_MEETING_TYPES.includes(m.meeting_type);

/** The client report is theirs once the full assessment is finished and VERUS has released it. */
export const reportIsForClient = (a: { org_id: string; assessment_type: string; status: string; pricing_released: boolean | null }, orgId: string) => a.org_id === orgId && a.assessment_type === "full" && a.status === "completed" && a.pricing_released === true;

export const TICKET_WORDS: Record<string, string> = { new: "Received", open: "In progress", waiting_on_client: "Waiting for your reply", resolved: "Resolved", closed: "Closed" };
export const TASK_WORDS: Record<string, string> = { open: "To do", in_progress: "In progress", blocked: "On hold", complete: "Done" };
export const PROJECT_WORDS: Record<string, string> = { not_started: "Not started", in_progress: "In progress", on_hold: "On hold", complete: "Done" };
