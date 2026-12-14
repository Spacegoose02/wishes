// Drawings for the critter avatars, Baxter and the logo. Everything is drawn on a
// 100 x 100 grid (the avatar circle), with hats allowed to poke up to y = -10.
// Shared style: lineless soft-3D cartoon shading, expressive glossy eyes,
// airbrushed rosy cheeks, and warm pastel-vibrant gradients.

export const INK = "#282236";

export type Fur = { base: string; light: string; dark: string };

export const RACCOON_PALETTES: Fur[] = [
  { base: "#8c93b5", light: "#c3c9e4", dark: "#5c6285" }, // classic periwinkle grey
  { base: "#b08463", light: "#e3c4a8", dark: "#724e35" }, // cocoa
  { base: "#7da2d9", light: "#bcd5f7", dark: "#4c6ea6" }, // blueberry
  { base: "#b496d6", light: "#e1cff5", dark: "#795b9e" }, // lilac
];

export const GOOSE_PALETTES: Fur[] = [
  { base: "#f8f9fc", light: "#ffffff", dark: "#cfd6e6" }, // snow
  { base: "#faeccb", light: "#fff9eb", dark: "#dcc391" }, // cream
  { base: "#cfd5e2", light: "#eef1f7", dark: "#9aa2b6" }, // storm
  { base: "#ffd9e8", light: "#fff2f7", dark: "#eaa6c3" }, // bubblegum
];

export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

