import { AnswerCall } from "@/modules/automation/AnswerCall";
import { BookingStage } from "@/modules/automation/BookingStage";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = {
  ...pageMetadata({ title: "Did the Call Happen? | VERUS Operating Partners", description: "Record whether a booked call happened.", path: "/book", noindex: true }),
  referrer: "no-referrer" as const,
};

/** Where the two buttons in James's "did the call happen?" email land. No login: the token is the credential. */
export default async function AnswerPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ call?: string | string[] }> }) {
  const [{ token }, { call }] = await Promise.all([params, searchParams]);
  return (
    <BookingStage title="Your call." lead="Did it happen?">
      {call === "happened" || call === "no-show" ? (
        <AnswerCall token={token} outcome={call === "happened" ? "held" : "no_show"} />
      ) : (
        <div className="lead-form">
          <p className="text-[16px] leading-relaxed">Press one of the two buttons in the email to answer.</p>
        </div>
      )}
    </BookingStage>
  );
}
