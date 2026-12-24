import { LinkButton } from "@/shared/ui/LinkButton";
import { NoticePage } from "@/shared/ui/NoticePage";

export default function NotFound() {
  return (
    <NoticePage title="Not found" actions={<LinkButton href="/dashboard" variant="primary">Go to the dashboard</LinkButton>}>
      This record doesn&apos;t exist, was deleted, or isn&apos;t yours to open.
    </NoticePage>
  );
}
