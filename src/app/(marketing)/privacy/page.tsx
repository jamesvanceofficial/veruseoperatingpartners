import { LEGAL_EMAIL, LegalPage, type LegalSection } from "@/modules/marketing/LegalPage";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Privacy Policy | VERUS Operating Partners",
  description: "What VERUS Operating Partners LLC collects through its website, how it is used, how texts and emails work, and how to have your information corrected or removed.",
  path: "/privacy",
});

const SECTIONS: LegalSection[] = [
  {
    title: "What we collect",
    body: [
      "What you give us:",
      [
        "On our forms: your name, company, email, phone number, role, team size, kind of business, website if you add one, and what you write to us.",
        "If you type your email or phone number on the last step of our form and leave before sending it: what you typed so far, so a person can reach out to you. Nothing automatic is sent to you from it.",
        "In the free assessment: your answers and the score they produce. Answers are saved as you go, so you can finish later.",
        "In the website chat: what you type, and the details you enter there.",
        "When you book a call: the time you pick, your time zone and your contact details.",
        "When you write back: your texts and emails to us.",
        "Your agreement to texts and emails: when you gave it, on which page, and the words you agreed to.",
      ],
      "What the site records by itself: the public pages you visit, the site or ad that sent you, and a random visit number kept in your browser. We don't save your internet address with those page visits. Our hosting and security systems may handle it briefly to deliver the site and limit misuse.",
    ],
  },
  {
    title: "How we use it",
    body: [
      ["To reply to you and follow up on your request.", "To show and email your assessment result.", "To book, move and remind you about calls.", "To prepare proposals and deliver services you ask for.", "To see which pages and ads work, and to keep the site secure."],
      "Our chat, and some of our emails and texts, are written by an AI assistant. It uses your messages and the details you gave us to answer you. You can ask for a person at any time.",
    ],
  },
  {
    title: "Text messages",
    body: [
      "If you tick the agreement box on a form, we may text the number you gave: a reply to your request, questions about your business, and booking and scheduling messages about your call.",
      ["Message and data rates may apply.", "Message frequency varies.", "Reply STOP to stop texts at any time. Reply HELP for help."],
      "We do not sell or share mobile numbers, text messaging consent or opt-in data with third parties or affiliates for their marketing. They go only to the companies that deliver our messages for us, and only for that.",
    ],
  },
  {
    title: "Emails",
    body: ["We send the reply or result you asked for, messages about a call you booked, and follow-ups. Every follow-up email has a link that stops them. Messages about a call you booked still arrive after you use it."],
  },
  {
    title: "Who else handles it",
    body: [
      "We don't sell your information. Companies that run parts of our service handle it for us: website hosting and database, email delivery, text message delivery, the AI model behind our assistant, and payment processing for clients. We may also share information when the law requires it.",
    ],
  },
  {
    title: "Cookies and ad measurement",
    body: [
      "The site keeps a random visit number in your browser for up to 90 days. If you arrive from one of our emails, a cookie remembers which one.",
      "When we run ads, the site may use the Meta pixel (Facebook and Instagram) and Google's ad tag. They tell those companies that a page was visited, a form was sent or a call was booked, using their own cookies. We don't send them your name, email, phone number, answers or messages. You can block cookies in your browser and still use the site. You can limit ad tracking in your Facebook, Instagram and Google settings.",
    ],
  },
  {
    title: "How long we keep it",
    body: ["We keep what you send us while we work with you or follow up on your request, and afterwards for our business records. We remove it when you ask, except what we must keep by law. If you ask us to stop contacting you, we keep your address or number on a stop list so we can honor that."],
  },
  {
    title: "Seeing, correcting or removing your information",
    body: [`Email ${LEGAL_EMAIL} or use the form on our contact page, and tell us what you want seen, corrected or removed. We may ask you to confirm it's you before we act.`],
  },
  {
    title: "Children",
    body: ["This site is for business owners and managers. It isn't meant for anyone under 18, and we don't knowingly collect their information."],
  },
  { title: "Changes", body: ["When we change this policy, we post the new version here with a new date."] },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" lead="What VERUS Operating Partners LLC collects through this website, what we do with it, and how you stay in control of it." sections={SECTIONS} />;
}
