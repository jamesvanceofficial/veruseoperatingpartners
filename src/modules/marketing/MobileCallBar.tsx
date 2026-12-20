"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BOOK_A_CALL_HREF } from "./links";

/**
 * Phones only: one "Book a call" button fixed to the bottom of the screen.
 * It scrolls to the page's form and hides while that form is on screen. On
 * a page without a hero form it goes to /contact; on /contact itself (whose
 * own full form is the page) it never shows.
 */
export function MobileCallBar() {
  const pathname = usePathname();
  const [state, setState] = useState<{ show: boolean; hasForm: boolean }>({ show: false, hasForm: false });

  useEffect(() => {
    const form = document.getElementById("lead-form");
    if (!form) {
      const frame = requestAnimationFrame(() => setState({ show: !pathname.startsWith("/contact"), hasForm: false }));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => setState({ show: !entry.isIntersecting, hasForm: true }));
    observer.observe(form);
    return () => observer.disconnect();
  }, [pathname]);

  if (!state.show) return null;
  return (
    <div className="call-bar no-print">
      <a
        href={state.hasForm ? "#lead-form" : BOOK_A_CALL_HREF}
        className="btn btn-primary btn-lg w-full"
        onClick={(e) => {
          const form = document.getElementById("lead-form");
          if (!form) return;
          e.preventDefault();
          form.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          form.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
        }}
      >
        Book a call
      </a>
    </div>
  );
}
