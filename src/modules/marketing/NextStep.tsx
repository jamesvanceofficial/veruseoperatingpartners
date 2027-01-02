"use client";

import Link from "next/link";
import { useEffect, useRef, type RefObject } from "react";
import type { Sent } from "@/modules/leadForm/saved";
import { sendFormChoice } from "@/modules/tracking/funnel";

/** In place of a form that was just sent: what to do now. Someone who isn't offered a call is thanked and can still take the assessment. */
export function NextStep({ sent, focus }: { sent: Sent; focus: RefObject<boolean> }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus.current) return;
    heading.current?.focus({ preventScroll: true });
    if ((box.current?.getBoundingClientRect().top ?? 0) < 0) box.current?.scrollIntoView({ block: "start" });
  }, [focus]);
  return (
    <div ref={box} className="lead-form step-form">
      <div className="step-body justify-center">
        <h2 ref={heading} tabIndex={-1} className="step-question">
          {sent.canBook ? `Thanks, ${sent.first}. Pick your next step.` : `Thanks, ${sent.first}. We've got your details.`}
        </h2>
        {/* Both pages already know who they are. */}
        <Link href="/scan" className="next-step" data-first onClick={() => sendFormChoice("next_assessment")}>
          {sent.canBook ? <span className="next-step-note">Recommended</span> : null}
          <span className="next-step-title">Take the free 20-question assessment</span>
          <span>See where your company is strong, and what to fix first. About four minutes.</span>
        </Link>
        {sent.canBook ? (
          <Link href={sent.bookHref} className="next-step" onClick={() => sendFormChoice("next_booking")}>
            <span className="next-step-title">Book a call now</span>
            <span>About 30 minutes, by phone or video.</span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
