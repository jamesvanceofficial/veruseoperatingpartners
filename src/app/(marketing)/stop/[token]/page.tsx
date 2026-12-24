import { BookingStage } from "@/modules/automation/BookingStage";
import { StopEmails } from "@/modules/automation/StopEmails";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = {
  ...pageMetadata({ title: "Stop Email | VERUS Operating Partners", description: "Stop follow-up email from VERUS.", path: "/book", noindex: true }),
  referrer: "no-referrer" as const,
};

export default async function StopPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <BookingStage title="Stop our follow-up email." lead="This ends our automatic follow-up, proposal reminder and missed-call email to your address. If you book a call yourself, you still get the email about that call.">
      <StopEmails token={token} />
    </BookingStage>
  );
}
