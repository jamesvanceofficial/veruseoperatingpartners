"use client";

import { useEffect } from "react";
import { Button } from "@/shared/ui/Button";
import { NoticePage } from "@/shared/ui/NoticePage";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <NoticePage
      title="This page didn't load"
      actions={
        <Button variant="primary" onClick={() => retry()}>
          Try again
        </Button>
      }
    >
      Something went wrong on our side. Nothing you saved is lost. If it keeps happening, tell VERUS{error.digest ? ` and mention code ${error.digest}` : ""}.
    </NoticePage>
  );
}
