import { useId } from "react";
import {
  INK, BearBust, BunnyBust, Backdrop, FoxBust, GooseBust, OwlBust, PartyHat, RaccoonBust, SharedDefs,
  GOOSE_PALETTES, RACCOON_PALETTES, type Fur,
} from "./CritterArt";

// Hand-drawn SVG avatars. Raccoon and goose are the house mascots, and can be rolled
// as random critters ("r:<species>:<bg>:<accessory>:<fur>"). Space Goose is the legendary roll.
// The drawings themselves live in CritterArt.tsx.

export const AVATARS = [
  { id: "raccoon", label: "Raccoon" },
  { id: "goose", label: "Goose" },
  { id: "raccoon-party", label: "Party Raccoon" },
  { id: "goose-crown", label: "Royal Goose" },
  { id: "fox", label: "Fox" },
  { id: "bear", label: "Bear" },
  { id: "owl", label: "Owl" },
  { id: "bunny", label: "Bunny" },
] as const;

export const SPACE_GOOSE = "space-goose";
// Baxter, the gift helper's own face in chat.
export const GIFT_RACCOON = "gift-raccoon";
export const AGENT_NAME = "Baxter";

const BGS = ["#cfe8ff", "#d8f5d0", "#ffe3e3", "#fff1d6", "#e7e0ff", "#ffe8f3", "#d6f5f2", "#f3f0e6"];

export const ACCESSORIES = [
  { id: "none", label: "", tier: "common" },
  { id: "bowtie", label: "Bow Tie", tier: "common" },
  { id: "flower", label: "Flower", tier: "common" },
  { id: "beanie", label: "Beanie", tier: "rare" },
  { id: "glasses", label: "Shades", tier: "rare" },
  { id: "headphones", label: "DJ", tier: "rare" },
  { id: "party", label: "Party", tier: "epic" },
  { id: "crown", label: "Royal", tier: "epic" },
  { id: "wizard", label: "Wizard", tier: "epic" },
] as const;

export type Tier = "common" | "rare" | "epic" | "legendary";
export const TIER_LABEL: Record<Tier, string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" };

type Species = "raccoon" | "goose";
type Parsed = { species: Species; bg: number; acc: string; fur: number };

export function parseRandom(id: string): Parsed | null {
  const m = id.match(/^r:(raccoon|goose):(\d+):([a-z]+):(\d+)$/);
  if (!m) return null;
  return { species: m[1] as Species, bg: Number(m[2]) % BGS.length, acc: m[3], fur: Number(m[4]) % 4 };
}

export function avatarTier(id: string): Tier {
  if (id === SPACE_GOOSE) return "legendary";
  const p = parseRandom(id);
  if (p) return (ACCESSORIES.find((a) => a.id === p.acc)?.tier ?? "common") as Tier;
  return id.includes("-") ? "epic" : "common";
}

export function avatarLabel(id: string): string {
  if (id === SPACE_GOOSE) return "Space Goose";
  if (id === GIFT_RACCOON) return "Baxter the gift raccoon";
  const p = parseRandom(id);
  if (p) {
    const acc = ACCESSORIES.find((a) => a.id === p.acc)?.label;
    return `${acc ? acc + " " : ""}${p.species === "goose" ? "Goose" : "Raccoon"}`;
  }
  return AVATARS.find((a) => a.id === id)?.label ?? "Critter";
}

export function isValidAvatar(id: string): boolean {
  return id === SPACE_GOOSE || AVATARS.some((a) => a.id === id) || !!parseRandom(id);
}

// Roll odds: legendary 2%, epic 13%, rare 30%, common 55%.
// A golden roll (earned with badges) skips the commons: about 4% / 29% / 67%.
export function rollAvatar(rand: () => number = Math.random, golden = false): string {
  const r = golden ? rand() * 0.45 : rand();
  if (r < 0.02) return SPACE_GOOSE;
  const tier: Tier = r < 0.15 ? "epic" : r < 0.45 ? "rare" : "common";
  const pool = ACCESSORIES.filter((a) => a.tier === tier);
  const acc = pool[Math.floor(rand() * pool.length)].id;
  const species = rand() < 0.5 ? "goose" : "raccoon";
  return `r:${species}:${Math.floor(rand() * BGS.length)}:${acc}:${Math.floor(rand() * 4)}`;
}

