"use client";

import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./animation/useInView";

export type HeroVideoFiles = { mp4: string; webm: string; poster?: string };

/**
 * Stage 74 — the recording behind the Home headline and form. The server draws only the still; the video is added once
 * the page has loaded, so it never holds up the form. No video under reduced motion, and a pause button for everyone else.
 */
export function HeroVideo({ files }: { files: HeroVideoFiles }) {
  const video = useRef<HTMLVideoElement>(null);
  const [mounted, setMounted] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const start = () => setMounted(true);
    if (document.readyState === "complete") {
      const timer = window.setTimeout(start);
      return () => window.clearTimeout(timer);
    }
    window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (stopped) return v.pause();
    v.muted = true; // React doesn't write the attribute, and autoplay is refused without it
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) v.play().catch(() => {}); // refused (e.g. low-power mode): the still stays
      else v.pause();
    });
    watch.observe(v);
    return () => watch.disconnect();
  }, [mounted, stopped]);

  return (
    <>
      <div className="hero-video" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {files.poster ? <img src={files.poster} alt="" fetchPriority="high" decoding="async" /> : null}
        {mounted ? (
          <video ref={video} muted loop playsInline preload="auto" poster={files.poster} tabIndex={-1} onPlaying={() => setPlaying(true)} style={{ opacity: playing ? 1 : 0 }}>
            <source src={files.webm} type="video/webm" />
            <source src={files.mp4} type="video/mp4" />
          </video>
        ) : null}
      </div>
      {mounted ? (
        <button type="button" className="hero-video-button" onClick={() => setStopped((s) => !s)} aria-label={stopped ? "Play the background video" : "Pause the background video"}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            {stopped ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />}
          </svg>
        </button>
      ) : null}
    </>
  );
}
