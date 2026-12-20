import { BookingPicker } from "@/modules/automation/BookingPicker";
import { BookingStage, CALL_FACTS } from "@/modules/automation/BookingStage";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Book a 30-Minute Call | VERUS Operating Partners",
  description: "Pick an open time for a 30-minute call with an operating partner. You tell us what is slowing the company down. We tell you what we'd build first.",
  path: "/book",
});

export default function BookPage() {
  return (
    <BookingStage title="Book a call." lead="You tell us how the company runs today. We tell you what we'd build first." facts={CALL_FACTS}>
      <BookingPicker booker={{ kind: "new" }} />
    </BookingStage>
  );
}
