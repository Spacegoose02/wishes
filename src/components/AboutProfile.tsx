import Link from "next/link";
import { profileAge, sizeSummary } from "@/lib/profile";
import type { Profile } from "@/lib/types";

// Quick facts for shoppers: age, what they love, what to skip, and sizes.
// `address`: "show" for shoppers who may see where to ship, "locked" to hint that claiming reveals it.
export function AboutProfile({ p, editHref, address }: { p: Profile; editHref?: string; address?: "show" | "locked" }) {
  const age = profileAge(p);
  const sizes = sizeSummary(p);
  const ship = p.ship_address && address ? (
    address === "show" ? (
      <p className="small m0 mt-4">📬 <strong>Ship to:</strong> <span style={{ whiteSpace: "pre-line" }}>{p.ship_address}</span></p>
    ) : (
      <p className="small muted m0 mt-4">📬 Claim a wish to see where to ship it.</p>
    )
  ) : null;
  if (age === undefined && !p.likes && !p.dislikes && !sizes && !p.gift_notes) {
    if (ship) return <div className="card about mt-12"><strong>About {p.name}</strong>{ship}</div>;
    return editHref ? (
      <p className="small muted" style={{ margin: "8px 0 0" }}>
        <Link href={editHref}>Add {p.name}&apos;s age, likes and sizes</Link> so shoppers and Baxter, the gift raccoon, can pick better.
      </p>
    ) : null;
  }
  return (
    <div className="card about mt-12">
      <div className="row between">
        <strong>About {p.name}{age !== undefined ? `, ${age}` : ""}</strong>
        {editHref && <Link href={editHref} className="tiny">✏️ edit</Link>}
      </div>
      {p.likes && <p className="small m0 mt-6">💚 <strong>Loves:</strong> {p.likes}</p>}
      {p.dislikes && <p className="small m0 mt-4">🚫 <strong>Skip:</strong> {p.dislikes}</p>}
      {sizes && <p className="small m0 mt-4">📏 <strong>Sizes:</strong> {sizes}</p>}
      {p.gift_notes && <p className="small muted m0 mt-4">📝 {p.gift_notes}</p>}
      {ship}
    </div>
  );
}
