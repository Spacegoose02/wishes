"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clipPage } from "../actions/items";

type Clip = { type: "wishes-clip"; url: string; html: string };

export function ClipReceiver() {
  const router = useRouter();
  const [msg, setMsg] = useState("Reading the page you were on…");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const opener = window.opener as Window | null;
    let done = false;
    const fail = (m: string) => {
      done = true;
      setFailed(true);
      setMsg(m);
    };
    const send = async (d: { url: string; html: string }) => {
      done = true;
      setMsg("Got it! Filling in the wish…");
      const form = new FormData();
      form.set("url", d.url);
      form.set("html", new Blob([d.html], { type: "text/html" }), "page.html");
      const r = await clipPage(form).catch(() => null);
      if (r?.ok) router.replace(r.next);
      else fail(r?.error ?? "Couldn't read that page. Copy its link and paste it into a list instead.");
    };
    const valid = (d: unknown): d is { url: string; html: string } =>
      !!d && typeof (d as Clip).url === "string" && typeof (d as Clip).html === "string";

    // The browser extension drops the page straight into this tab instead of messaging from an opener.
    if (new URLSearchParams(window.location.search).get("from") === "extension") {
      const w = window as unknown as { __wishesClip?: unknown };
      const take = () => {
        if (done || !valid(w.__wishesClip)) return;
        const d = w.__wishesClip;
        w.__wishesClip = undefined;
        send(d);
      };
      take();
      addEventListener("wishes-clip", take);
      const giveUp = setTimeout(() => {
        if (!done) fail("The Add to Wishes button didn't send the page. Try clicking it again on the store's page.");
      }, 15000);
      return () => {
        removeEventListener("wishes-clip", take);
        clearTimeout(giveUp);
      };
    }

    if (!opener) {
      const t = setTimeout(() => fail("This page opens from the Add to Wishes bookmark on a store's product page."), 0);
      return () => clearTimeout(t);
    }
    const onMessage = async (e: MessageEvent) => {
      const d = e.data as Clip | undefined;
      if (done || e.source !== opener || d?.type !== "wishes-clip" || !valid(d)) return;
      send(d);
    };
    addEventListener("message", onMessage);
    // Keep saying hello until the store's tab answers; its listener may not be up yet.
    const hello = () => {
      if (done) return;
      try {
        opener.postMessage("wishes-clip-ready", "*");
      } catch {
        /* the store cut the link between tabs */
      }
    };
    hello();
    const timer = setInterval(hello, 500);
    const giveUp = setTimeout(() => {
      if (!done) fail("That store didn't let the bookmark send its page. Copy the link and paste it into a list instead.");
    }, 8000);
    return () => {
      removeEventListener("message", onMessage);
      clearInterval(timer);
      clearTimeout(giveUp);
    };
  }, [router]);

  return failed ? (
    <div className="card empty">
      <div className="big" aria-hidden="true">🔖</div>
      {msg} <Link href="/">Go to my lists</Link>
    </div>
  ) : (
    <div className="card empty" role="status">
      <div className="big" aria-hidden="true">✨</div>
      {msg}
    </div>
  );
}
