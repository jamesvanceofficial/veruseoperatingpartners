// Pure. Why a business is Lost, Disqualified, in Nurture or waiting for review: in plain words, with who or what set it and when.
import { isDisqualified } from "./moves";

export type LastMove = { reason: string | null; /** true = a rule, false = a person, null = before this was recorded. */ automatic: boolean | null; by: string | null; at: string };
export type StatusReason = { label: "Disqualified" | "Lost" | "Nurture" | "Needs review"; tone: "red" | "yellow"; /** The whole sentence. */ text: string; who: string; at: string | null; automatic: boolean };

const plain = (reason: string | null | undefined) => (reason ?? "").replace(/^disqualified:?\s*/i, "").replace(/[\s.]+$/, "").trim();

export function statusReason(deal: { stage: string | null; lost_reason: string | null }, move: LastMove | null, review?: { reason: string; at: string } | null): StatusReason | null {
  if (review) return { label: "Needs review", tone: "yellow", text: `Needs review: ${plain(review.reason)}.`, who: "Set automatically", at: review.at, automatic: true };
  const label = isDisqualified(deal) ? "Disqualified" : deal.stage === "lost" ? "Lost" : deal.stage === "nurture" ? "Nurture" : null;
  if (!label) return null;
  const automatic = move?.automatic === true;
  // The reason on the record is the one staff can correct; the history has the one for Nurture.
  const why = (deal.stage === "lost" ? plain(deal.lost_reason) : "") || plain(move?.reason) || "no reason was recorded";
  return {
    label,
    tone: label === "Nurture" ? "yellow" : "red",
    text: `${label}${automatic ? " automatically" : ""}: ${why}.`,
    who: automatic ? "Set automatically" : move?.by ? `Set by ${move.by}` : move?.automatic === false ? "Set by hand" : "Who set it wasn't recorded",
    at: move?.at ?? null,
    automatic,
  };
}

const RANK = (stage: string) => (stage === "lost" ? 2 : stage === "nurture" ? 1 : 0);
/** The pipeline record that says where a business stands: the newest live one, else in Nurture, else Lost. */
export function mainRecord<T extends { stage: string; created_at: string }>(records: T[]): T | null {
  return [...records].sort((a, b) => RANK(a.stage) - RANK(b.stage) || b.created_at.localeCompare(a.created_at))[0] ?? null;
}
