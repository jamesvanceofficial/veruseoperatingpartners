"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";

/** For a proposal sent by hand. It never emails. */
export function MarkSentButton({ proposalId }: { proposalId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/proposals/${proposalId}/send`, { method: "POST" });
      if (res.ok) router.refresh();
      else setError((await res.json().catch(() => null))?.error ?? "That didn't save. Try again.");
    } catch {
      setError("That didn't save. Check your connection.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="secondary" loading={loading} onClick={handleClick}>
        Mark as sent
      </Button>
      {error ? <p role="alert" className="text-[12.5px] text-[var(--red)]">{error}</p> : null}
    </div>
  );
}
