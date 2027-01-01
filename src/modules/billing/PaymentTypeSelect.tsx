"use client";

import { SaveSelect } from "@/shared/ui/SaveSelect";

/** How a client pays, chosen by staff. Left alone, COMPASS works it out from their payments. */
export function PaymentTypeSelect({ orgId, name, value, options }: { orgId: string; name: string; value: string; options: { value: string; label: string }[] }) {
  return <SaveSelect label={`How ${name} pays`} value={value} options={options} url={`/api/organizations/${orgId}/payment-type`} body={(type) => ({ type })} className="max-w-[210px]" />;
}
