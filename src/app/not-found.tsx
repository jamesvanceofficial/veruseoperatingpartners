import type { Metadata } from "next";
import { LinkButton } from "@/shared/ui/LinkButton";
import { NoticePage } from "@/shared/ui/NoticePage";

export const metadata: Metadata = { title: "Page not found | VERUS", robots: { index: false } };

export default function NotFound() {
  return (
    <NoticePage title="We can't find that page" actions={<LinkButton href="/" variant="primary">Go to the home page</LinkButton>}>
      The address may be mistyped, or the page may have been removed.
    </NoticePage>
  );
}
