// Turns what a kid says out loud into a tidy wish title:
// "um I really want a red bike please" -> "Red bike".

const LEAD = [
  /^(um+|uh+|er+|so|okay|ok|well|and|oh)\b[\s,]*/i,
  /^(hey )?baxter\b[\s,]*/i,
  /^(i (really |really really )?(want|wish for|wish|would like|'d like|need)( to have)?|can i (please )?(have|get)|i'd love|for christmas i want|my wish is( for)?|please (can i have|get me))\b[\s,]*/i,
  /^(a|an|the|some|one of those|one)\b\s+/i,
];
const TAIL = /[\s,]*\b(please|pretty please|thank you|thanks)\b[\s.!?]*$/i;

export function tidySpokenWish(raw: string): string {
  let t = raw.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  for (let i = 0; i < 3; i++) {
    const before = t;
    for (const re of LEAD) t = t.replace(re, "");
    t = t.replace(TAIL, "").trim().replace(/[.!?,]+$/, "");
    if (t === before) break;
  }
  if (!t) return "";
  return (t[0].toUpperCase() + t.slice(1)).slice(0, 200);
}
