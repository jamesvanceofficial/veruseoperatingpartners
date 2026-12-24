"use client";

import { SaveSelect } from "@/shared/ui/SaveSelect";
import { STATUS_LABELS } from "./labels";
import { SUBSCRIPTION_STATUSES, type SubscriptionStatus } from "./types";

export function SubscriptionStatusControl({ subscriptionId, status }: { subscriptionId: string; status: SubscriptionStatus }) {
  return (
    <SaveSelect label="Subscription status" value={status} url={`/api/subscriptions/${subscriptionId}`} body={(next) => ({ status: next })} options={SUBSCRIPTION_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }))} className="w-full" />
  );
}