/** Gradients every drawing can use, namespaced by `u` so many avatars can share a page. */
export function SharedDefs({ u, fur, bg }: { u: string; fur?: Fur; bg?: string }) {
  return (
    <>
      {bg && (
        <radialGradient id={`${u}bg`} cx="0.5" cy="0.3" r="0.78">
          <stop offset="0" stopColor={mix(bg, "#ffffff", 0.6)} />
          <stop offset="0.72" stopColor={bg} />
          <stop offset="1" stopColor={mix(bg, "#4c3e66", 0.14)} />
        </radialGradient>
      )}
      {fur && (
        <>
          <radialGradient id={`${u}fur`} cx="0.45" cy="0.28" r="0.78">
            <stop offset="0" stopColor={fur.light} />
            <stop offset="0.58" stopColor={fur.base} />
            <stop offset="1" stopColor={fur.dark} />
          </radialGradient>
          <linearGradient id={`${u}furv`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={fur.base} />
            <stop offset="1" stopColor={fur.dark} />
          </linearGradient>
        </>
      )}
      <radialGradient id={`${u}white`} cx="0.48" cy="0.35" r="0.75">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.7" stopColor="#f2f4fa" />
        <stop offset="1" stopColor="#d9dfec" />
      </radialGradient>
      <radialGradient id={`${u}mask`} cx="0.5" cy="0.35" r="0.75">
        <stop offset="0" stopColor="#35394d" />
        <stop offset="1" stopColor="#1d202e" />
      </radialGradient>
      <radialGradient id={`${u}iris`} cx="0.42" cy="0.38" r="0.68">
        <stop offset="0" stopColor="#6c59a8" />
        <stop offset="0.55" stopColor="#433473" />
        <stop offset="1" stopColor="#261c47" />
      </radialGradient>
      <radialGradient id={`${u}irisw`} cx="0.42" cy="0.38" r="0.68">
        <stop offset="0" stopColor="#a86a3d" />
        <stop offset="0.55" stopColor="#6c3d1e" />
        <stop offset="1" stopColor="#3a1e0d" />
      </radialGradient>
      <radialGradient id={`${u}blush`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#ff7d9d" stopOpacity="0.68" />
        <stop offset="0.6" stopColor="#ff8fa9" stopOpacity="0.3" />
        <stop offset="1" stopColor="#ff8fa9" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${u}gold`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffec8a" />
        <stop offset="0.55" stopColor="#ffc526" />
        <stop offset="1" stopColor="#e58c00" />
      </linearGradient>
      <linearGradient id={`${u}beak`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffc554" />
        <stop offset="1" stopColor="#ee7b12" />
      </linearGradient>
      <linearGradient id={`${u}tongue`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ff94a8" />
        <stop offset="1" stopColor="#f05a7a" />
      </linearGradient>
      <linearGradient id={`${u}gem`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#7fffe8" />
        <stop offset="1" stopColor="#1cd4c2" />
      </linearGradient>
    </>
  );
}

/** The round backdrop with a soft floor shadow. */
export function Backdrop({ u }: { u: string }) {
  return (
    <>
      <circle cx="50" cy="50" r="50" fill={`url(#${u}bg)`} />
      <ellipse cx="50" cy="102" rx="42" ry="13" fill="#3a2a4a" opacity="0.08" />
    </>
  );
}

/** Expressive cartoon eye: white sclera, colored iris, pupil, double sparkle and soft lid. */
export function BigEye({
  u, cx, cy, r = 7.2, warm = false,
}: { u: string; cx: number; cy: number; r?: number; warm?: boolean }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#ffffff" />
      <circle cx={cx} cy={cy + r * 0.04} r={r * 0.72} fill={`url(#${u}${warm ? "irisw" : "iris"})`} />
      <circle cx={cx} cy={cy + r * 0.06} r={r * 0.39} fill="#161124" />
      <path
        d={`M${cx - r * 0.38} ${cy + r * 0.34} A${r * 0.5} ${r * 0.5} 0 0 0 ${cx + r * 0.38} ${cy + r * 0.34}`}
        fill="none" stroke="#c8beff" strokeWidth={r * 0.14} strokeLinecap="round" opacity="0.35"
      />
      <circle cx={cx + r * 0.28} cy={cy - r * 0.28} r={r * 0.28} fill="#ffffff" />
      <circle cx={cx - r * 0.26} cy={cy + r * 0.32} r={r * 0.13} fill="#ffffff" opacity="0.9" />
    </g>
  );
}

/** Soft airbrushed radial blush. */
export function Blush({ u, cx, cy, rx = 7.5, ry = 5.2 }: { u: string; cx: number; cy: number; rx?: number; ry?: number }) {
  return <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${u}blush)`} />;
}

/** Glossy button nose with specular highlight. */
function Nose({ x, y, w = 5.6, h = 4.2, fill = "#231f2e" }: { x: number; y: number; w?: number; h?: number; fill?: string }) {
  return (
    <g>
      <path
        d={`M${x - w} ${y - h * 0.2} C${x - w} ${y - h} ${x + w} ${y - h} ${x + w} ${y - h * 0.2} C${x + w} ${y + h * 0.65} ${x + w * 0.4} ${y + h} ${x} ${y + h} C${x - w * 0.4} ${y + h} ${x - w} ${y + h * 0.65} ${x - w} ${y - h * 0.2} Z`}
        fill={fill}
      />
      <ellipse cx={x - w * 0.28} cy={y - h * 0.32} rx={w * 0.34} ry={h * 0.22} fill="#ffffff" opacity="0.72" />
    </g>
  );
}

/** An open, happy mouth with a tongue, centred under (x, y). */
export function HappyMouth({ u, x, y, w = 7.5, h = 7 }: { u: string; x: number; y: number; w?: number; h?: number }) {
  return (
    <g>
      <path
        d={`M${x - w} ${y} Q${x} ${y + 1.8} ${x + w} ${y} C${x + w - 0.8} ${y + h} ${x - w + 0.8} ${y + h} ${x - w} ${y} Z`}
        fill="#591c2d"
      />
      <path
        d={`M${x - w * 0.56} ${y + h * 0.6} C${x - w * 0.3} ${y + h * 0.2} ${x + w * 0.3} ${y + h * 0.2} ${x + w * 0.56} ${y + h * 0.6} C${x + w * 0.3} ${y + h * 0.88} ${x - w * 0.3} ${y + h * 0.88} ${x - w * 0.56} ${y + h * 0.6} Z`}
        fill={`url(#${u}tongue)`}
      />
    </g>
  );
}

/* ---------------------------------------------------------------- raccoon */

export function RaccoonBust({ u, body = true, mouth = "open" }: { u: string; body?: boolean; mouth?: "open" | "smile" }) {
  const fur = `url(#${u}fur)`;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {body && (
        <g>
          {/* rounded shoulders */}
          <path d="M16 108 C17 87 30 78 50 78 C70 78 83 87 84 108 Z" fill={`url(#${u}furv)`} />
          {/* soft cream belly bib */}
          <path d="M31 108 C31 92 39 83 50 83 C61 83 69 92 69 108 Z" fill={`url(#${u}white)`} />
          {/* cute collar & glowing charm */}
          <path d="M35 83 Q50 90 65 83" fill="none" stroke="#6d5ce8" strokeWidth="3.6" />
          <circle cx="50" cy="87" r="3.8" fill={`url(#${u}gem)`} />
          <circle cx="48.8" cy="85.8" r="1.2" fill="#ffffff" opacity="0.85" />
          {/* chin shadow */}
          <ellipse cx="50" cy="83" rx="22" ry="5" fill="#1e1a2e" opacity="0.16" />
        </g>
      )}
      {/* round fluffy ears */}
      <circle cx="24" cy="28" r="13.5" fill={fur} />
      <circle cx="76" cy="28" r="13.5" fill={fur} />
      <circle cx="24.5" cy="28.5" r="8.2" fill="#f3c5cd" />
      <circle cx="75.5" cy="28.5" r="8.2" fill="#f3c5cd" />
      <path d="M19 25 Q24.5 21 30 25" fill="none" stroke="#de9eab" strokeWidth="1.6" opacity="0.55" />
      <path d="M70 25 Q75.5 21 81 25" fill="none" stroke="#de9eab" strokeWidth="1.6" opacity="0.55" />

      {/* chubby rounded head */}
      <path
        d="M50 20 C70 20 86 32 87 52 C88 71 72 84 50 84 C28 84 12 71 13 52 C14 32 30 20 50 20 Z"
        fill={fur}
      />
      {/* subtle top head highlight */}
      <ellipse cx="50" cy="26" rx="18" ry="4" fill="#ffffff" opacity="0.18" />
      {/* soft forehead stripe */}
      <path d="M50 23 C47.5 28 47.5 34 50 38 C52.5 34 52.5 28 50 23 Z" fill={`url(#${u}furv)`} opacity="0.7" />

      {/* cohesive single-piece bandit mask */}
      <path
        d="M15 51 C16 41 26 38 38 40 C44 41 47 43 50 43 C53 43 56 41 62 40 C74 38 84 41 85 51 C86 60 76 64 64 62 C57 61 53 58 50 58 C47 58 43 61 36 62 C24 64 14 60 15 51 Z"
        fill={`url(#${u}mask)`}
      />
      {/* expressive white eyebrows */}
      <path d="M23 41 Q31 36 39 39" fill="none" stroke="#f6f7fc" strokeWidth="2.6" />
      <path d="M77 41 Q69 36 61 39" fill="none" stroke="#f6f7fc" strokeWidth="2.6" />

      {/* big expressive eyes */}
      <BigEye u={u} cx={35} cy={51.5} r={7.2} />
      <BigEye u={u} cx={65} cy={51.5} r={7.2} />

      {/* smooth cream muzzle */}
      <ellipse cx="50" cy="68" rx="19.5" ry="13.5" fill={`url(#${u}white)`} />
      {/* soft airbrushed blush */}
      <Blush u={u} cx={25.5} cy={65} rx={7} ry={4.8} />
      <Blush u={u} cx={74.5} cy={65} rx={7} ry={4.8} />

      {/* button nose & mouth */}
      <Nose x={50} y={62.5} w={5.6} h={4} fill="#231f2e" />
      <path d="M50 66.5 L50 69" stroke="#3c334a" strokeWidth="1.8" />
      {mouth === "open" ? (
        <HappyMouth u={u} x={50} y={69} w={7.2} h={6.8} />
      ) : (
        <path d="M43.5 69.5 Q46.8 73 50 69.5 Q53.2 73 56.5 69.5" fill="none" stroke="#3c334a" strokeWidth="2" />
      )}
    </g>
  );
}

