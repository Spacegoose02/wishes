"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

function local(at: number, time: boolean, locale: string): string {
  const opts: Intl.DateTimeFormatOptions = time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" };
  const d = new Date(at * 1000);
  try {
    return d.toLocaleString(locale, opts);
  } catch {
    return d.toLocaleString("en-US", opts);
  }
}

// A moment (unix seconds) in the viewer's own time zone. The server's wording is used while
// the page loads, then the browser shows its local time.
export function LocalDate({ at, time, locale, initial }: { at: number; time: boolean; locale: string; initial: string }) {
  const text = useSyncExternalStore(noop, () => local(at, time, locale), () => initial);
  return <time dateTime={new Date(at * 1000).toISOString()}>{text}</time>;
}
