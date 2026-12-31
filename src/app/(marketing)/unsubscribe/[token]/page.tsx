import { BookingStage } from "@/modules/automation/BookingStage";
import { StopEmails } from "@/modules/automation/StopEmails";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = {
  ...pageMetadata({ title: "Unsubscribe | VERUS Operating Partners", description: "Stop email from VERUS.", path: "/book", noindex: true }),
  referrer: "no-referrer" as const,
};

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <BookingStage title="Stop our emails." lead="This takes your address off our list for good.">
      <StopEmails token={token} url="/api/public/outreach/unsubscribe" done="We won't email this address again." />
    </BookingStage>
  );
}