/* ---------------------------------------------------------------- goose */

export function GooseBust({ u, scarf = true }: { u: string; scarf?: boolean }) {
  const fur = `url(#${u}fur)`;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {/* plump shoulders & chest */}
      <path d="M22 108 C22 87 33 77 50 77 C67 77 78 87 78 108 Z" fill={`url(#${u}furv)`} />
      <path d="M33 108 C34 93 41 85 50 85 C59 85 66 93 67 108 Z" fill="#ffffff" opacity="0.35" />
      {/* short neck & chin shadow */}
      <rect x="41" y="65" width="18" height="16" rx="6" fill={`url(#${u}furv)`} />
      <ellipse cx="50" cy="70" rx="14" ry="4.5" fill="#2c3554" opacity="0.12" />

      {/* chubby rounded goose head */}
      <path
        d="M50 22 C66 22 77 32 78 46 C79 58 70 69 50 69 C30 69 21 58 22 46 C23 32 34 22 50 22 Z"
        fill={fur}
      />
      <ellipse cx="50" cy="27" rx="14" ry="3.5" fill="#ffffff" opacity="0.35" />
      {/* cute centered head tuft */}
      <path d="M45 23 C43.5 16.5 48 13.5 50 18.5 C52 13 56.5 15 55 23 Z" fill={fur} />

      {/* expressive front-facing eyes & blush */}
      <BigEye u={u} cx={38.5} cy={44.5} r={5.8} warm />
      <BigEye u={u} cx={61.5} cy={44.5} r={5.8} warm />
      <Blush u={u} cx={29.5} cy={55} rx={6.4} ry={4.2} />
      <Blush u={u} cx={70.5} cy={55} rx={6.4} ry={4.2} />

      {/* centered rounded orange bill */}
      <path
        d="M39.5 53.5 C39.5 48.5 45.5 46 50 46 C54.5 46 60.5 48.5 60.5 53.5 C60.5 57.5 55.5 59.8 50 59.8 C44.5 59.8 39.5 57.5 39.5 53.5 Z"
        fill={`url(#${u}beak)`}
      />
      <path d="M42.5 54 Q50 57.6 57.5 54" fill="none" stroke="#b85305" strokeWidth="1.5" />
      <ellipse cx="47.5" cy="49.5" rx="2.6" ry="1" fill="#ffffff" opacity="0.55" />

      {scarf && (
        <g>
          <path d="M35 72 Q50 79 65 72 L66 80 Q50 87 34 80 Z" fill="#1e1a2e" opacity="0.1" />
          <path d="M35 69 Q50 76 65 69 L66 78 Q50 85 34 78 Z" fill="#4f9dff" />
          <path d="M42 72.5 L41.5 80.5 M50 74 L50 82 M58 72.5 L58.5 80.5" stroke="#ffd23f" strokeWidth="2.4" />
          <path d="M39 76 L34 95 L43 96 L46 78 Z" fill="#3b82ea" />
          <path d="M38 85 L36.5 91.5" stroke="#ffd23f" strokeWidth="2.2" />
        </g>
      )}
    </g>
  );
}

