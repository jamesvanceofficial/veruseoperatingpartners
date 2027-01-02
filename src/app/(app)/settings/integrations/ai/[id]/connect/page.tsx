import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { getAiConnection } from "@/modules/integrations/ai/connections";
import { CopyInstructions } from "@/modules/integrations/ai/CopyInstructions";
import { connectGuide, guideText, type Block } from "@/modules/integrations/ai/guide";
import { requireAdminPage } from "@/shared/session";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { createAdminClient } from "@/shared/supabase/admin";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Connect an AI | COMPASS", robots: { index: false } };

function Show({ b }: { b: Block }) {
  if (b.kind === "h1") return <h2 className="border-t border-[var(--hairline)] pt-6 text-[20px] font-semibold first:border-0 first:pt-0">{b.text}</h2>;
  if (b.kind === "h2") return <h3 className="pt-3 text-[16px] font-semibold">{b.text}</h3>;
  if (b.kind === "p") return <p className="max-w-[85ch] text-[14.5px] leading-relaxed">{b.text}</p>;
  if (b.kind === "code") return <pre className="max-w-full whitespace-pre-wrap rounded-[10px] bg-[var(--ground)] px-4 py-3 text-[13.5px] leading-relaxed [overflow-wrap:anywhere]"><code>{b.text}</code></pre>;
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-[14.5px] sm:grid-cols-[minmax(130px,auto)_1fr]">
      {b.rows.map((r) => (
        <div key={r.name} className="contents">
          <dt className="font-semibold [overflow-wrap:anywhere]">{r.name}</dt>
          <dd className="mb-2 min-w-0 text-[var(--muted)] [overflow-wrap:anywhere] sm:mb-0">{r.about}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Stage 76 — everything an AI needs to connect, on one screen, to copy, and as a PDF. Never the key. */
export default async function ConnectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const c = isUuid(id) ? await getAiConnection(createAdminClient(), id) : null;
  if (!c) notFound();
  const blocks = connectGuide(c, SITE_URL);
  return (
    <PageShell title={`Connect ${c.name}`} subtitle="Copy the instructions into the AI and give it the key. The key isn't on this page." actions={<LinkButton href={`/settings/integrations/ai/${id}`} variant="ghost">Key, limits and log</LinkButton>}>
      <div className="flex flex-wrap items-center gap-3">
        <CopyInstructions text={guideText(blocks)} />
        <a href={`/api/integrations/ai/${id}/pdf`} download className={buttonClassName({ variant: "secondary" })}>Download as PDF</a>
      </div>
      <Card className="flex min-w-0 flex-col gap-4">{blocks.map((b, i) => <Show key={i} b={b} />)}</Card>
    </PageShell>
  );
}
