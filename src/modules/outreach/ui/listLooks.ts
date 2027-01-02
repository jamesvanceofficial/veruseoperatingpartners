import type { ListStatus, OutreachList } from "../lists";

export const LIST_TONE: Record<ListStatus, "green" | "yellow" | "neutral"> = { new: "yellow", reviewed: "neutral", in_campaign: "green", archived: "neutral" };
type Count = "people" | "new" | "known" | "can_email" | "can_call" | "both_ways" | "blocked";
/** The same figures on the tab and on a list's own page. */
export const listCounts = (): { key: Count & keyof OutreachList; label: string }[] => [
  { key: "people", label: "People" }, { key: "can_email", label: "Can be emailed" }, { key: "can_call", label: "Can be called" }, { key: "both_ways", label: "Both" }, { key: "blocked", label: "Can't be contacted" }, { key: "new", label: "New to COMPASS" }, { key: "known", label: "Already known" },
];
