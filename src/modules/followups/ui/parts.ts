import type { Tone } from "@/shared/ui/Badge";
import type { LeadStep } from "../data";

export const STATE_WORDS: Record<LeadStep["state"], { label: string; tone: Tone }> = {
  scheduled: { label: "Scheduled", tone: "neutral" },
  paused: { label: "Paused", tone: "yellow" },
  off: { label: "Plan is off", tone: "neutral" },
  writing: { label: "Being written", tone: "neutral" },
  waiting: { label: "Waiting for approval", tone: "yellow" },
  approved: { label: "Approved, going out", tone: "accent" },
  sent: { label: "Sent", tone: "green" },
  skipped: { label: "Skipped", tone: "neutral" },
};