/* ---------------------------------------------------------------- the rest of the gang */

export function FoxBust({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d="M16 108 C17 88 31 80 50 80 C69 80 83 88 84 108 Z" fill={`url(#${u}furv)`} />
      <path d="M35 108 C36 93 42 86 50 86 C58 86 64 93 65 108 Z" fill={`url(#${u}white)`} />
      <ellipse cx="50" cy="84" rx="22" ry="4.5" fill="#4c2008" opacity="0.16" />

      {/* plush fox ears */}
      <path d="M17 44 C13 28 15 13 21 9 C28 11 39 20 43 28 Z" fill={`url(#${u}fur)`} />
      <path d="M83 44 C87 28 85 13 79 9 C72 11 61 20 57 28 Z" fill={`url(#${u}fur)`} />
      <path d="M21 37 C19 27 20 18 23 14 C27 17 34 23 37 28 Z" fill="#ffe9d6" />
      <path d="M79 37 C81 27 80 18 77 14 C73 17 66 23 63 28 Z" fill="#ffe9d6" />
      <path d="M21 9 C18.5 13 17.5 17 18 21 L25 14 Z M79 9 C81.5 13 82.5 17 82 21 L75 14 Z" fill="#3a2726" />

      {/* chubby rounded fox head */}
      <path
        d="M50 21 C68 21 84 31 86 48 C87 61 81 68 74 74 C66 80 57 84 50 84 C43 84 34 80 26 74 C19 68 13 61 14 48 C16 31 32 21 50 21 Z"
        fill={`url(#${u}fur)`}
      />
      <ellipse cx="50" cy="26" rx="16" ry="3.8" fill="#ffffff" opacity="0.2" />
      {/* sweeping white cheek puffs */}
      <path
        d="M14.5 53 C24 53 36 57 44 65 C47 68 48.5 71 50 71 C51.5 71 53 68 56 65 C64 57 76 53 85.5 53 C84 62 80 69 74 74 C66 80 57 84 50 84 C43 84 34 80 26 74 C20 69 16 62 14.5 53 Z"
        fill={`url(#${u}white)`}
      />
      <BigEye u={u} cx={35} cy={50} r={6.6} warm />
      <BigEye u={u} cx={65} cy={50} r={6.6} warm />
      <path d="M27 40 Q34 36.5 41 39.5 M73 40 Q66 36.5 59 39.5" fill="none" stroke="#9e430c" strokeWidth="2" />
      <Blush u={u} cx={25} cy={62} rx={7} ry={4.6} />
      <Blush u={u} cx={75} cy={62} rx={7} ry={4.6} />
      <Nose x={50} y={64} w={5.2} h={3.8} fill="#231c28" />
      <path d="M50 67.8 L50 70.5 M44 71 Q47 74.5 50 71 Q53 74.5 56 71" fill="none" stroke="#523528" strokeWidth="1.9" />
    </g>
  );
}

