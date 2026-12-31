"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };
export type ActionMessage = { ok: boolean; text: string } | null;

/** One button's request: what is busy, and what came of it in words. The page's data is loaded again after a change. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<ActionMessage>(null);

  async function run<T = Record<string, unknown>>(name: string, method: "POST" | "PATCH" | "DELETE", url: string, body?: unknown, says?: (data: T) => string | ActionMessage): Promise<ActionResult<T>> {
    setBusy(name);
    setMessage(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).catch(() => null);
    const payload = (await res?.json().catch(() => null)) as { data?: T; error?: string } | null;
    setBusy(null);
    if (!res?.ok || !payload || payload.data === undefined) {
      const error = payload?.error ?? "That didn't go through. Check your connection and try again.";
      setMessage({ ok: false, text: error });
      return { ok: false, error };
    }
    const said = says?.(payload.data);
    setMessage(typeof said === "string" ? { ok: true, text: said } : (said ?? null));
    router.refresh();
    return { ok: true, data: payload.data };
  }
  return { busy, message, setMessage, run };
}
