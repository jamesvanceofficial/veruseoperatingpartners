"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { attachList, enrollText } from "./CampaignControls";

type List = { id: string; name: string; builtFor: string | null; archived: boolean; needsReview: boolean; /** What was on the screen: people added later still need a look. */ seenUpTo: string | null; people: number };
const noun = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;

/** Everything that can be done with a list. None of it sends anything. */
export function ListActions({ list, campaigns, lists }: { list: List; campaigns: { id: string; name: string; running: boolean }[]; lists: { id: string; name: string }[] }) {
  const action = useAction();
  const { busy, message, run } = action;
  const url = `/api/outreach/lists/${list.id}`;
  const act = <T,>(action: string, body: Record<string, unknown>, says: (r: T) => string) => run<T>(action, "POST", url, { action, ...body }, says);
  const value = (e: React.FormEvent<HTMLFormElement>, key: string) => String(new FormData(e.currentTarget).get(key) ?? "");
  const off = busy !== null;
  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        {list.needsReview ? <Button type="button" variant="primary" loading={busy === "reviewed"} disabled={off} onClick={() => act("reviewed", { seen: list.seenUpTo }, () => "Marked as reviewed.")}>Mark as reviewed</Button> : null}
        <a href={`${url}/export`} download className={buttonClassName({ variant: "secondary" })}>Export as a file</a>
        {list.archived ? (
          <Button type="button" loading={busy === "restore"} disabled={off} onClick={() => act("restore", {}, () => "Back among your lists.")}>Bring it back</Button>
        ) : (
          <Button type="button" loading={busy === "archive"} disabled={off} onClick={() => act("archive", {}, () => "Archived. Nobody was removed from COMPASS.")}>Archive</Button>
        )}
      </div>
      {list.archived ? null : (
        <div className="grid grid-cols-1 gap-5 border-t border-[var(--hairline)] pt-5 lg:grid-cols-2">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void attachList(action, url, { action: "attach", campaign: value(e, "campaign") }, (r) => `${enrollText(r)} Nothing is sent until the campaign is launched.`); }}>
            <div className="min-w-0 flex-1 basis-56">
              <FormField label="Attach to a campaign" htmlFor="attach" hint="This sends nothing. Launching stays your click. A running campaign has to be paused first.">
                <Select id="attach" name="campaign" required defaultValue="">
                  <option value="" disabled>Choose a campaign</option>
                  {campaigns.map((c) => <option key={c.id} value={c.id} disabled={c.running}>{c.name}{c.running ? " (running)" : ""}</option>)}
                </Select>
              </FormField>
            </div>
            <Button type="submit" variant="primary" loading={busy === "attach"} disabled={off || !list.people}>Attach</Button>
          </form>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); const into = value(e, "into"); const to = lists.find((l) => l.id === into)?.name; if (window.confirm(`Merge "${list.name}" into "${to}"? Everyone on it joins that list, with the results so far, and this list is archived.`)) void act<{ added: number }>("merge", { into }, (r) => `Merged. ${noun(r.added)} joined "${to}".`); }}>
            <div className="min-w-0 flex-1 basis-56">
              <FormField label="Merge into another list" htmlFor="merge" hint="Someone on both stays on it once.">
                <Select id="merge" name="into" required defaultValue="">
                  <option value="" disabled>{lists.length ? "Choose a list" : "There is no other list"}</option>
                  {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </Select>
              </FormField>
            </div>
            <Button type="submit" loading={busy === "merge"} disabled={off || !lists.length}>Merge</Button>
          </form>
          <form className="flex flex-wrap items-end gap-3 lg:col-span-2" onSubmit={(e) => { e.preventDefault(); void act("rename", { name: value(e, "name"), built_for: value(e, "built_for") }, () => "Saved."); }}>
            <div className="min-w-0 flex-1 basis-56"><FormField label="Name" htmlFor="list-name"><Input id="list-name" name="name" required maxLength={80} defaultValue={list.name} /></FormField></div>
            <div className="min-w-0 flex-[2] basis-56"><FormField label="What it was built for" htmlFor="list-for" hint="The call script says it out loud: &quot;I work with roofing owners on ...&quot;"><Input id="list-for" name="built_for" maxLength={300} defaultValue={list.builtFor ?? ""} placeholder="missed calls and slow follow-up" /></FormField></div>
            <Button type="submit" loading={busy === "rename"} disabled={off}>Save</Button>
          </form>
        </div>
      )}
      <ActionMessage message={message} />
    </Card>
  );
}

/** Wraps the table of people: takes the ticked ones off the list. */
export function RemoveFromList({ id, children }: { id: string; children: React.ReactNode }) {
  const { busy, message, run } = useAction();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const ids = new FormData(e.currentTarget).getAll("person");
        void run<{ removed: number }>("remove", "POST", `/api/outreach/lists/${id}`, { action: "remove", ids }, (r) => `${noun(r.removed)} taken off the list. They stay in COMPASS.`);
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={busy === "remove"} disabled={busy !== null}>Remove the ticked from this list</Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}
