import { isUuid } from "@/modules/automation/leads";
import { requireMarketing } from "@/modules/marketingOps/load";
import { oneParam } from "@/modules/marketingOps/period";
import { Screen } from "@/modules/marketingOps/ui/Screen";
import { listLists } from "@/modules/outreach/data";
import { AddProspectForm } from "@/modules/outreach/ui/AddProspectForm";
import { createClient } from "@/shared/supabase/server";

/** Stage 77 — one prospect, typed in by hand. */
export default async function NewProspectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const asked = oneParam((await searchParams).list);
  const lists = await listLists(await createClient());
  const list = isUuid(asked) ? lists.find((l) => l.id === asked) : undefined;
  return (
    <Screen title="Add a prospect" subtitle="A phone number or an email is enough. Adding someone sends nothing." path="" back={list ? { href: `/marketing/outreach/lists/${list.id}`, label: list.name } : { href: "/marketing/outreach/prospects", label: "Prospects" }}>
      <AddProspectForm lists={lists.map((l) => l.name)} list={list?.name} />
    </Screen>
  );
}
