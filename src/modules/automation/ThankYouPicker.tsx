"use client";

import { useSyncExternalStore } from "react";
import { BookingPicker, type Booker } from "./BookingPicker";
import { readLead, type RememberedLead } from "./rememberLead";

const subscribe = () => () => {};

/** The slot picker for the lead who just sent a form. Opened any other way, it asks for their details too. */
export function ThankYouPicker() {
  // undefined on the server and during hydration, so the picker mounts once, as the right kind of visitor.
  const stored = useSyncExternalStore<string | null | undefined>(subscribe, readLead, () => undefined);
  if (stored === undefined) return <div className="lead-form slot-loading">Loading open times...</div>;
  const lead = stored ? (JSON.parse(stored) as RememberedLead) : null;
  const booker: Booker = lead ? { kind: "lead", token: lead.token, needsPhone: lead.needsPhone } : { kind: "new" };
  return <BookingPicker booker={booker} />;
}
