"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { enrollText, type EnrollResult } from "./CampaignControls";

/** Wraps the list: one change to everyone ticked in it. */
export function ProspectBulk({ campaigns, lists, children }: { campaigns: { id: string; name: string }[]; lists: string[]; children: React.ReactNode }) {
  const { busy, message, run } = useAction();
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ?? "";
        void run<EnrollResult & { changed: number }>(action, "POST", "/api/outreach/prospects", { action, ids: form.getAll("prospect"), campaign: form.get("campaign"), tag: form.get("tag"), list: form.get("list") }, (r) => (action === "campaign" ? enrollText(r) : action === "list" ? `${r.changed} on the list now.` : `${r.changed} changed.`));
      }}
    >
      <fieldset className="glass-panel flex flex-col gap-4 p-5">
        <legend className="sr-only">With the ones you tick</legend>
        <p className="text-[14px] text-[var(--muted)]">Tick prospects below, then choose what to do with them.</p>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <FormField label="Campaign" htmlFor="bulk-campaign">
                <Select id="bulk-campaign" name="campaign">
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <Button type="submit" value="campaign" loading={busy === "campaign"} disabled={busy !== null}>
              Add
            </Button>
          </div>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <FormField label="Tag" htmlFor="bulk-tag">
                <Input id="bulk-tag" name="tag" autoComplete="off" />
              </FormField>
            </div>
            <Button type="submit" value="tag" loading={busy === "tag"} disabled={busy !== null}>
              Add tag
            </Button>
          </div>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <FormField label="List" htmlFor="bulk-list">
                <Input id="bulk-list" name="list" list="bulk-lists" autoComplete="off" />
                <datalist id="bulk-lists">
                  {lists.map((l) => (
                    <option key={l} value={l} />
                  ))}
                </datalist>
              </FormField>
            </div>
            <Button type="submit" value="list" loading={busy === "list"} disabled={busy !== null}>
              Add to list
            </Button>
          </div>
        </div>
        <ActionMessage message={message} />
      </fieldset>
      {children}
    </form>
  );
}
