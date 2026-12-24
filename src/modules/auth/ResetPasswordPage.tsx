"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/shared/supabase/client";
import { FormField, Input } from "@/shared/ui/FormField";
import { Button } from "@/shared/ui/Button";

export function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/update-password`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (resetError) {
        setError(resetError.message);
        return;
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong sending the reset email.");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="glass-panel w-full max-w-md p-6 sm:p-8">
        <h1 className="text-[28px] leading-tight text-[var(--text)]">Check your email</h1>
        <p className="mt-2 text-[14px] text-[var(--muted)]">
          If an account exists for {email}, a password reset link is on its way. Open it in this same browser.
        </p>
        <Link href="/login" className="focus-ring mt-4 inline-flex min-h-11 items-center rounded-[8px] text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="glass-panel flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
      <div>
        <h1 className="text-[28px] leading-tight text-[var(--text)]">Reset your password</h1>
        <p className="mt-1.5 text-[14px] text-[var(--muted)]">We&apos;ll email you a link to set a new one.</p>
      </div>

      <FormField label="Email" htmlFor="email">
        <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </FormField>

      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}

      <Button type="submit" variant="primary" loading={loading} className="btn-lg mt-1 w-full">
        Send reset link
      </Button>

      <Link href="/login" className="focus-ring flex min-h-11 items-center justify-center rounded-[8px] text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
        Back to sign in
      </Link>
    </form>
  );
}
