import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { daysUntil, formatMoney } from "@/lib/format";
import { claimShares, myClaims, type ClaimRow } from "@/lib/shopviews";
import { coParents, kidShares, kidTotals, kidsClaims, managedKids, type KidClaim } from "@/lib/coparents";
import { shareWord, type Share } from "@/lib/split";
import { STAGES } from "@/lib/giftstage";
import type { SheetId } from "@/lib/printsheets";
import { claimItem } from "../../actions/items";
import { recordPurchase, saveGiftStage } from "../../actions/purchases";
import { Avatar } from "@/components/Avatar";
import { ClaimButton } from "@/components/ClaimButton";
import { Flash, type SP } from "@/components/Flash";
import { ShoppingTabs } from "@/components/ShoppingTabs";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Claims" };

const FILTERS = [
  { id: "", label: "Everything" },
  { id: "tobuy", label: "🛒 To buy" },
  { id: "bought", label: "🛍️ Bought" },
  { id: "arrived", label: "📦 Arrived" },
  { id: "wrapped", label: "🎀 Wrapped" },
  { id: "given", label: "🎁 Given" },
] as const;

const STATUS = { tobuy: { icon: "🛒", label: "To buy" }, ...Object.fromEntries(STAGES.map((s) => [s.id, s])) } as Record<ClaimRow["status"], { icon: string; label: string }>;

// The print sheet that matches each filter: bought gifts are the ones waiting to arrive.
const PRINT_SHEET: Record<(typeof FILTERS)[number]["id"], SheetId> = { "": "shopping", tobuy: "shopping", bought: "arrivals", arrived: "bought", wrapped: "bought", given: "bought" };

function nextStage(st: ClaimRow["status"]) {
  const i = STAGES.findIndex((s) => s.id === st);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : undefined;
}

