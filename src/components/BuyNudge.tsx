"use client";
import { useEffect, useState } from "react";

// "Did you buy it?" When a shopper taps a wish's store link and later comes back to Wishes,
// ask whether they bought it, so a purchase made in another tab doesn't go unrecorded and
// get bought twice. The store visit is remembered on this device only.

const KEY = "wishes-went-shopping";
const MIN_AWAY_MS = 15_000; // a quick peek at the store page isn't a shopping trip
const MAX_AWAY_MS = 2 * 86_400_000;

type Trip = { id: number; title: string; at: number };

function readTrip(): Trip | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as Trip | null;
    return t && typeof t.id === "number" && typeof t.title === "string" && typeof t.at === "number" ? t : null;
  } catch {
    return null;
  }
}

function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

// A store link on a wish. `track` is set only when the viewer could buy it.
export function StoreLink({ href, itemId, title, track, className, children }: { href: string; itemId: number; title: string; track: boolean; className?: string; children: React.ReactNode }) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      onClick={() => {
        if (!track) return;
        try {
          localStorage.setItem(KEY, JSON.stringify({ id: itemId, title, at: Date.now() } satisfies Trip));
        } catch {
          /* private mode: no nudge, no harm */
        }
      }}
    >
      {children}
    </a>
  );
}

// `buyable` maps the wishes on this page the viewer could still buy to whether they're unclaimed.
export function BuyNudge({ buyable, claim }: { buyable: Record<number, { unclaimed: boolean; from?: number }>; claim: (f: FormData) => Promise<void> }) {
  const [trip, setTrip] = useState<Trip | null>(null);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const t = readTrip();
      if (!t) return;
      const away = Date.now() - t.at;
      if (away > MAX_AWAY_MS || !buyable[t.id]) {
        if (away > MAX_AWAY_MS) forget();
        return;
      }
      if (away >= MIN_AWAY_MS) setTrip(t);
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [buyable]);

  if (!trip) return null;
  const info = buyable[trip.id];
  const close = () => {
    forget();
    setTrip(null);
  };
  const bought = () => {
    close();
    const card = document.getElementById(`item-${trip.id}`);
    const box = card?.querySelector<HTMLDetailsElement>("details.bought-form");
    if (box) box.open = true;
    card?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => box?.querySelector<HTMLInputElement>("input[name=price]")?.focus({ preventScroll: true }), 400);
  };
  return (
    <div className="toast nudge" role="dialog" aria-labelledby="nudge-q">
      <span aria-hidden="true">🛍️</span>
      <div className="stack gap-6">
        <strong id="nudge-q">Did you buy {trip.title}?</strong>
        <div className="row gap-6">
          <button type="button" className="btn small" onClick={bought}>Yes, I bought it</button>
          {info?.unclaimed ? (
            <form action={async (f) => { close(); await claim(f); }}>
              <input type="hidden" name="item_id" value={trip.id} />
              {info.from ? <input type="hidden" name="from" value={info.from} /> : null}
              <input type="hidden" name="action" value="claim" />
              <button className="btn small secondary">Not yet, save it for me</button>
            </form>
          ) : null}
          <button type="button" className="btn small ghost" onClick={close}>{info?.unclaimed ? "No" : "Not yet"}</button>
        </div>
      </div>
      <button type="button" className="toast-close" aria-label="Dismiss" onClick={close}>×</button>
    </div>
  );
}
