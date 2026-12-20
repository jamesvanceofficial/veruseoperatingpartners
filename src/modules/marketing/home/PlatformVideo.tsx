"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../animation/useInView";
import { BrowserFrame } from "./BrowserShot";

/**
 * A silent, looping screen recording in the browser frame. The server renders only the lazy poster; the <video> (and its
 * download) is added the first time the frame scrolls into view, pauses off-screen, and never loads under reduced motion.
 */
export function PlatformVideo({ base, alt, label }: { base: string; alt: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [mounted, setMounted] = useState(false);
  const [inView, setInView] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting) setMounted(true);
      },
      { threshold: 0.35 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (inView && !stopped) {
      v.muted = true; // React doesn't write the attribute, and autoplay is refused without it
      v.play().catch(() => {}); // refused (e.g. low-power mode): the poster stays
    } else v.pause();
  }, [inView, stopped, mounted]);

  return (
    <BrowserFrame
      label={label}
      note="Live system, private details hidden"
      className="mx-auto w-full max-w-[1120px]"
      control={
        mounted ? (
          <button
            type="button"
            onClick={() => setStopped((s) => !s)}
            aria-label={stopped ? `Play ${label}` : `Pause ${label}`}
            className="-my-2 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center text-[var(--muted-dark)] hover:text-[var(--accent)]"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
              {stopped ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />}
            </svg>
          </button>
        ) : null
      }
    >
      <div ref={box} className="relative aspect-[16/10] w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${base}.jpg`} alt={alt} width={1280} height={800} loading="lazy" decoding="async" className="block h-full w-full object-cover" />
        {mounted ? (
          <video
            ref={video}
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            onPlaying={() => setStarted(true)}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: started ? 1 : 0 }}
          >
            <source src={`${base}.webm`} type="video/webm" />
            <source src={`${base}.mp4`} type="video/mp4" />
          </video>
        ) : null}
      </div>
    </BrowserFrame>
  );
}