// Where hats sit (head-top centre) for each species.
const ANCHOR = { raccoon: { x: 50, top: 21 }, goose: { x: 50, top: 23 } };

function Accessory({ u, id, species }: { u: string; id: string; species: Species }) {
  const a = ANCHOR[species];
  const r = species === "raccoon";
  switch (id) {
    case "party":
      return <PartyHat u={u} x={a.x + (r ? 2 : 0)} top={a.top + 2} tilt={r ? -12 : -8} scale={r ? 1 : 0.9} />;
    case "crown":
      return (
        <g transform={`translate(${a.x} ${a.top + 3}) rotate(${r ? -6 : -4}) scale(${r ? 1 : 0.9})`} strokeLinejoin="round">
          <path d="M-16 0 L-18 -18 L-9 -9 L0 -22 L9 -9 L18 -18 L16 0 Q0 4 -16 0 Z" fill={`url(#${u}gold)`} />
          <path d="M-16 -4 Q0 0 16 -4" fill="none" stroke="#e58c00" strokeWidth="1.6" />
          <circle cy="-22" r="2.8" fill="#ff5470" />
          <circle cx="-18" cy="-18" r="2.2" fill="#4f9dff" />
          <circle cx="18" cy="-18" r="2.2" fill="#4f9dff" />
          <ellipse cy="-6.5" rx="2.8" ry="3.4" fill="#3ccf6e" />
          <path d="M-12 -12 L-11 -4" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
        </g>
      );
    case "wizard":
      return (
        <g transform={`translate(${a.x} ${a.top + 4}) rotate(${r ? -8 : -6}) scale(${r ? 1 : 0.9})`} strokeLinejoin="round" strokeLinecap="round">
          <ellipse rx="24" ry="5.5" fill="#472eb8" />
          <path d="M-13 -1 C-10 -14 -2 -24 6 -30 C10 -32 16 -30 18 -26 C12 -27 8 -24 8 -18 C9 -10 11 -5 13 -1 Q0 2 -13 -1 Z" fill="#6f4ef5" />
          <path d="M-12.5 -3 Q0 0 12.5 -3" fill="none" stroke="#ffd23f" strokeWidth="2.8" />
          <path d="M-2 -15 l1.6 3.4 3.7 .5 -2.7 2.6 .7 3.7 -3.3 -1.8 -3.3 1.8 .7 -3.7 -2.7 -2.6 3.7 -.5 z" fill="#ffd23f" />
          <circle cx="5" cy="-22" r="1.4" fill="#ffffff" />
          <circle cx="-7" cy="-7" r="1.1" fill="#ffffff" />
          <circle cx="18" cy="-26" r="2.6" fill="#ffd23f" />
        </g>
      );
    case "beanie":
      return (
        <g transform={`translate(${a.x} ${a.top + 6}) scale(${r ? 1 : 0.86})`} strokeLinejoin="round">
          <path d="M-27 0 C-27 -20 -14 -28 0 -28 C14 -28 27 -20 27 0 Z" fill="#f05a68" />
          <path d="M-14 -4 C-13 -14 -9 -22 -4 -26 M0 -3 L0 -27 M14 -4 C13 -14 9 -22 4 -26" fill="none" stroke="#c83d4a" strokeWidth="1.8" />
          <rect x="-29" y="-4" width="58" height="10" rx="5" fill="#da4250" />
          {[-22, -14, -6, 2, 10, 18].map((x) => <path key={x} d={`M${x + 2} -2 L${x + 2} 4`} stroke="#b52f3c" strokeWidth="1.5" />)}
          <circle cy="-30" r="6.2" fill="#ffffff" />
          <circle cx="-1.5" cy="-31.5" r="2.2" fill="#eef0f6" />
        </g>
      );
    case "glasses":
      return r ? (
        <g strokeLinejoin="round">
          <path d="M45 49.5 Q50 46.5 55 49.5" fill="none" stroke="#221e30" strokeWidth="2.6" />
          <path d="M22 44.5 L45 44.5 L44 53.5 C43 59.5 38 61.5 33 61.5 C27 61.5 23 58.5 22.5 53.5 Z" fill="#1e1a2a" />
          <path d="M78 44.5 L55 44.5 L56 53.5 C57 59.5 62 61.5 67 61.5 C73 61.5 77 58.5 77.5 53.5 Z" fill="#1e1a2a" />
          <path d="M13 46.5 L22 45.5 M87 46.5 L78 45.5" stroke="#221e30" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M26 47.5 L31 47.5 L27 54.5 Z M59 47.5 L64 47.5 L60 54.5 Z" fill="#ffffff" opacity="0.55" />
          <path d="M23 44.5 L44 44.5 M56 44.5 L77 44.5" stroke="#766f8c" strokeWidth="1.2" />
        </g>
      ) : (
        <g strokeLinejoin="round">
          <path d="M46.5 43 Q50 40.5 53.5 43" fill="none" stroke="#221e30" strokeWidth="2.4" />
          <path d="M27.5 38.5 L47 38.5 L46 46 C45.2 51 41 52.8 36.8 52.8 C31.8 52.8 28.5 50.2 28 46 Z" fill="#1e1a2a" />
          <path d="M72.5 38.5 L53 38.5 L54 46 C54.8 51 59 52.8 63.2 52.8 C68.2 52.8 71.5 50.2 72 46 Z" fill="#1e1a2a" />
          <path d="M22 40.5 L27.5 39.5 M78 40.5 L72.5 39.5" stroke="#221e30" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M31 41 L35 41 L32 47 Z M56.5 41 L60.5 41 L57.5 47 Z" fill="#ffffff" opacity="0.55" />
          <path d="M28.5 38.5 L46 38.5 M54 38.5 L71.5 38.5" stroke="#766f8c" strokeWidth="1.1" />
        </g>
      );
    case "headphones":
      return r ? (
        <g strokeLinejoin="round">
          <path d="M13 49 C11 21 30 11 50 11 C70 11 89 21 87 49" fill="none" stroke="#4d485c" strokeWidth="6" strokeLinecap="round" />
          <path d="M13 49 C11 21 30 11 50 11 C70 11 89 21 87 49" fill="none" stroke="#756f8a" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
          <rect x="4.5" y="39" width="15" height="24" rx="7.5" fill="#ff5fa2" />
          <rect x="80.5" y="39" width="15" height="24" rx="7.5" fill="#ff5fa2" />
          <rect x="8" y="43" width="4" height="12" rx="2" fill="#ffffff" opacity="0.55" />
          <rect x="83.5" y="43" width="4" height="12" rx="2" fill="#ffffff" opacity="0.55" />
        </g>
      ) : (
        <g strokeLinejoin="round">
          <path d="M21 44 C19 20 33 13 50 13 C67 13 81 20 79 44" fill="none" stroke="#4d485c" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M21 44 C19 20 33 13 50 13 C67 13 81 20 79 44" fill="none" stroke="#756f8a" strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
          <rect x="13" y="35" width="13" height="21" rx="6.5" fill="#ff5fa2" />
          <rect x="74" y="35" width="13" height="21" rx="6.5" fill="#ff5fa2" />
          <rect x="16" y="38.5" width="3.5" height="10.5" rx="1.75" fill="#ffffff" opacity="0.55" />
          <rect x="77" y="38.5" width="3.5" height="10.5" rx="1.75" fill="#ffffff" opacity="0.55" />
        </g>
      );
    case "bowtie": {
      const [x, y] = r ? [50, 86] : [50, 73];
      return (
        <g transform={`translate(${x} ${y})`} strokeLinejoin="round">
          <path d="M-3 -2 L-14 -8 C-17 -4 -17 4 -14 8 L-3 2 Z" fill="#f05a68" />
          <path d="M3 -2 L14 -8 C17 -4 17 4 14 8 L3 2 Z" fill="#f05a68" />
          <circle cx="-9" cy="-2" r="1.4" fill="#ffffff" opacity="0.8" />
          <circle cx="10" cy="2" r="1.4" fill="#ffffff" opacity="0.8" />
          <rect x="-3.8" y="-3.8" width="7.6" height="7.6" rx="2.4" fill="#d84250" />
        </g>
      );
    }
    case "flower": {
      const [x, y] = r ? [79, 23] : [69, 26];
      return (
        <g transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((d) => (
            <ellipse key={d} cy="-5.2" rx="3.9" ry="5.3" fill="#ff8fc7" transform={`rotate(${d})`} />
          ))}
          <circle r="3.6" fill="#ffd23f" />
          <circle cx="-1" cy="-1" r="1.1" fill="#ffffff" opacity="0.8" />
        </g>
      );
    }
    default:
      return null;
  }
}

