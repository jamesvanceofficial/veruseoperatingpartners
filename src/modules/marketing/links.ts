/** Public-site link targets, in one plain (non-client) module so both the client header and the server footer/pages can import them as real strings. */
export const BOOK_A_CALL_HREF = "/book";
/** The free assessment (Stage 52 name). The page stays at /scan; /free-assessment redirects to it. */
export const FREE_SCAN_HREF = "/scan";
export const FREE_ASSESSMENT_LABEL = "Get your free assessment";

/** The top nav: AI first (the only service item), then the homepage's own sections. Every other public page is linked from the footer. */
export const NAV_LINKS = [
  { href: "/ai", label: "AI" },
  { href: "/#what-we-do", label: "What we do" },
  { href: "/#see-it-running", label: "What we've built" },
  { href: "/#how-we-help", label: "How we help" },
  { href: "/#how-it-works", label: "Next steps" },
];