export function BearBust({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d="M16 108 C17 88 31 79 50 79 C69 79 83 88 84 108 Z" fill={`url(#${u}furv)`} />
      <path d="M34 108 C35 94 41 88 50 88 C59 88 65 94 66 108 Z" fill="#f3d6b4" />
      <ellipse cx="50" cy="83" rx="22" ry="4.5" fill="#3a200d" opacity="0.16" />

      {/* round teddy ears */}
      <circle cx="22.5" cy="27" r="12.5" fill={`url(#${u}fur)`} />
      <circle cx="77.5" cy="27" r="12.5" fill={`url(#${u}fur)`} />
      <circle cx="23" cy="27.5" r="7" fill="#eec79e" />
      <circle cx="77" cy="27.5" r="7" fill="#eec79e" />

      {/* plump head */}
      <ellipse cx="50" cy="54" rx="36" ry="32" fill={`url(#${u}fur)`} />
      <ellipse cx="50" cy="27" rx="18" ry="4" fill="#ffffff" opacity="0.18" />
      {/* soft cream muzzle */}
      <ellipse cx="50" cy="67" rx="17" ry="12.5" fill="#f7e0c2" />

      <BigEye u={u} cx={36} cy={50.5} r={6.4} warm />
      <BigEye u={u} cx={64} cy={50.5} r={6.4} warm />
      <path d="M29 41 Q35.5 38 41.5 40.5 M71 41 Q64.5 38 58.5 40.5" fill="none" stroke="#663d1e" strokeWidth="2" />
      <Blush u={u} cx={25.5} cy={62} rx={7} ry={4.6} />
      <Blush u={u} cx={74.5} cy={62} rx={7} ry={4.6} />

      <Nose x={50} y={61.5} w={5.8} h={4} fill="#362016" />
      <path d="M50 65.5 L50 68" stroke="#523222" strokeWidth="1.8" />
      <HappyMouth u={u} x={50} y={68} w={6.2} h={6} />
    </g>
  );
}

export function OwlBust({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {/* ear tufts */}
      <path d="M17 31 C15 21 17 13 21 9 C27 13 33 21 37 28 Z" fill={`url(#${u}furv)`} />
      <path d="M83 31 C85 21 83 13 79 9 C73 13 67 21 63 28 Z" fill={`url(#${u}furv)`} />
      {/* chubby owl body */}
      <path d="M50 20 C74 20 86 36 86 60 C86 86 70 104 50 104 C30 104 14 86 14 60 C14 36 26 20 50 20 Z" fill={`url(#${u}fur)`} />
      {/* wings */}
      <path d="M15 65 C9 73 11 88 21 96 C23 86 23 76 21 67 Z" fill={`url(#${u}furv)`} />
      <path d="M85 65 C91 73 89 88 79 96 C77 86 77 76 79 67 Z" fill={`url(#${u}furv)`} />
      {/* creamy belly & scalloped feathers */}
      <path d="M50 64 C64 64 72 76 72 90 C72 100 62 106 50 106 C38 106 28 100 28 90 C28 76 36 64 50 64 Z" fill="#f5e6ce" />
      <path
        d="M40 78 q3 3 6 0 q3 3 6 0 q3 3 6 0 M36 86 q3 3 6 0 q3 3 6 0 q3 3 6 0 q3 3 6 0 M40 94 q3 3 6 0 q3 3 6 0 q3 3 6 0"
        fill="none" stroke="#cfa97c" strokeWidth="1.8"
      />
      {/* heart-shaped facial disc */}
      <path
        d="M50 29 C42 29 34 33 30 39 C23 39 17 45 17 52 C17 61 25 65 34 64 C40 64 46 61 50 56 C54 61 60 64 66 64 C75 65 83 61 83 52 C83 45 77 39 70 39 C66 33 58 29 50 29 Z"
        fill="#fdf5e8"
      />
      {/* golden eye rings & big eyes */}
      <circle cx="34.5" cy="50" r="10.2" fill="#ffbe47" />
      <circle cx="65.5" cy="50" r="10.2" fill="#ffbe47" />
      <BigEye u={u} cx={34.5} cy={50} r={7.2} warm />
      <BigEye u={u} cx={65.5} cy={50} r={7.2} warm />
      <Blush u={u} cx={23.5} cy={61} rx={6} ry={3.8} />
      <Blush u={u} cx={76.5} cy={61} rx={6} ry={3.8} />
      {/* rounded beak */}
      <path d="M45 55.5 Q50 54 55 55.5 Q53 62 50 64.5 Q47 62 45 55.5 Z" fill={`url(#${u}beak)`} />
    </g>
  );
}

