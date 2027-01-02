"use client";

import Link from "next/link";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";

export function ProspectActions({ id, tags, replied, unsubscribed, inCampaign, sharesPhone }: { sharesPhone: { id: string; name: string } | null; id: string; tags: string[]; replied: boolean; unsubscribed: boolean; inCampaign: boolean }) {
  const { busy, message, run } = useAction();
  const act = (action: string, more: Record<string, unknown> = {}, says?: string) => run(action, "POST", `/api/outreach/prospects/${id}`, { action, ...more }, says ? () => says : undefined);
  return (
    <Card className="flex flex-col gap-5">
      {sharesPhone ? (
        <div className="flex flex-col gap-3 rounded-[12px] border border-[color-mix(in_srgb,var(--mark)_45%,transparent)] p-4">
          <p className="text-[14.5px]">Phone number also belongs to <Link href={`/marketing/outreach/prospects/${sharesPhone.id}`} className="text-link">{sharesPhone.name}</Link>.</p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="primary" className="min-h-11" loading={busy === "merge"} disabled={busy !== null} onClick={() => window.confirm(`Merge ${sharesPhone.name} into this person? This one is kept, with the lists, calls and emails of both. This can't be undone.`) && act("merge", {}, "Merged. This is the one that stays.")}>Merge</Button>
            <Button type="button" className="min-h-11" loading={busy === "keep_both"} disabled={busy !== null} onClick={() => act("keep_both", {}, "Both stay as they are.")}>They are two people</Button>
          </div>
        </div>
      ) : null}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void act("replied", { text: new FormData(e.currentTarget).get("text") }, "Saved. Their outreach emails have stopped.");
        }}
      >
        <FormField label="They replied" htmlFor="reply-text" hint="Pasting what they wrote is optional. One click stops their emails and logs it.">
          <Textarea id="reply-text" name="text" rows={3} maxLength={5000} />
        </FormField>
        <Button type="submit" variant={replied ? "secondary" : "primary"} className="self-start" loading={busy === "replied"} disabled={busy !== null}>
          {replied ? "Log another reply" : "Replied"}
        </Button>
      </form>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void act("tags", { tags: new FormData(e.currentTarget).get("tags") }, "Tags saved.");
        }}
      >
        <div className="min-w-0 flex-1">
          <FormField label="Tags" htmlFor="prospect-tags">
            <Input id="prospect-tags" name="tags" defaultValue={tags.join(", ")} autoComplete="off" />
          </FormField>
        </div>
        <Button type="submit" loading={busy === "tags"} disabled={busy !== null}>
          Save tags
        </Button>
      </form>
      <div className="flex flex-wrap gap-3">
        {inCampaign ? (
          <Button type="button" loading={busy === "take_out"} disabled={busy !== null} onClick={() => act("take_out", {}, "They are out of the campaign.")}>
            Take out of the campaign
          </Button>
        ) : null}
        {unsubscribed ? null : (
          <Button type="button" variant="ghost" loading={busy === "unsubscribe"} disabled={busy !== null} onClick={() => window.confirm("Stop all contact with them for good, by email and by phone? This can't be undone here.") && act("unsubscribe", {}, "They won't be contacted again.")}>
            Unsubscribe them
          </Button>
        )}
      </div>
      <ActionMessage message={message} />
    </Card>
  );
}
