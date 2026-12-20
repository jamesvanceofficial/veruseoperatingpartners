// A calendar invite (RFC 5545), written by hand: one event, no dependency.
import { CALL_MINUTES } from "./settings";

export type Invite = {
  uid: string;
  sequence: number;
  startsAt: string;
  title: string;
  description: string;
  organizer: { name: string; email: string };
  attendee: { name: string; email: string };
  cancelled?: boolean;
};

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const param = (s: string) => `"${s.replace(/["\r\n]/g, "")}"`;

/** Lines over 75 bytes must be folded onto continuation lines. */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  for (const ch of line) {
    if (Buffer.byteLength(current + ch) > 73) {
      out.push(current);
      current = "";
    }
    current += ch;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function buildInvite(i: Invite): string {
  const start = new Date(i.startsAt);
  const end = new Date(start.getTime() + CALL_MINUTES * 60_000);
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//VERUS Operating Partners//Booking//EN",
      "CALSCALE:GREGORIAN",
      `METHOD:${i.cancelled ? "CANCEL" : "REQUEST"}`,
      "BEGIN:VEVENT",
      `UID:${i.uid}`,
      `SEQUENCE:${i.sequence}`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${text(i.title)}`,
      `DESCRIPTION:${text(i.description)}`,
      `ORGANIZER;CN=${param(i.organizer.name)}:mailto:${i.organizer.email}`,
      `ATTENDEE;CN=${param(i.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=${i.cancelled ? "DECLINED" : "ACCEPTED"};RSVP=FALSE:mailto:${i.attendee.email}`,
      `STATUS:${i.cancelled ? "CANCELLED" : "CONFIRMED"}`,
      "TRANSP:OPAQUE",
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
