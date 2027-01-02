import type { ListStatus, OutreachList } from "../lists";

export const LIST_TONE: Record<ListStatus, "green" | "yellow" | "neutral"> = { new: "yellow", reviewed: "neutral", in_campaign: "green", archived: "neutral" };
type Count = "people" | "new" | "known" | "with_email" | "with_phone" | "blocked";
/** The same six figures on the tab and on a list's own page. */
export const listCounts = (): { key: Count & keyof OutreachList; label: string }[] => [
  { key: "people", label: "People" }, { key: "new", label: "New to COMPASS" }, { key: "known", label: "Already known" }, { key: "with_email", label: "With email" }, { key: "with_phone", label: "With phone" }, { key: "blocked", label: "Can't be contacted" },
];
