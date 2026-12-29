// Pure. Reads a proposal's editable text into the blocks the document shows
// (Stage 60). Nothing staff typed is ever lost: a line that fits no slot is
// kept as plain text in the same place. The one exception is "Can be added",
// where a line that says VERUS won't do something is left out on purpose.

const clean = (text: string | null) => (text ?? "").replace(/\r\n/g, "\n");
const BULLET = /^[•*✓-]\s*/;
/** One entry per line, without its bullet. */
export const linesOf = (text: string | null): string[] => clean(text).split("\n").map((l) => l.trim().replace(BULLET, "").trim()).filter(Boolean);
const blocksOf = (text: string | null) => clean(text).split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);

export type WeakArea = { name: string | null; score: number | null; intro: string[]; cost: string | null; fix: string | null };

/** "#1 Operations (3.6 / 10)", then its lines. */
export function weakAreasFrom(text: string | null): WeakArea[] {
  return blocksOf(text).map((lines) => {
    const head = lines[0].match(/^(?:#\d+\s+)?(.+?)\s*\(\s*(\d+(?:\.\d+)?)\s*\/\s*10\s*\)$/);
    const area: WeakArea = { name: head?.[1] ?? null, score: head ? Math.min(Number(head[2]), 10) : null, intro: [], cost: null, fix: null };
    for (const line of head ? lines.slice(1) : lines) {
      const cost = line.match(/^what it (?:typically )?costs(?: you| a business your size)?\s*:\s*(.+)$/i);
      const fix = line.match(/^what (?:we would fix first|we fix|fixing it involves)\s*:\s*(.+)$/i);
      if (cost && !area.cost) area.cost = cost[1];
      else if (fix && !area.fix) area.fix = fix[1];
      else area.intro.push(line);
    }
    return area;
  });
}

export type DocPhase = { name: string; weeks: { from: number; to: number } | null; items: string[]; youGet: string | null; notes: string[] };

/** "Operations Build (Weeks 2-4)", its "• item" lines and its "What you get:" line. */
export function docPhasesFrom(text: string | null): DocPhase[] {
  return blocksOf(text).map((lines, i) => {
    const head = BULLET.test(lines[0]) ? null : lines[0];
    const weeks = head?.match(/\(weeks?\s+(\d+)(?:\s*[-–]\s*(\d+))?\)\s*$/i);
    const from = weeks ? Number(weeks[1]) : 0;
    const phase: DocPhase = { name: (weeks ? head!.slice(0, weeks.index) : (head ?? "")).trim() || `Phase ${i + 1}`, weeks: weeks ? { from, to: Math.max(from, Number(weeks[2] ?? weeks[1])) } : null, items: [], youGet: null, notes: [] };
    for (const line of head ? lines.slice(1) : lines) {
      const get = line.match(/^(?:what )?you get\s*:\s*(.+)$/i);
      if (get && !phase.youGet) phase.youGet = get[1];
      else if (BULLET.test(line)) phase.items.push(line.replace(BULLET, ""));
      else phase.notes.push(line);
    }
    return phase;
  });
}

/** Total weeks, only when every phase says which weeks it takes. */
export const totalWeeksOf = (phases: DocPhase[]): number | null => (phases.length && phases.every((p) => p.weeks) ? Math.max(...phases.map((p) => p.weeks!.to)) : null);

/** Words that would tell a client VERUS won't do something. */
const REFUSAL = /\b(no(?!-)|not|never|none|won['’]t|don['’]t|doesn['’]t|can['’]?t|cannot|isn['’]t|aren['’]t|without|exclud\w*|exclusions?|unavailable|unsupported)\b/i;
const REFUSAL_LABEL = /^(?:not included|excluded|excludes|exclusions?|does not include|doesn['’]t include)\s*[:–—-]\s*/i;

/** The excluded list as things that can be added. */
export function canBeAdded(text: string | null): string[] {
  return linesOf(text)
    .map((l) => l.replace(REFUSAL_LABEL, "").replace(/\s*[–—-]\s*that['’]s custom\.?$/i, "").trim())
    .filter((l) => l && !REFUSAL.test(l));
}

const OLD_STEPS = ["Sign this proposal.", "We schedule the kickoff call.", "Foundation & Scope Lock begins."];
export const NEXT_STEPS = ["Accept this proposal.", "We schedule your kickoff within two business days.", "Week 1 begins."];
/** The steps after signing. A proposal still holding the wording used before Stage 60 shows today's. */
export function nextStepsFrom(text: string | null): string[] {
  const lines = linesOf(text).map((l) => l.replace(/^\d+[.)]\s*/, ""));
  return !lines.length || lines.join("\n") === OLD_STEPS.join("\n") ? NEXT_STEPS : lines;
}
