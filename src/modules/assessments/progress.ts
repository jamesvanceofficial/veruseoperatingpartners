// Browser only. Stage 67: the free assessment's answers so far, kept on the server under the form's own token.

/** Question id -> 0 to 3, or null for "doesn't apply". */
export type Progress = { answers: Record<string, number | null>; position: number };

const URL = "/api/public/scan/progress";
let last: Promise<unknown> = Promise.resolve();

/** One at a time and in order, so an older answer never lands on top of a newer one. Tried again twice: the site may be restarting. */
export function saveProgress(token: string, progress: Progress): void {
  const body = JSON.stringify({ token, ...progress });
  last = last.then(async () => {
    for (const wait of [0, 4000, 12_000]) {
      if (wait) await new Promise((done) => setTimeout(done, wait));
      const res = await fetch(URL, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body }).catch(() => null);
      if (res && res.status < 500) return;
    }
  });
}

export async function loadProgress(token: string): Promise<Progress | null> {
  const res = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, read: true }) }).catch(() => null);
  const payload = (await res?.json().catch(() => null)) as { data?: Progress | null } | null;
  return payload?.data ?? null;
}