function SpaceGoose({ u }: { u: string }) {
  const stars: [number, number, number][] = [[14, 18, 1.6], [86, 16, 1.2], [16, 68, 1.1], [88, 56, 1.4], [72, 8, 1], [10, 42, 1.2], [28, 8, 1]];
  return (
    <>
      <circle cx="50" cy="50" r="50" fill={`url(#${u}space)`} />
      <ellipse cx="30" cy="30" rx="40" ry="18" fill="#d946ef" opacity="0.14" transform="rotate(-25 30 30)" />
      {stars.map(([x, y, s], i) => (
        <path key={i} d={`M${x} ${y - s * 2.4} Q${x} ${y} ${x + s * 2.4} ${y} Q${x} ${y} ${x} ${y + s * 2.4} Q${x} ${y} ${x - s * 2.4} ${y} Q${x} ${y} ${x} ${y - s * 2.4} Z`} fill={i % 2 ? "#ffffff" : "#ffe680"} />
      ))}
      <circle cx="84" cy="84" r="8.5" fill={`url(#${u}planet)`} />
      <ellipse cx="84" cy="84" rx="15" ry="3.8" fill="none" stroke="#ffd23f" strokeWidth="2.2" transform="rotate(-20 84 84)" />
      <GooseBust u={u} scarf={false} />
      {/* space suit belt & chest control panel */}
      <path d="M25 89 Q50 93 75 89" fill="none" stroke="#cfd8ea" strokeWidth="2.6" />
      <rect x="37" y="83" width="26" height="12" rx="4" fill="#e2e8f5" />
      <rect x="40" y="86" width="8" height="6" rx="1.5" fill="#2ee59d" />
      <circle cx="53.5" cy="87.5" r="1.6" fill="#4f9dff" />
      <circle cx="53.5" cy="91" r="1.6" fill="#ff5470" />
      <circle cx="58" cy="89" r="1.8" fill="#ffd23f" />
    </>
  );
}

