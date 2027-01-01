"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};
const year = () => new Date().getFullYear();

/** The year now, in the browser: these pages are built once and served for months. */
export function CurrentYear() {
  return <span suppressHydrationWarning>{useSyncExternalStore(never, year, year)}</span>;
}
