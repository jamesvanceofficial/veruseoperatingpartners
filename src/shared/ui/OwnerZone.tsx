"use client";

import { setOwnerZone } from "@/shared/ownerTime";

/** Gives the browser the owner's time zone before anything inside it formats a date. */
export function OwnerZone({ zone, children }: { zone: string; children: React.ReactNode }) {
  setOwnerZone(zone);
  return children;
}
