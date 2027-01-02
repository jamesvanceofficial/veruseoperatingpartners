import { formatPhone } from "@/shared/phone";
import { zoneName } from "@/shared/ownerTime";
import { sayTime, whenWords, type Facts } from "../script";

/** What the record knows about them, in the order it helps on a call. */
export function known(f: Facts, now: Date): [string, string][] {
  const c = f.cold;
  const list: [string, string | null][] = [
    ["List", c?.list ?? null],
    ["Built for", c?.forWhat ?? null],
    ["Why they fit", c?.whyFit ?? null],
    ["Place", c?.place ?? null],
    [f.assessed ? "Took the assessment" : f.started ? "Started the form" : "Came in", f.cameAt ? whenWords(f.cameAt, f.zone, now).replace(/^on /, "").replace(/^[a-z]/, (c) => c.toUpperCase()) : null],
    ["Score", f.score === null ? null : `${f.score} of 100${f.band ? `, ${f.band}` : ""}`],
    ["Weakest areas", f.weakest.map((w) => `${w.name} ${Number.isInteger(w.score) ? w.score : w.score.toFixed(1)} of 10`).join(", ") || null],
    ["Ad they clicked", f.ad],
    ["What they wrote", f.hurts && `"${f.hurts}"`],
    ["Business", [f.businessTypeLabel, f.teamLabel && (/^(Just|More)/.test(f.teamLabel) ? f.teamLabel : `${f.teamLabel} people`)].filter(Boolean).join(", ") || null],
    ["Phone", f.phone && formatPhone(f.phone)],
    ["Open times", f.times.length ? `${f.times.map((t) => sayTime(t, f.zone, now)).join(" or ")}. ${f.zoneKnown ? (f.zone === f.ownerZone ? "Same time zone as yours" : `Their time, ${zoneName(f.zone)}. For you ${f.times.map((t) => sayTime(t, f.ownerZone, now)).join(" or ")}`) : `Your time, ${zoneName(f.ownerZone)}. We don't know theirs`}.` : "None in the next two weeks. Change your hours in Settings."],
  ];
  return list.filter((x): x is [string, string] => Boolean(x[1]));
}
