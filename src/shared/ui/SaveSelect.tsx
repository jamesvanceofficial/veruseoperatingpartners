"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Select } from "./FormField";

/** Saves one change and says, in words, what went wrong when it can't: null means it saved. */
export async function saveChange(url: string, method: "PATCH" | "DELETE" | "POST", body?: Record<string, unknown>): Promise<string | null> {
  try {
    const res = await fetch(url, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    if (res.ok) return null;
    const payload = await res.json().catch(() => ({}));
    return payload.error ?? "That didn't save. Try again.";
  } catch {
    return "That didn't save. Check your connection and try again.";
  }
}

/** A select that saves as soon as it's changed. If the save fails it goes back to the old value and shows why. */
export function SaveSelect<V extends string>({
  label,
  value,
  options,
  url,
  body,
  className,
}: {
  label: string;
  value: V;
  options: { value: V; label: string }[];
  url: string;
  body: (next: V) => Record<string, unknown>;
  className?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(value);
  const [shown, setShown] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Changed elsewhere (another control, a refresh): show the new value.
  if (value !== saved) {
    setSaved(value);
    setShown(value);
  }

  async function change(next: V) {
    setShown(next);
    setSaving(true);
    setError(null);
    const problem = await saveChange(url, "PATCH", body(next));
    setSaving(false);
    if (problem) {
      setShown(saved);
      setError(problem);
    } else {
      router.refresh();
    }
  }

  return (
    <span className="flex flex-col gap-1">
      <Select aria-label={label} value={shown} disabled={saving} onChange={(e) => change(e.target.value as V)} className={className}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      {error ? (
        <span role="alert" className="text-[13px] text-[var(--red)]">
          {error}
        </span>
      ) : null}
    </span>
  );
}
