"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/ui/cn";
import { SCENARIOS, type MotionStep, type ScenarioKey } from "./scenarios";

const STEP_MS = 2600;
const HOLD_MS = 3600;

/** Delay index for the CSS reveal (see .sim in globals.css). */
const at = (i: number) => ({ "--i": i }) as React.CSSProperties;

function StepBody({ step }: { step: MotionStep }) {
  switch (step.kind) {
    case "message":
    case "reply":
      return (
        <>
          <p className="sim-who sim-in" style={at(0)}>
            {step.who}
          </p>
          <p className={cn("sim-bubble sim-in", step.kind === "reply" && "sim-bubble-out")} style={at(1)}>
            {step.text.split(" ").map((w, i) => (
              <span key={i} className="sim-in" style={at(2 + i * 0.45)}>
                {w}{" "}
              </span>
            ))}
          </p>
        </>
      );
    case "read":
      return (
        <dl className="sim-fields">
          {step.fields.map(([k, v], i) => (
            <div key={k} className="sim-in" style={at(1 + i * 2.5)}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      );
    case "assign":
      return (
        <ul className="sim-options">
          {step.options.map((o, i) => (
            <li key={o} className={cn("sim-in", i === step.pick && "sim-pick")} style={at(i)}>
              {o}
              {i === step.pick ? <span className="sr-only"> (chosen)</span> : null}
            </li>
          ))}
        </ul>
      );
    case "doc":
      return (
        <div className="sim-doc sim-in" style={at(0)}>
          <p className="sim-doc-name">{step.name}</p>
          {step.rows.map((r, i) => (
            <p key={r} className="sim-doc-row sim-in" style={at(2 + i * 2)}>
              {r}
            </p>
          ))}
          <p className="sim-stamp sim-in" style={at(8)}>
            {step.stamp}
          </p>
        </div>
      );
  }
}

/**
 * The "system in motion" visual: one example piece of work moving through
 * five stages, on a loop. Pure markup and CSS (no video, no library); this
 * component only advances the active step. It stops when off-screen, when
 * the tab is hidden and when the visitor presses Pause. Under
 * prefers-reduced-motion it never starts and the CSS shows every stage
 * finished. Lays out by its own container width, so the same component
 * runs across on a wide band and down a rail in a column or on a phone.
 */
export function SystemInMotion({ scenario, className }: { scenario: ScenarioKey; className?: string }) {
  const { title, steps } = SCENARIOS[scenario];
  const ref = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const running = visible && !paused;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let onScreen = false;
    const update = () => setVisible(onScreen && !document.hidden && !reduced.matches);
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting;
        update();
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    reduced.addEventListener("change", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      reduced.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const last = step === steps.length - 1;
    const t = setTimeout(() => setStep(last ? 0 : step + 1), last ? HOLD_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [running, step, steps.length]);

  return (
    <figure ref={ref} className={cn("sim", className)} data-running={running}>
      <figcaption className="sim-head">
        <span className="sim-tag">Example</span>
        <span className="sim-title">{title}</span>
        <button type="button" className="sim-toggle" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play the example" : "Pause the example"}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            {paused ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" />}
          </svg>
        </button>
      </figcaption>
      <div className="sim-body">
        <ol className="sim-track">
          {steps.map((s, i) => (
            <li key={s.label} className="sim-step" data-state={i < step ? "done" : i === step ? "active" : "pending"}>
              <span className="sim-node" aria-hidden="true">
                {i + 1}
              </span>
              {i < steps.length - 1 ? <span className="sim-link" aria-hidden="true" /> : null}
              <div className="sim-card">
                <p className="sim-label">{s.label}</p>
                <div className="sim-content">
                  <StepBody step={s} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}
