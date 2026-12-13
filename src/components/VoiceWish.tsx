"use client";
import { useEffect, useRef, useState } from "react";
import { tidySpokenWish } from "@/lib/spoken";

// Kid mode: hold-free "Say it!" button for kids who can't type yet. The browser turns speech
// into words (Chrome, Edge and Safari can; the button hides where it can't), the words become a
// tidy wish title in the box, and Baxter reads it back so they know it worked.

type Recognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognizer(): (new () => Recognition) | undefined {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function say(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    u.pitch = 1.2;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* no voice, no problem */
  }
}

export function VoiceWish({ target }: { target: string }) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<"idle" | "listening" | "heard" | "error">("idle");
  const [msg, setMsg] = useState("");
  const rec = useRef<Recognition | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSupported(!!recognizer()), 0);
    return () => {
      clearTimeout(t);
      rec.current?.stop();
    };
  }, []);

  if (!supported) return null;

  const start = () => {
    const R = recognizer();
    if (!R) return;
    if (state === "listening") {
      rec.current?.stop();
      return;
    }
    const r = new R();
    rec.current = r;
    r.lang = navigator.language || "en-US";
    r.interimResults = false;
    r.maxAlternatives = 1;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results).map((res) => res[0]?.transcript ?? "").join(" ");
    };
    r.onerror = (e) => {
      setState("error");
      setMsg(e.error === "not-allowed" || e.error === "service-not-allowed"
        ? "Ask a grown-up to let Wishes use the microphone."
        : "Hmm, I didn't catch that. Try again!");
    };
    r.onend = () => {
      const wish = tidySpokenWish(heard);
      if (!wish) {
        setState("error");
        setMsg((m) => m || "Hmm, I didn't catch that. Try again!");
        return;
      }
      const box = document.getElementById(target) as HTMLInputElement | null;
      if (box) {
        box.value = wish;
        box.dispatchEvent(new Event("input", { bubbles: true }));
      }
      setState("heard");
      setMsg(`I heard: ${wish}`);
      say(`Ooh, ${wish}! Tap make a wish to send it.`);
    };
    setMsg("");
    setState("listening");
    try {
      r.start();
    } catch {
      setState("error");
      setMsg("The microphone is busy. Try again in a moment.");
    }
  };

  return (
    <div className="kid-voice">
      <button type="button" className={`btn kid-btn secondary${state === "listening" ? " is-listening" : ""}`} onClick={start} aria-pressed={state === "listening"}>
        {state === "listening" ? "👂 Listening… tap when done" : "🎤 Say it!"}
      </button>
      {msg && <p className="kid-say small m0" role="status">{msg}</p>}
    </div>
  );
}