// Everything the user has said they'll get, across every list, grouped by who it's for.
export default async function MyClaimsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const show = FILTERS.some((f) => f.id === sp.show) ? (sp.show as ClaimRow["status"]) : "";
  // Co-parents see their kids as one household: every claim and purchase on the kids' lists, by anyone.
  const kids = managedKids(user.id);
  const family = sp.who === "kids" && kids.length > 0;
  const qs = (o: { who?: string; show?: string }) => {
    const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]).toString();
    return `/purchases/claims${q ? `?${q}` : ""}`;
  };
  const whoParam = family ? "kids" : "";
  const back = qs({ who: whoParam, show });
  const rows: (ClaimRow & Partial<Pick<KidClaim, "buyer_id" | "buyer_name">>)[] = family ? kidsClaims(user, kids) : myClaims(user);
  const shown = show ? rows.filter((r) => r.status === show) : rows;
  // A shared wish shows under each kid it's for, with their share of the cost.
  const kidIds = new Set(kids.map((k) => k.id));
  const byPerson = new Map<number, (ClaimRow & Partial<Pick<KidClaim, "buyer_id" | "buyer_name">> & { share: Share })[]>();
  for (const r of shown) {
    for (const share of family ? kidShares(r, kidIds) : claimShares(r)) byPerson.set(share.profile_id, [...(byPerson.get(share.profile_id) ?? []), { ...r, share }]);
  }
  const totals = family ? new Map(kidTotals(kids, shown as KidClaim[]).map((t) => [t.kid.id, t])) : undefined;
  const partners = family ? coParents(user.id, kids) : [];
  const count = (id: string) => (id ? rows.filter((r) => r.status === id).length : rows.length);
  const toBuyCents = rows.filter((r) => r.status === "tobuy").reduce((s, r) => s + (r.price_cents ?? 0) * r.quantity, 0);
  const whoName = (r: { buyer_id?: number | null; buyer_name?: string }) => (r.buyer_id === user.id ? "You" : r.buyer_name || "Someone");
  return (
    <div className="narrow-820">
      <Flash searchParams={searchParams} />
      <div className="section-head">
        <h1 className="m0">{family ? "👪 Our kids' claims" : "🎀 My claims"}</h1>
        <div className="row gap-8">
          {toBuyCents > 0 && <span className="muted small">About {formatMoney(toBuyCents)} still to buy</span>}
          {rows.length > 0 && !family && <Link href={`/purchases/print?sheet=${PRINT_SHEET[show]}`} className="btn small ghost">🖨️ Print</Link>}
        </div>
      </div>
      <ShoppingTabs current="/purchases/claims" />
      {kids.length > 0 && (
        <div className="row gap-8 mt-8 items-center">
          <nav className="seg" aria-label="Whose claims">
            <Link href={qs({ show })} aria-current={!family ? "true" : undefined}>🎀 Mine</Link>
            <Link href={qs({ who: "kids", show })} aria-current={family ? "true" : undefined}>👪 Our kids</Link>
          </nav>
        </div>
      )}
      <p className="small muted">
        {family
          ? <>Every claim and purchase on {kids.length > 1 ? `${kids.slice(0, -1).map((k) => k.name).join(", ")} and ${kids[kids.length - 1].name}` : kids[0].name}&apos;s lists, by anyone{partners.length ? <>, shared with {partners.map((p) => p.name).join(" & ")}</> : ""}. The kids never see this.</>
          : <>Everything you said you&apos;d get, on every list. Only you see this.</>}
      </p>
      <div className="row chips gap-6">
        {FILTERS.map((f) => (
          <Link key={f.id} href={qs({ who: whoParam, show: f.id })} className={`pill ${show === f.id ? "accent" : ""}`} aria-current={show === f.id ? "page" : undefined}>
            {f.label} ({count(f.id)})
          </Link>
        ))}
      </div>
      {shown.length === 0 && (
        <div className="card empty mt-12"><div className="big" aria-hidden="true">🎀</div>{rows.length ? "Nothing here right now." : family ? "Nobody has claimed anything on the kids' lists yet." : <>No claims yet. Open a <Link href="/shared">family list</Link> and tap &quot;I&apos;ll get it&quot;.</>}</div>
      )}
      {[...byPerson.values()].map((list) => {
        const who = list[0].share;
        const cents = list.reduce((s, r) => s + r.share.cents, 0);
        return (
          <section key={who.profile_id} className="section">
            <div className="section-head">
              <h2 className="m0 row gap-8"><Avatar id={who.avatar} size={28} /> {who.name}</h2>
              <span className="muted small">{list.length} {list.length === 1 ? "gift" : "gifts"}{cents ? ` · ${formatMoney(cents)}` : ""}</span>
            </div>
            {totals?.get(who.profile_id) && (
              <div className="row chips gap-6 mb-6">
                {totals.get(who.profile_id)!.by.map((b) => (
                  <span key={`${b.id ?? b.name}`} className={`pill${b.id === user.id ? " accent" : ""}`} title={`${formatMoney(b.spent_cents)} bought · ${formatMoney(b.planned_cents)} claimed, not bought yet`}>
                    {b.parent ? "👪" : "🎁"} {whoName({ buyer_id: b.id, buyer_name: b.name })} {formatMoney(b.spent_cents + b.planned_cents)}
                  </span>
                ))}
              </div>
            )}
            <div className="card">
              {list.map((r) => {
                const days = daysUntil(r.event_date);
                const st = STATUS[r.status];
                const next = nextStage(r.status);
                const others = r.share.of > 1 ? (family ? kidShares(r, kidIds) : claimShares(r)).filter((x) => x.profile_id !== who.profile_id).map((x) => x.name) : [];
                return (
                  <div key={`${r.key}-${who.profile_id}`} className="notice items-center">
                    <div className="shop-thumb small-thumb">{r.image_url ? <img src={r.image_url} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span aria-hidden="true">🎁</span>}</div>
                    <div className="grow min-0">
                      <div className="msg">
                        {r.quantity > 1 ? `${r.quantity} × ` : ""}
                        {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer nofollow">{r.title}</a> : r.title}
                      </div>
                      <div className="tiny muted">
                        <span className={`pill${r.status === "tobuy" ? " accent" : r.status === "given" ? " good" : ""}`}>{st.icon} {st.label}</span>{" "}
                        {family && <span className="pill">🎀 {whoName(r)}</span>}{" "}
                        {others.length > 0 && <span className="pill shared" title="One gift for all of them, so the cost is split evenly in each person's total.">👫 Shared with {others.join(" & ")}</span>}{" "}
                        {r.pending && "waiting for review · "}
                        {r.item_id ? <Link href={`/lists/${r.list_id}#item-${r.item_id}`}>{r.list_emoji} {r.list_title}</Link> : <>{r.list_emoji} {r.list_title}</>}
                        {r.store ? ` · ${r.store}` : ""}
                        {days !== undefined && r.status !== "given" && (days >= 0 ? ` · ${days === 0 ? "today!" : `${days} days to go`}` : " · event passed")}
                      </div>
                    </div>
                    {r.share.of > 1 && r.price_cents ? (
                      <div className="no-break text-right">
                        <strong>{formatMoney(r.share.cents)}</strong>
                        <div className="tiny muted">{shareWord(r.share.of)} of {formatMoney(r.price_cents * r.quantity)}</div>
                      </div>
                    ) : (
                      <strong className="no-break">{r.price_cents ? formatMoney(r.price_cents * r.quantity) : ""}</strong>
                    )}
                    <div className="shop-actions">
                      {family && r.buyer_id !== user.id ? null : r.status === "tobuy" && r.item_id ? (
                        <>
                          <form action={recordPurchase}>
                            <input type="hidden" name="item_id" value={r.item_id} />
                            <input type="hidden" name="back" value={back} />
                            {r.quantity > 1 && <input type="hidden" name="quantity" value={r.quantity} />}
                            <SubmitButton className="btn small">✔ Mark bought</SubmitButton>
                          </form>
                          <ClaimButton itemId={r.item_id} claimed action={claimItem} back={back} />
                        </>
                      ) : next && r.purchase_id ? (
                        <form action={saveGiftStage}>
                          <input type="hidden" name="purchase_id" value={r.purchase_id} />
                          <input type="hidden" name="back" value={back} />
                          <SubmitButton name="stage" value={next.id} className="btn small secondary">{next.icon} Mark {next.label.toLowerCase()}</SubmitButton>
                        </form>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      <p className="tiny muted mt-16">Hiding spots and the full gift closet are on the <Link href="/purchases#closet">overview</Link>.</p>
    </div>
  );
}
