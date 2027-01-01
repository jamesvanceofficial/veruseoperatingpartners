"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Loads the page's data again while it is on screen. What someone is typing stays. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
