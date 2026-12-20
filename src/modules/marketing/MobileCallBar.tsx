"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BOOK_A_CALL_HREF } from "./links";

const NEVER_ON = ["/contact", "/book", "/call", "/stop", "/answer"];

/**
 * Phones only: one "Book a call" button fixed to the bottom of the screen,
 * always to /book (Stage 50). It hides while the page's own lead form is on
 * screen, and never shows on the pages that are themselves the form or the
 * picker.
 */
export function MobileCallBar() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const form = document.getElementById("lead-form");
    if (!form) {
      const frame = requestAnimationFrame(() => setShow(!NEVER_ON.some((p) => pathname.startsWith(p))));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => setShow(!entry.isIntersecting));
    observer.observe(form);
    return () => observer.disconnect();
  }, [pathname]);

  if (!show) return null;
  return (
    <div className="call-bar no-print">
      <a href={BOOK_A_CALL_HREF} className="btn btn-primary btn-lg w-full">
        Book a call
      </a>
    </div>
  );
}
