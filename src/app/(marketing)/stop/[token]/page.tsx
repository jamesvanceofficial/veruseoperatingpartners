import { BookingStage } from "@/modules/automation/BookingStage";
import { StopEmails } from "@/modules/automation/StopEmails";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = {
  ...pageMetadata({ title: "Stop Email | VERUS Operating Partners", description: "Stop all automated email from VERUS.", path: "/book", noindex: true }),
  referrer: "no-referrer" as const,
};

export default async function StopPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <BookingStage title="Stop our email." lead="This ends every automated email from VERUS to your address.">
      <StopEmails token={token} />
    </BookingStage>
  );
}
