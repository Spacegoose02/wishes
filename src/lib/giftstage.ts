// The buyer's own gift tracker: where each gift is between the store and the big day, and
// where it's hidden. Only the buyer sees it (it's about their own closet, not the list).

export const STAGES = [
  { id: "bought", icon: "🛍️", label: "Bought" },
  { id: "arrived", icon: "📦", label: "Arrived" },
  { id: "wrapped", icon: "🎀", label: "Wrapped" },
  { id: "given", icon: "🎁", label: "Given" },
] as const;

export type Stage = (typeof STAGES)[number]["id"];

export function validStage(v: string): Stage | undefined {
  return STAGES.find((s) => s.id === v)?.id;
}

export function stageInfo(v: string) {
  return STAGES.find((s) => s.id === v) ?? STAGES[0];
}

export const MAX_HIDING_SPOT = 120;

export function cleanHidingSpot(v: string): string {
  return v.replace(/\s+/g, " ").trim().slice(0, MAX_HIDING_SPOT);
}

// "2 to wrap · 1 on the way" for the gifts still in the closet.
export function closetSummary(rows: { stage: string }[]): string {
  const n = (st: Stage) => rows.filter((r) => r.stage === st).length;
  const parts = [
    n("bought") && `${n("bought")} on the way`,
    n("arrived") && `${n("arrived")} to wrap`,
    n("wrapped") && `${n("wrapped")} wrapped and ready`,
  ].filter(Boolean);
  return parts.join(" · ");
}
