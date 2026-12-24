"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/shared/supabase/client";
import { FormField, Input } from "@/shared/ui/FormField";
import { Button } from "@/shared/ui/Button";
import { LinkButton } from "@/shared/ui/LinkButton";

export function UpdatePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // null while the emailed link is being checked; false when it didn't sign anyone in.
  // An invite carries a one-time code. It is spent when they press the button, not on opening, so a mail scanner can't use it up.
  const [invite, setInvite] = useState<{ token_hash: string; type: "invite" | "recovery" } | null>(null);
  const [linkWorks, setLinkWorks] = useState<boolean | null>(null);

  useEffect(() => {
    const check = async () => {
      const { auth } = createClient();
      // A link sent from the Supabase dashboard carries the sign-in after the #; the browser client only picks up its own kind (?code=).
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const code = hash.get("invite");
      if (code) {
        setInvite({ token_hash: code, type: hash.get("type") === "recovery" ? "recovery" : "invite" });
        return setLinkWorks(true);
      }
      const [access_token, refresh_token] = [hash.get("access_token"), hash.get("refresh_token")];
      if (access_token && refresh_token) {
        window.history.replaceState(null, "", window.location.pathname);
        await auth.setSession({ access_token, refresh_token });
      }
      const { data } = await auth.getUser();
      setLinkWorks(Boolean(data.user));
    };
    check().catch(() => setLinkWorks(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      if (invite) {
        const { error: inviteError } = await supabase.auth.verifyOtp(invite);
        if (inviteError) {
          setLinkWorks(false);
          return;
        }
        // Signed in from here on: a second try (say, a password that was refused) must not spend the code again.
        setInvite(null);
        window.history.replaceState(null, "", window.location.pathname);
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong updating your password.");
    } finally {
      setLoading(false);
    }
  }

  if (linkWorks === false) {
    return (
      <div className="glass-panel flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
        <div>
          <h1 className="text-[28px] leading-tight text-[var(--text)]">This link doesn&apos;t work any more</h1>
          <p className="mt-2 text-[14px] text-[var(--muted)]">
            A password link works once, for a short time, and only in the browser where you asked for it. Ask for a new one and open it on this device. If VERUS sent it to you as an invite, reply to that email for a new one.
          </p>
        </div>
        <LinkButton href="/reset-password" variant="primary" className="btn-lg w-full">
          Get a new link
        </LinkButton>
        <Link href="/login" className="focus-ring flex min-h-11 items-center justify-center rounded-[8px] text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="glass-panel flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
      <div>
        <h1 className="text-[28px] leading-tight text-[var(--text)]">Set a new password</h1>
      </div>

      <FormField label="New password" htmlFor="password">
        <Input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </FormField>
      <FormField label="Confirm password" htmlFor="confirm">
        <Input id="confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </FormField>

      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}

      <Button type="submit" variant="primary" loading={loading} disabled={linkWorks === null} className="btn-lg mt-1 w-full">
        Set password &amp; continue
      </Button>
    </form>
  );
}
