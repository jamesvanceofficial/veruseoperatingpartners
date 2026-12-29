"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { FormField, Input, Textarea } from "@/shared/ui/FormField";

/** After signing, and every time the signed proposal is opened again. */
export function AcceptedNotice({ paymentUrl, payLabel, paid }: { paymentUrl: string | null; payLabel: string; paid?: boolean }) {
  return (
    <div className="pd-card pd-card-large no-print flex flex-col items-start gap-4">
      <p role="status" className="pd-proof-name">Thank you. This proposal is accepted.</p>
      <p className="pd-lead">
        {paid ? "Your first payment has arrived. Next is your kickoff call." : paymentUrl ? "The next step is your payment. Then we set your kickoff call." : "We'll be in touch to set your kickoff call and go over payment."} We email you a copy of the link to this page.
      </p>
      {paymentUrl && !paid ? (
        <a href={paymentUrl} className={buttonClassName({ variant: "primary", className: "btn-lg" })}>
          {payLabel}
        </a>
      ) : null}
    </div>
  );
}

/** The signing block. `preview` is the staff view: the same block, switched off. */
export function ProposalAcceptDeclineWidget({ token, payLabel, preview }: { token: string; payLabel: string; preview?: boolean }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [outcome, setOutcome] = useState<"accepted" | "declined" | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [signedName, setSignedName] = useState("");
  const [signedTitle, setSignedTitle] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(e: React.FormEvent, what: "accept" | "decline") {
    e.preventDefault();
    if (what === "accept" && !signedName.trim()) return setError("Enter your full name to accept.");
    setSubmitting(true);
    setError(null);
    const res = await fetch(`/api/public/proposal/${token}/${what}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(what === "accept" ? { signedName, signedTitle } : { reason }),
    }).catch(() => null);
    const payload = await res?.json().catch(() => null);
    setSubmitting(false);
    if (!res?.ok) return setError(payload?.error ?? "That didn't go through. Check your connection and try again.");
    setPaymentUrl(payload?.data?.paymentUrl ?? null);
    setOutcome(what === "accept" ? "accepted" : "declined");
    router.refresh(); // the signature and the real payment dates above
  }

  if (outcome === "accepted") return <AcceptedNotice paymentUrl={paymentUrl} payLabel={payLabel} />;
  if (outcome === "declined") return <DeclinedNotice />;

  return (
    <div className="pd-card pd-card-large no-print">
      {declining ? (
        <form onSubmit={(e) => answer(e, "decline")} className="flex flex-col gap-5">
          <h3 className="pd-card-title">Decline this proposal</h3>
          <FormField label="Reason (optional)" htmlFor="reason">
            <Textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormField>
          {error ? <p role="alert" className="text-[var(--red)]">{error}</p> : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="secondary" loading={submitting}>Confirm decline</Button>
            <Button type="button" variant="ghost" onClick={() => { setDeclining(false); setError(null); }}>Back</Button>
          </div>
        </form>
      ) : (
        <form onSubmit={(e) => answer(e, "accept")}>
          <fieldset disabled={preview} className="flex min-w-0 flex-col gap-6">
            <h3 className="pd-proof-name">Accept this proposal</h3>
            {preview ? <p className="text-[15px] text-[var(--muted)]">Only the client can sign, on the private link.</p> : null}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <FormField label="Full name" htmlFor="signedName">
                <Input id="signedName" autoComplete="name" value={signedName} onChange={(e) => setSignedName(e.target.value)} required maxLength={200} />
              </FormField>
              <FormField label="Title" htmlFor="signedTitle">
                <Input id="signedTitle" autoComplete="organization-title" value={signedTitle} onChange={(e) => setSignedTitle(e.target.value)} maxLength={200} />
              </FormField>
            </div>
            {error ? <p role="alert" className="text-[var(--red)]">{error}</p> : null}
            <div className="flex flex-col items-start gap-4">
              <Button type="submit" variant="primary" className="btn-lg max-sm:w-full" loading={submitting}>Accept proposal</Button>
              <button type="button" onClick={() => { setDeclining(true); setError(null); }} className="min-h-11 text-[15px] text-[var(--muted)] underline underline-offset-4 enabled:hover:text-[var(--text)]">Decline this proposal</button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}

export function DeclinedNotice() {
  return (
    <div className="pd-card pd-card-large no-print">
      <p role="status" className="pd-card-title">This proposal is declined.</p>
      <p className="mt-2">Thank you for telling us. You can close this page.</p>
    </div>
  );
}

/** The bar at the bottom of the private link: what it costs, and the way to the signing block. Steps aside while that block is on screen. */
export function AcceptBar({ build, price, start }: { build: string; price: string; start: string | null }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const block = document.getElementById("respond");
    if (!block) return;
    const watch = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting || entry.boundingClientRect.top < 0));
    watch.observe(block);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="pd-acceptbar no-print" data-hidden={hidden || undefined} inert={hidden}>
      <p className="min-w-0">
        <strong className="block truncate text-[16px] text-[var(--text)]">{price}<span className="max-sm:hidden"> · {build}</span></strong>
        {start ? <span className="block truncate text-[14px] text-[var(--muted)]">{start} to get started</span> : null}
      </p>
      <a href="#respond" className={buttonClassName({ variant: "primary", className: "shrink-0" })}>Accept proposal</a>
    </div>
  );
}
