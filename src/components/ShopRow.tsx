import Link from "next/link";
import { claimItem } from "@/app/actions/items";
import { recordPurchase } from "@/app/actions/purchases";
import { categoryIcon } from "@/lib/categories";
import { formatMoney } from "@/lib/format";
import { isFund, kindInfo } from "@/lib/kinds";
import { sharedWithLabel } from "@/lib/sharedwishes";
import { storeOf, NO_STORE, type ShopItem } from "@/lib/shopviews";
import { ClaimButton } from "./ClaimButton";
import { StoreLink } from "./BuyNudge";
import { SubmitButton } from "./SubmitButton";

// One wish in a shopping view: what it is, who's on it, and the claim and "bought it" buttons.
// Only ever rendered for shoppers (never for the person the wish is for).

function Status({ it }: { it: ShopItem }) {
  if (it.state === "bought") {
    if (it.mine_qty > 0) return <span className="pill good">✅ You bought this{it.bought_by.length ? ` (with ${it.bought_by.join(" & ")})` : ""}</span>;
    return <span className="pill">✅ Bought by {it.bought_by.length ? it.bought_by.join(" & ") : "someone else"}</span>;
  }
  if (it.state === "mine") return <span className="pill accent">🎀 You&apos;re getting this</span>;
  if (it.state === "taken") return <span className="pill">🎀 {it.claimed_name ?? "Someone"} is getting this</span>;
  return null;
}

function Actions({ it, back }: { it: ShopItem; back: string }) {
  const remaining = Math.max(0, it.quantity - it.bought_qty);
  if (isFund(it.kind)) {
    return it.state === "bought" ? null : <Link className="btn small secondary" href={`/lists/${it.from ?? it.list_id}#item-${it.id}`}>🏦 Chip in</Link>;
  }
  const canClaim = it.state === "open" || (it.state === "mine" && it.bought_qty === 0);
  return (
    <>
      {canClaim && <ClaimButton itemId={it.id} claimed={it.state === "mine"} action={claimItem} from={it.from} back={back} />}
      {(it.state === "open" || it.state === "mine") && remaining > 0 && (
        <details className="buy bought-form">
          <summary className="small pointer fw-700 text-accent">🛍️ I bought it</summary>
          <form action={recordPurchase} className="row mt-8 items-end">
            <input type="hidden" name="item_id" value={it.id} />
            {it.from ? <input type="hidden" name="from" value={it.from} /> : null}
            <input type="hidden" name="back" value={back} />
            {it.quantity > 1 && <input type="hidden" name="quantity" value={remaining} />}
            <label className="grow min-100">{it.quantity > 1 ? "Price each" : "Price paid"}
              <input name="price" inputMode="decimal" defaultValue={it.price_cents ? (it.price_cents / 100).toFixed(2) : ""} />
            </label>
            <label className="grow min-100">Where<input name="store" defaultValue={it.store} /></label>
            <SubmitButton className="btn small">Save</SubmitButton>
          </form>
        </details>
      )}
    </>
  );
}

function Pills({ it, profileId, showStore }: { it: ShopItem; profileId: number; showStore: boolean }) {
  const store = storeOf(it);
  return (
    <div className="row gap-6 mt-4">
      {it.price_cents ? <span className="item-price">{formatMoney(it.price_cents)}</span> : null}
      {it.quantity > 1 && <span className="pill">×{it.quantity}{it.bought_qty ? `, ${it.bought_qty} bought` : ""}</span>}
      {showStore && store !== NO_STORE && <span className="pill">{store}</span>}
      {it.must_have ? <span className="pill must">⭐ Must-have</span> : null}
      {it.surprise ? <span className="pill accent">🤫 Surprise</span> : null}
      {it.kind !== "product" && <span className="pill accent">{kindInfo(it.kind).icon} {kindInfo(it.kind).label}</span>}
      {it.people ? <span className="pill shared" title="One wish for all of them. Claiming it covers everyone.">👫 Shared with {sharedWithLabel(it.people, profileId)}</span> : null}
      <span className="stars" role="img" aria-label={`Wanted ${it.priority} of 3`}>{"★".repeat(it.priority)}</span>
    </div>
  );
}

function Title({ it, className }: { it: ShopItem; className?: string }) {
  return it.url
    ? <StoreLink className={className} href={it.url} itemId={it.id} title={it.title} track={it.state === "open" || it.state === "mine"}>{it.title}</StoreLink>
    : <span className={className}>{it.title}</span>;
}

export function ShopRow({ it, back, profileId, showStore = true, rank }: { it: ShopItem; back: string; profileId: number; showStore?: boolean; rank?: number }) {
  return (
    <div id={`item-${it.id}`} className={`card shop-row is-${it.state}`}>
      {rank ? <span className="shop-rank" aria-label={`Number ${rank}`}>{rank}</span> : null}
      <div className="shop-thumb">
        {it.image_url ? <img src={it.image_url} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span aria-hidden="true">{categoryIcon(it.category)}</span>}
      </div>
      <div className="grow min-0">
        <Title it={it} className="item-title" />
        <Pills it={it} profileId={profileId} showStore={showStore} />
        {(it.variant || it.color || it.size) && <p className="tiny fw-600 m0 mt-4">{[it.variant, it.color && `Color: ${it.color}`, it.size && `Size: ${it.size}`].filter(Boolean).join(" · ")}</p>}
        <div className="row gap-6 mt-6"><Status it={it} /></div>
      </div>
      <div className="shop-actions"><Actions it={it} back={back} /></div>
    </div>
  );
}

export function GalleryCard({ it, back, profileId }: { it: ShopItem; back: string; profileId: number }) {
  return (
    <div id={`item-${it.id}`} className={`card gallery-card is-${it.state}`}>
      <div className="gallery-img">
        {it.image_url ? <img src={it.image_url} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span aria-hidden="true">{categoryIcon(it.category)}</span>}
        {it.state !== "open" && <span className="gallery-flag"><Status it={it} /></span>}
        {it.price_cents ? <span className="gallery-price">{formatMoney(it.price_cents)}</span> : null}
      </div>
      <div className="gallery-body">
        <Title it={it} className="item-title" />
        <Pills it={{ ...it, price_cents: null }} profileId={profileId} showStore />
        <div className="row gap-6 mt-8"><Actions it={it} back={back} /></div>
      </div>
    </div>
  );
}
