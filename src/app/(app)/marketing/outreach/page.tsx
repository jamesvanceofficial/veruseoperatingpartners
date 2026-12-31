import Link from "next/link";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Panel, Quiet, Screen } from "@/modules/marketingOps/ui/Screen";
import { getFigures, listCampaigns } from "@/modules/outreach/campaigns";
import { outreachProvider, sendingLock } from "@/modules/outreach/provider";
import { getOutreachSettings } from "@/modules/outreach/settings";
import type { Figures } from "@/modules/outreach/types";
import { LockNote, OutreachTabs } from "@/modules/outreach/ui/OutreachTabs";
import { formatNumber } from "@/shared/format";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";

const COLUMNS = [
  ["prospects", "Prospects"],
  ["sent", "Sent"],
  ["delivered", "Delivered"],
  ["bounced", "Bounced"],
  ["unsubscribed", "Unsub\u00adscribed"],
  ["replies", "Replies"],
  ["optIns", "Opt-ins"],
  ["qualified", "Qualified leads"],
  ["booked", "Calls booked"],
  ["clients", "Clients"],
] as const;
type Key = (typeof COLUMNS)[number][0];

/** Nobody in it: nothing to count. Nothing sent: what comes of sending isn't zero, it hasn't happened. */
const shown = (f: Pick<Figures, Key>, key: Key) => (key === "prospects" ? f.prospects > 0 : f.sent > 0 || f[key] > 0);

export default async function OutreachPage() {
  await requireMarketing();
  const supabase = await createClient();
  const [figures, campaigns, settings, lock] = await Promise.all([getFigures(supabase), listCampaigns(supabase), getOutreachSettings(supabase), sendingLock(outreachProvider())]);
  const total = Object.fromEntries(COLUMNS.map(([key]) => [key, figures.reduce((n, f) => n + f[key], 0)])) as Pick<Figures, Key>;
  const paused = campaigns.filter((c) => c.status === "paused" && c.pause_reason);
  return (
    <Screen title="Outreach" subtitle="Emails to people who haven't written to us yet. They stay out of the pipeline until they reply or send a form." path="/marketing/outreach">
      <OutreachTabs now="campaigns" />
      <LockNote lock={lock} />
      <Panel title="All campaigns" note="Each person counts once in every column.">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-5">
          {COLUMNS.map(([key, label]) => (
            <div key={key} className="flex flex-col-reverse justify-end gap-1">
              <dd className="text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums">{shown(total, key) ? formatNumber(total[key]) : "—"}</dd>
              <dt className="text-[14px] text-[var(--muted)]">{label}</dt>
            </div>
          ))}
        </dl>
      </Panel>
      {figures.length ? (
        <Table
          label="Campaigns"
          dense
          rows={figures}
          columns={[
            {
              key: "name",
              header: "Campaign",
              sort: (f) => f.name,
              render: (f) => (
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/marketing/outreach/campaigns/${f.id}`} className="text-link font-semibold">
                    {f.name}
                  </Link>
                  <Badge tone={f.status === "running" ? "green" : f.status === "paused" ? "yellow" : "neutral"}>{f.status === "running" ? "Running" : f.status === "paused" ? "Paused" : "Draft"}</Badge>
                </span>
              ),
            },
            ...COLUMNS.map(([key, label]) => ({ key, header: label, align: "right" as const, sort: (f: Figures) => (shown(f, key) ? f[key] : null), render: (f: Figures) => (shown(f, key) ? formatNumber(f[key]) : "—") })),
          ]}
        />
      ) : (
        <Panel title="No campaigns"><Quiet>The four draft campaigns come with the Stage 64 database migration.</Quiet></Panel>
      )}
      {paused.map((c) => (
        <p key={c.id} className="text-[14.5px]">
          <strong className="font-semibold">{c.name}</strong>: {c.pause_reason} <LocalTime value={c.paused_at} />
        </p>
      ))}
      <p className="text-[14px] text-[var(--muted)]">
        {settings.daily_start} emails a day to start, {settings.weekly_step} more each week, up to {settings.daily_max}. Change this in <Link href="/settings#outreach" className="text-link">Settings</Link>.
        {settings.last_run_at ? <> The sending job last ran: <LocalTime value={settings.last_run_at} />.</> : null}
      </p>
    </Screen>
  );
}
