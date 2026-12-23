"use client";
import { useSyncExternalStore } from "react";

// A short welcome for someone shopping from a list for the first time (often a grandparent),
// so the three things that matter are clear before the rest of the page. Closed for good once
// they tap "Got it"; remembered on this device.

const KEY = "wishes-shopper-tour-done";
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const done = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
};

export function ShopperTour({ name }: { name: string }) {
  // Hidden on the server and until the browser says otherwise, so it never flashes for people who closed it.
  const hidden = useSyncExternalStore(subscribe, done, () => true);
  if (hidden) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode: it just shows again next time */
    }
    listeners.forEach((l) => l());
  };
  return (
    <section className="card tour" aria-label="How shopping works">
      <h2 className="m0">👋 Shopping for {name}? Here&apos;s how it works</h2>
      <ol className="tour-steps">
        <li><strong>Pick a wish</strong> and tap <strong>I&apos;ll get it</strong>, so nobody else buys the same thing.</li>
        <li>Once you&apos;ve bought it, tap <strong>🛍️ I bought this</strong>. Wishes that ask for more than one can be split: tap <strong>🧩 I&apos;ll get some</strong>.</li>
        <li><strong>{name} never sees</strong> who&apos;s getting what, so the surprise is safe. <strong>🛒 Shop this list</strong> shows only what&apos;s still needed.</li>
      </ol>
      <button type="button" className="btn small" onClick={close}>Got it</button>
    </section>
  );
}
