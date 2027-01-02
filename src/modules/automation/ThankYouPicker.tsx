"use client";

import { useSyncExternalStore } from "react";
import { BookingPicker, type Booker } from "./BookingPicker";
import { parseCarriedLead, readCarriedLead } from "@/modules/assessments/carryLead";
import { readLead, type RememberedLead } from "./rememberLead";

const subscribe = () => () => {};

/** The slot picker for the lead who just sent a form, on the thank-you page and (Stage 74) on /book. Opened any other way, it asks for their details too. */
export function ThankYouPicker({ heading }: { heading?: string }) {
  // undefined on the server and during hydration, so the picker mounts once, as the right kind of visitor.
  const stored = useSyncExternalStore<string | null | undefined>(subscribe, readLead, () => undefined);
  if (stored === undefined) return <div className="lead-form slot-loading">Loading open times...</div>;
  const lead = stored ? (JSON.parse(stored) as RememberedLead) : null;
  // Someone who was a lead already gets no private link from a public form: their own details are filled in instead.
  const typed = lead ? null : parseCarriedLead(readCarriedLead());
  const booker: Booker = lead ? { kind: "lead", token: lead.token, needsPhone: lead.needsPhone } : { kind: "new", details: typed ? { fullName: typed.fullName, companyName: typed.companyName, email: typed.email, phone: typed.phone } : undefined };
  return <BookingPicker booker={booker} heading={heading} />;
}
