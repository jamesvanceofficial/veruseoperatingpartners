import { LEGAL_EMAIL, LegalPage, type LegalSection } from "@/modules/marketing/LegalPage";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Terms | VERUS Operating Partners",
  description: "The terms for using the VERUS Operating Partners website, the free assessment, the chat and call booking, and for our texts and emails.",
  path: "/terms",
});

const SECTIONS: LegalSection[] = [
  {
    title: "Using this site",
    body: ["By using this website, the free assessment, the chat or call booking, you agree to these terms and to our Privacy Policy. Please give us correct information, use the site lawfully, and don't try to break it, copy it in bulk or get into parts that aren't yours."],
  },
  {
    title: "The free assessment and the chat",
    body: [
      "The assessment score comes from your own answers. It is general information about how a business runs. It isn't financial, legal, tax or medical advice, and it isn't a promise of any result.",
      "The chat, and some of our emails and texts, are written by an AI assistant. It can make mistakes. Nothing it says is a contract, a quote or a commitment. You can ask for a person at any time.",
    ],
  },
  {
    title: "Text messages",
    body: [
      "When you tick the agreement box on one of our forms, you agree to receive texts from VERUS Operating Partners at the number you gave: replies to your request, questions about your business, and booking and scheduling messages about your call.",
      [
        "Message and data rates may apply.",
        "Message frequency varies.",
        "Reply STOP to stop. You may get one text confirming it. Reply START to turn texts back on.",
        `Reply HELP for help, or email ${LEGAL_EMAIL}.`,
        "Agreeing to texts isn't a condition of buying anything.",
        "Phone companies aren't responsible for delayed or undelivered messages.",
      ],
    ],
  },
  {
    title: "Emails",
    body: ["You also agree to receive emails from us: the reply or result you asked for, messages about your call, and follow-ups. Every follow-up email has a link that stops them."],
  },
  {
    title: "Booking a call",
    body: ["A call is about 30 minutes and is free. You can move or cancel it with the link in your confirmation. We may need to move it too, and we'll tell you if we do."],
  },
  {
    title: "Working with us",
    body: ["Services from VERUS Operating Partners LLC are covered by the proposal or agreement you accept. If it differs from these terms, it comes first."],
  },
  {
    title: "What's on the site",
    body: ["The text, design and tools on this site belong to VERUS Operating Partners LLC or to the companies that let us show them. Your answers and messages stay yours. You let us use them as our Privacy Policy describes."],
  },
  {
    title: "Limits",
    body: ["We offer the site as it is and can't promise it will always be available or free of errors. As far as the law allows, VERUS Operating Partners LLC isn't liable for indirect losses from using this website. Nothing here limits rights the law doesn't let you give up."],
  },
  { title: "The law that applies", body: ["The laws of the State of Indiana apply to these terms."] },
  { title: "Changes", body: ["When we change these terms, we post the new version here with a new date."] },
];

export default function TermsPage() {
  return <LegalPage title="Terms" lead="These terms cover the VERUS Operating Partners website, the free assessment, the chat, call booking, and our texts and emails." sections={SECTIONS} />;
}