export function BunnyBust({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d="M16 108 C17 89 31 81 50 81 C69 81 83 89 84 108 Z" fill={`url(#${u}furv)`} />
      <ellipse cx="50" cy="84" rx="20" ry="4" fill="#6b5c82" opacity="0.14" />

      {/* tall plush ears */}
      <path d="M30 41 C22 27 22 4 30 -3 C38 1 42 22 42 37 Z" fill={`url(#${u}fur)`} />
      <path d="M70 41 C78 27 78 4 70 -3 C62 1 58 22 58 37 Z" fill={`url(#${u}fur)`} />
      <path d="M32 34 C27 24 27 9 31 3 C35 7 38 20 38 32 Z" fill="#ffc4d6" />
      <path d="M68 34 C73 24 73 9 69 3 C65 7 62 20 62 32 Z" fill="#ffc4d6" />

      {/* marshmallow head */}
      <ellipse cx="50" cy="59" rx="33" ry="27" fill={`url(#${u}fur)`} />
      <BigEye u={u} cx={36.5} cy={55.5} r={6.4} />
      <BigEye u={u} cx={63.5} cy={55.5} r={6.4} />
      <Blush u={u} cx={27} cy={66} rx={6.8} ry={4.5} />
      <Blush u={u} cx={73} cy={66} rx={6.8} ry={4.5} />

      {/* pink nose, w-smile & tiny tooth */}
      <Nose x={50} y={63.5} w={4.2} h={3} fill="#ff7aa3" />
      <path d="M50 66.5 L50 68.5 M44.5 68.5 Q47.2 72 50 68.5 Q52.8 72 55.5 68.5" fill="none" stroke="#5c4b6e" strokeWidth="1.8" />
      <rect x="47.4" y="70.2" width="5.2" height="4.4" rx="1.6" fill="#ffffff" />
      <path d="M50 70.4 L50 74.4" stroke="#d5cde3" strokeWidth="0.9" />
    </g>
  );
}

/* ---------------------------------------------------------------- party hat (Baxter's signature) */

export function PartyHat({ u, x, top, tilt = -10, scale = 1 }: { u: string; x: number; top: number; tilt?: number; scale?: number }) {
  const dots: [number, number, string][] = [
    [-6, -4, "#4f9dff"], [5, -6, "#ff5470"], [-1, -13, "#3ccf6e"], [-7, -10, "#ffd23f"],
    [4, -17, "#a66bff"], [7, 0, "#ffd23f"], [-2, 0, "#ff5470"], [1, -22, "#4f9dff"],
  ];
  return (
    <g transform={`translate(${x} ${top}) rotate(${tilt}) scale(${scale})`} strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <clipPath id={`${u}cone`}><path d="M-13 2 L0 -28 L13 2 Z" /></clipPath>
        <linearGradient id={`${u}conef`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6ce0ff" />
          <stop offset="1" stopColor="#2b94e8" />
        </linearGradient>
      </defs>
      <path d="M-13 2 L0 -28 L13 2 Z" fill={`url(#${u}conef)`} />
      <g clipPath={`url(#${u}cone)`}>
        {dots.map(([dx, dy, c], i) => <circle key={i} cx={dx} cy={dy} r="2.4" fill={c} />)}
        <path d="M-13 2 L0 -28 L-3 2 Z" fill="#ffffff" opacity="0.22" />
      </g>
      <path d="M-14.5 1 Q0 6 14.5 1 L14 4.5 Q0 9.5 -14 4.5 Z" fill="#ffd23f" />
      <g transform="translate(0 -29)">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
          <ellipse key={r} cx="0" cy="-3.4" rx="2.3" ry="3.8" fill="#ffd23f" transform={`rotate(${r})`} />
        ))}
        <circle r="3.2" fill="#fff099" />
      </g>
    </g>
  );
}