function Helmet() {
  return (
    <g>
      {/* ear pods */}
      <rect x="11" y="37" width="7" height="15" rx="3.5" fill="#eef2fa" />
      <rect x="82" y="37" width="7" height="15" rx="3.5" fill="#eef2fa" />
      {/* cyan inner visor ring & glass dome */}
      <circle cx="50" cy="44" r="34" fill="#38bdf8" fillOpacity="0.16" stroke="#ffffff" strokeWidth="4.2" />
      <circle cx="50" cy="44" r="31.5" fill="none" stroke="#38bdf8" strokeWidth="2.2" opacity="0.75" />
      {/* glossy visor shine spots */}
      <ellipse cx="29" cy="29" rx="4.2" ry="2.6" fill="#ffffff" opacity="0.85" transform="rotate(-35 29 29)" />
      <circle cx="24" cy="36" r="1.8" fill="#ffffff" opacity="0.75" />
      <path d="M50 10 L50 3" stroke="#cfd8ea" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="50" cy="2" r="3" fill="#ff5470" />
    </g>
  );
}

// Fur and backdrop for the fixed (non-rolled) critters.
const SIMPLE: Record<string, { fur: Fur; bg: string; Art: (p: { u: string }) => React.ReactNode }> = {
  fox: { fur: { base: "#f4892f", light: "#ffc27a", dark: "#c55a12" }, bg: "#fff1d6", Art: FoxBust },
  bear: { fur: { base: "#a8703f", light: "#d8a473", dark: "#6c4220" }, bg: "#ffe3e3", Art: BearBust },
  owl: { fur: { base: "#a27c57", light: "#d3b28a", dark: "#6a4c32" }, bg: "#e7e0ff", Art: OwlBust },
  bunny: { fur: { base: "#f4f1f8", light: "#ffffff", dark: "#d4cde0" }, bg: "#ffe8f3", Art: BunnyBust },
};

