"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/shared/ui/cn";
import { Badge } from "@/shared/ui/Badge";
import { Select } from "@/shared/ui/FormField";
import { formatCurrency, formatDate } from "@/shared/format";
import { StatusNote } from "./StatusNote";
import { PIPELINE_STAGES, STAGE_LABELS, STAGE_TONE, type PipelineStage } from "./labels";
import type { OpportunityListRow } from "./types";

function groupByStage(rows: OpportunityListRow[]): Record<PipelineStage, OpportunityListRow[]> {
  const grouped = Object.fromEntries(PIPELINE_STAGES.map((s) => [s, [] as OpportunityListRow[]])) as Record<PipelineStage, OpportunityListRow[]>;
  for (const row of rows) grouped[row.stage]?.push(row);
  return grouped;
}

/** Native HTML5 drag-and-drop — no library needed. A drop calls the stage-move endpoint, which is what actually writes to opportunity_stage_history; a failed move reverts the optimistic local state. */
export function KanbanBoard({ rows, todayIso }: { rows: OpportunityListRow[]; todayIso: string }) {
  const router = useRouter();
  const [board, setBoard] = useState<Record<PipelineStage, OpportunityListRow[]>>(() => groupByStage(rows));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New rows from the server (a filter changed, a card was saved elsewhere) replace the board; without this it kept showing the first list it ever got.
  const [shownRows, setShownRows] = useState(rows);
  if (rows !== shownRows) {
    setShownRows(rows);
    setBoard(groupByStage(rows));
  }

  async function moveCard(id: string | null, targetStage: PipelineStage) {
    setDraggingId(null);
    if (!id) return;

    let sourceStage: PipelineStage | null = null;
    for (const stage of PIPELINE_STAGES) {
      if (board[stage].some((r) => r.id === id)) {
        sourceStage = stage;
        break;
      }
    }
    if (!sourceStage || sourceStage === targetStage) return;

    const moved = board[sourceStage].find((r) => r.id === id);
    if (!moved) return;

    // Lost and Nurture always say why.
    let reason = "";
    if (targetStage === "lost" || targetStage === "nurture") {
      reason = window.prompt(`Why does ${moved.orgName} go to ${STAGE_LABELS[targetStage]}?`)?.trim() ?? "";
      if (!reason) return;
    }

    const previousBoard = board;
    setBoard({
      ...board,
      [sourceStage]: board[sourceStage].filter((r) => r.id !== id),
      [targetStage]: [...board[targetStage], { ...moved, stage: targetStage }],
    });
    setError(null);

    try {
      const res = await fetch(`/api/opportunities/${id}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: targetStage, reason }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        setBoard(previousBoard);
        setError(payload.error ?? "That business wasn't moved.");
        return;
      }
      router.refresh();
    } catch {
      setBoard(previousBoard);
      setError("That business wasn't moved. Check your connection and try again.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}
      {/* Escapes the page's own padding (.bleed-x cancels it exactly) so the
          board uses the full content width beside the sidebar, then
          reapplies that same padding as scroll-content inset — column one
          still lines up with the page's other content, but the row can
          scroll well past where the padded content would have stopped, and
          the browser's native horizontal scrollbar sits directly under it. */}
      <div className="bleed-x">
        <div className="flex gap-4 snap-x overflow-x-auto px-[var(--page-pad)] pb-4 [scroll-padding-inline:var(--page-pad)]">
          {PIPELINE_STAGES.map((stage) => {
            const cards = board[stage];
            const stageValue = cards.reduce((sum, c) => sum + Number(c.expected_value ?? 0), 0);
            return (
              <div
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => moveCard(draggingId, stage)}
                className="glass-panel flex w-[min(80vw,300px)] shrink-0 snap-start flex-col gap-2.5 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={STAGE_TONE[stage]}>{STAGE_LABELS[stage]}</Badge>
                  <span className="text-[12.5px] text-[var(--muted)]">{cards.length}</span>
                </div>
                <p className="font-tabular text-[12.5px] text-[var(--muted)]">{formatCurrency(stageValue)}</p>

                <div className="flex flex-col gap-2">
                  {cards.map((card) => {
                    const overdue = Boolean(card.next_action_date && card.next_action_date < todayIso);
                    const dueToday = card.next_action_date === todayIso;
                    return (
                      <div
                        key={card.id}
                        draggable
                        onDragStart={() => setDraggingId(card.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className={cn(
                          "glass-panel row-hover-lift flex cursor-grab rounded-[14px]! flex-col gap-1.5 p-3.5 text-left active:cursor-grabbing",
                          draggingId === card.id && "opacity-40"
                        )}
                      >
                        <Link href={`/organizations/${card.org_id}`} draggable={false} className="text-[15px] font-semibold text-[var(--text)] hover:text-[var(--accent-text)]">
                          {card.orgName}
                        </Link>
                        {card.status ? <span className="flex flex-col items-start gap-1"><Badge tone={card.status.tone}>{card.status.label}</Badge><StatusNote status={card.status} /></span> : null}
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-tabular text-[14px] text-[var(--accent-text)]">{formatCurrency(card.expected_value)}</span>
                          {card.ownerName ? <span className="text-[12.5px] text-[var(--muted)]">{card.ownerName}</span> : null}
                        </div>
                        {card.next_action ? (
                          <div className="flex items-center gap-1.5">
                            <Badge tone={overdue ? "red" : dueToday ? "yellow" : "neutral"}>
                              {card.next_action_date ? formatDate(card.next_action_date) : "No date"}
                            </Badge>
                            <span className="truncate text-[12.5px] text-[var(--muted)]">{card.next_action}</span>
                          </div>
                        ) : null}
                        {/* The way to move a card without dragging: phones, tablets and the keyboard. */}
                        <Select aria-label={`Stage of ${card.orgName}`} value={card.stage} onChange={(e) => moveCard(card.id, e.target.value as PipelineStage)} className="mt-1">
                          {PIPELINE_STAGES.map((s) => (
                            <option key={s} value={s}>
                              {STAGE_LABELS[s]}
                            </option>
                          ))}
                        </Select>
                      </div>
                    );
                  })}
                  {cards.length === 0 ? <p className="py-2 text-center text-[12.5px] text-[var(--muted)]">None</p> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
