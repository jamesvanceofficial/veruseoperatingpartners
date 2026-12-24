"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/shared/supabase/client";
import { safeNext } from "@/shared/validate";
import { FormField, Input } from "@/shared/ui/FormField";
import { Button } from "@/shared/ui/Button";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      router.push(safeNext(searchParams.get("next")));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="glass-panel flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
      <div>
        <h1 className="text-[28px] leading-tight text-[var(--text)]">Sign in to COMPASS</h1>
        <p className="mt-1.5 text-[14px] text-[var(--muted)]">VERUS OPERATING PARTNERS LLC</p>
      </div>

      <FormField label="Email" htmlFor="email">
        <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </FormField>
      <FormField label="Password" htmlFor="password">
        <Input
          id="password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </FormField>

      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}

      <Button type="submit" variant="primary" loading={loading} className="btn-lg mt-1 w-full">
        Sign in
      </Button>

      <Link href="/reset-password" className="focus-ring flex min-h-11 items-center justify-center rounded-[8px] text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
        Forgot your password?
      </Link>
    </form>
  );
}

export function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