function resolve(id: string): Parsed | null {
  if (id === "goose") return { species: "goose", bg: 1, acc: "none", fur: 0 };
  if (id === "goose-crown") return { species: "goose", bg: 1, acc: "crown", fur: 0 };
  if (id === "raccoon-party") return { species: "raccoon", bg: 0, acc: "party", fur: 0 };
  if (id === "raccoon") return { species: "raccoon", bg: 0, acc: "none", fur: 0 };
  return parseRandom(id);
}

/** Baxter himself: the classic grey raccoon in his polka-dot party hat, no backdrop. */
export function BaxterArt({ u }: { u: string }) {
  return (
    <>
      <defs><SharedDefs u={u} fur={RACCOON_PALETTES[0]} /></defs>
      <RaccoonBust u={u} body={false} />
      <PartyHat u={u} x={56} top={22} tilt={14} />
    </>
  );
}

export function Avatar({ id, size = 40, title, className }: { id: string; size?: number; title?: string; className?: string }) {
  // Each avatar needs its own gradient ids when several share a page.
  const u = `av${useId().replace(/[^a-z0-9]/gi, "")}`;
  const label = title ?? avatarLabel(id);
  if (id === GIFT_RACCOON) {
    return (
      <svg className={className ?? "avatar-agent"} width={size} height={size} viewBox="4 -13 92 101" role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}>
        <BaxterArt u={u} />
      </svg>
    );
  }
  const p = resolve(id);
  let fur: Fur | undefined;
  let bg: string;
  let body: React.ReactNode;
  let extra: React.ReactNode = null;
  if (id === SPACE_GOOSE) {
    fur = GOOSE_PALETTES[0];
    bg = "#141a3d";
    body = <SpaceGoose u={u} />;
    extra = <Helmet />;
  } else if (p) {
    fur = p.species === "goose" ? GOOSE_PALETTES[p.fur] : RACCOON_PALETTES[p.fur];
    bg = BGS[p.bg];
    body = (
      <>
        <Backdrop u={u} />
        {p.species === "goose" ? <GooseBust u={u} scarf={p.acc !== "bowtie"} /> : <RaccoonBust u={u} />}
      </>
    );
    extra = <Accessory u={u} id={p.acc} species={p.species} />;
  } else {
    const s = SIMPLE[id] ?? SIMPLE.bear;
    fur = s.fur;
    bg = s.bg;
    body = <><Backdrop u={u} /><s.Art u={u} /></>;
  }
  return (
    <svg className={`avatar ${id === SPACE_GOOSE ? "legendary" : ""}`} width={size} height={size} viewBox="0 -10 100 110" role="img" aria-label={label}>
      <defs>
        <SharedDefs u={u} fur={fur} bg={bg} />
        <clipPath id={`${u}clip`}><circle cx="50" cy="50" r="50" /></clipPath>
        {id === SPACE_GOOSE && (
          <>
            <radialGradient id={`${u}space`} cx="0.3" cy="0.25" r="0.9">
              <stop offset="0" stopColor="#5b3fd1" />
              <stop offset="0.55" stopColor="#1f2058" />
              <stop offset="1" stopColor="#0c1030" />
            </radialGradient>
            <radialGradient id={`${u}planet`} cx="0.35" cy="0.3" r="0.8">
              <stop offset="0" stopColor="#ffd08a" />
              <stop offset="1" stopColor="#f2711c" />
            </radialGradient>
          </>
        )}
      </defs>
      <g clipPath={`url(#${u}clip)`}>{body}</g>
      <circle cx="50" cy="50" r="49.2" fill="none" stroke={INK} strokeOpacity="0.12" strokeWidth="1.6" />
      {extra}
      {id === SPACE_GOOSE && <circle cx="50" cy="50" r="48" fill="none" stroke={`url(#${u}gold)`} strokeWidth="4" />}
    </svg>
  );
}

