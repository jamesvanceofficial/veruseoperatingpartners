import { BookingStage, CALL_FACTS } from "@/modules/automation/BookingStage";
import { ThankYouPicker } from "@/modules/automation/ThankYouPicker";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Thank You, We Have Your Message | VERUS",
  description: "We've received your message. Pick a time for your call.",
  path: "/contact/thank-you",
  noindex: true,
});

export default function ContactThankYouPage() {
  return (
    <BookingStage title="We've got it." lead="Now pick a time for your call. We've also emailed you this link, so you can do it later." facts={CALL_FACTS}>
      <ThankYouPicker />
    </BookingStage>
  );
}
