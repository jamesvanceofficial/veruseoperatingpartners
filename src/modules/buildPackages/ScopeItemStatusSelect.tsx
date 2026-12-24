"use client";

import { SaveSelect } from "@/shared/ui/SaveSelect";
import { SCOPE_ITEM_STATUSES, SCOPE_ITEM_STATUS_LABELS, type ScopeItemStatus } from "./labels";

export function ScopeItemStatusSelect({ buildPackageId, itemId, status }: { buildPackageId: string; itemId: string; status: ScopeItemStatus }) {
  return (
    <SaveSelect
      label="Scope item status"
      value={status}
      url={`/api/build-packages/${buildPackageId}/scope-items/${itemId}`}
      body={(next) => ({ status: next })}
      options={SCOPE_ITEM_STATUSES.map((value) => ({ value, label: SCOPE_ITEM_STATUS_LABELS[value] }))}
      className="w-full min-w-[140px]"
    />
  );
}
