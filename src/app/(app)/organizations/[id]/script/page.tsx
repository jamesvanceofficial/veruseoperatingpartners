import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { getScript } from "@/modules/callScript/data";
import { SHEET_FIELDS } from "@/modules/callScript/script";
import { known } from "@/modules/callScript/ui/known";
import { Say } from "@/modules/callScript/ui/Say";
import { getBusiness } from "@/modules/opportunities/pipeline";
import { businessUrl } from "@/modules/organizations/tabs";
import { formatLongDate } from "@/shared/format";
import { ownerToday } from "@/shared/ownerTime";
import { requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { PrintButton } from "@/shared/ui/PrintButton";

export const metadata = { title: "Call script" };

/** Stage 72 — the same script, clean on paper, with room to write. */
export default async function PrintScriptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const admin = createAdminClient();
  const business = await getBusiness(admin, id);
  if (!business) notFound();
  const { script, facts, sheet } = await getScript(admin, id);
  const title = "text-[15px] font-semibold text-[var(--text)]";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={businessUrl(id, "script")} className="back-link">← {business.name}</Link>
        <PrintButton>Print</PrintButton>
      </div>
      <article className="client-report print-doc mx-auto flex w-full max-w-[820px] flex-col gap-6 text-[15px] leading-relaxed text-[var(--text)]">
        <div>
          <h1 className="text-[26px] leading-tight">Call script: {business.name}</h1>
          <p className="mt-1 text-[14px] text-[var(--muted)]">{[facts.contactName, formatLongDate(ownerToday())].filter(Boolean).join(", ")}</p>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 border-y border-[var(--hairline)] py-3 sm:grid-cols-2">
          {known(facts, new Date()).map(([label, value]) => (
            <div key={label}><dt className="inline text-[14px] text-[var(--muted)]">{label}: </dt><dd className="inline text-[14px]">{value}</dd></div>
          ))}
        </dl>
        <p className={title}>Goal: {script.goal}</p>
        <ol className="flex flex-col gap-4">
          {script.steps.map((s, i) => (
            <li key={s.title} className="cr-avoid-break flex flex-col gap-1.5">
              <h2 className={title}>{i + 1}. {s.title}</h2>
              {s.lines.map((l) => <p key={l.say}>{l.when ? <span className="text-[var(--muted)]">{l.when}: </span> : null}<Say say={l.say} sheet={sheet} /></p>)}
            </li>
          ))}
        </ol>
        <section className="cr-avoid-break flex flex-col gap-4">
          <h2 className={title}>Write down during the call</h2>
          {SHEET_FIELDS.map((f) => <p key={f.key} className="border-b border-[var(--hairline)] pb-7"><span className="text-[var(--muted)]">{f.label}: </span>{sheet[f.key]}</p>)}
        </section>
        <section className="flex flex-col gap-3">
          <h2 className={title}>When they push back</h2>
          {script.push.map((x) => <p key={x.they} className="cr-avoid-break"><span className="font-semibold">&ldquo;{x.they}&rdquo;</span> <Say say={x.say} sheet={sheet} /></p>)}
        </section>
        <section className="cr-avoid-break flex flex-col gap-3">
          <h2 className={title}>No answer</h2>
          <p><span className="text-[var(--muted)]">Voicemail: </span>{script.voicemail}</p>
          <p><span className="text-[var(--muted)]">Then text: </span>{script.text}</p>
        </section>
      </article>
    </>
  );
}