/* ---------------------------------------------------------------- the Wishes logo */

/** Baxter peeking over his wish list, paws on the scroll, tail curling round. Drawn on 0 0 120 130. */
const TAIL = "M70 108 C92 114 108 100 106 82 C105 72 100 66 94 64";

export function LogoArt({ u }: { u: string }) {
  const fur = `url(#${u}fur)`;
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <SharedDefs u={u} fur={RACCOON_PALETTES[0]} />
        <linearGradient id={`${u}paper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffcf5" />
          <stop offset="1" stopColor="#fce4b8" />
        </linearGradient>
        <linearGradient id={`${u}roll`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde4b2" />
          <stop offset="1" stopColor="#e6b663" />
        </linearGradient>
      </defs>
      {/* striped plush tail */}
      <path d={TAIL} fill="none" stroke={fur} strokeWidth="21" />
      <path d={TAIL} fill="none" stroke="#2c2d3d" strokeWidth="21" strokeDasharray="8 8" strokeDashoffset="4" strokeLinecap="butt" />
      <path d="M80 103 C95 105 103 95 102 83" fill="none" stroke="#ffffff" strokeWidth="2.8" opacity="0.28" />
      {/* body behind the scroll */}
      <path d="M26 126 C24 104 32 88 50 86 L70 86 C88 88 96 104 94 126 Z" fill={`url(#${u}furv)`} />
      {/* the wish list scroll */}
      <g transform="rotate(-5 60 100)">
        <path d="M34 80 L86 80 L86 124 L34 124 Z" fill={`url(#${u}paper)`} />
        <rect x="30" y="74" width="60" height="9" rx="4.5" fill={`url(#${u}roll)`} />
        <rect x="30" y="120" width="60" height="9" rx="4.5" fill={`url(#${u}roll)`} />
        <rect x="42" y="87.5" width="36" height="6" rx="3" fill="#ff7a59" />
        {[98, 107, 116].map((y, i) => (
          <g key={y}>
            <rect x="41" y={y - 3.2} width="6.4" height="6.4" rx="2" fill="#ffffff" />
            {i < 2 && <path d={`M42.4 ${y} L44 ${y + 1.8} L47.6 ${y - 2.6}`} fill="none" stroke="#18a058" strokeWidth="2" />}
            <path d={`M51 ${y} L${i === 1 ? 72 : 78} ${y}`} stroke="#cbb282" strokeWidth="2.4" />
          </g>
        ))}
      </g>
      {/* soft paws gripping the scroll */}
      <ellipse cx="30" cy="96" rx="6.6" ry="8" fill="#323548" transform="rotate(-10 30 96)" />
      <ellipse cx="88" cy="92" rx="6.6" ry="8" fill="#323548" transform="rotate(10 88 92)" />
      <path d="M27 93 L32 92 M27.5 98 L33 97 M85 89 L90.5 89.5 M85.5 94 L91 94.5" stroke="#6f748f" strokeWidth="1.4" />
      {/* head */}
      <g transform="translate(10 -6)">
        <RaccoonBust u={u} body={false} />
        <PartyHat u={u} x={58} top={22} tilt={14} />
      </g>
      {/* sparkles */}
      <path d="M8 30 Q8 36 14 36 Q8 36 8 42 Q8 36 2 36 Q8 36 8 30 Z" fill="#ffc928" />
      <path d="M110 22 Q110 26 114 26 Q110 26 110 30 Q110 26 106 26 Q110 26 110 22 Z" fill="#ff7a59" />
      <circle cx="104" cy="42" r="2" fill="#4f9dff" />
    </g>
  );
}
