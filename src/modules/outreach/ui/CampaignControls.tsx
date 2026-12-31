"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Select } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { NamedList } from "../data";
import type { Campaign } from "../types";

export type EnrollResult = { added: number; left: Record<string, number> };
export const enrollText = (r: EnrollResult) => [`${r.added} added.`, ...Object.entries(r.left).map(([why, n]) => `${n} left out: ${why}.`)].join(" ");

/** Who is in the campaign, and starting and stopping it. Launching is the owner's alone. */
export function CampaignControls({ campaign, waiting, lists, problems, isOwner }: { campaign: Pick<Campaign, "id" | "name" | "status">; waiting: number; lists: NamedList[]; problems: string[]; isOwner: boolean }) {
  const { busy, message, run } = useAction();
  const status = (action: "launch" | "pause" | "resume") => run(action, "POST", `/api/outreach/campaigns/${campaign.id}/status`, { action });
  const start = campaign.status === "draft" ? "launch" : "resume";
  return (
    <Card className="flex flex-col gap-5">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run<EnrollResult>("enroll", "POST", `/api/outreach/campaigns/${campaign.id}/enroll`, { list: new FormData(e.currentTarget).get("list") }, enrollText);
        }}
      >
        <div className="w-full sm:w-80">
          <FormField label="Add everyone on a list" htmlFor="enroll-list" hint={lists.length ? undefined : "No list yet. Import prospects first."}>
            <Select id="enroll-list" name="list" required disabled={!lists.length} defaultValue="">
              <option value="" disabled>
                Choose a list
              </option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <Button type="submit" loading={busy === "enroll"} disabled={busy !== null || !lists.length}>
          Add to this campaign
        </Button>
      </form>
      <div className="flex flex-col gap-3 border-t border-[var(--hairline)] pt-5">
        {campaign.status === "running" ? (
          <Button type="button" className="self-start" loading={busy === "pause"} disabled={busy !== null || !isOwner} onClick={() => status("pause")}>
            Pause campaign
          </Button>
        ) : (
          <>
            <Button type="button" variant="primary" className="self-start" loading={busy === start} disabled={busy !== null || problems.length > 0 || !isOwner} onClick={() => window.confirm(`${start === "launch" ? "Launch" : "Resume"} "${campaign.name}"? Real emails go out to ${waiting} ${waiting === 1 ? "person" : "people"}.`) && status(start)}>
              {start === "launch" ? "Launch campaign" : "Resume campaign"}
            </Button>
            {problems.length ? (
              <ul className="flex max-w-[80ch] flex-col gap-1 text-[14px] text-[var(--muted)]">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
          </>
        )}
        {isOwner ? null : <p className="text-[14px] text-[var(--muted)]">Only the VERUS admin can launch, pause or resume a campaign.</p>}
      </div>
      <ActionMessage message={message} />
    </Card>
  );
}
