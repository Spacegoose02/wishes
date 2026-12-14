import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getUser, requireUser } from "@/lib/auth";
import { getList, isRecipient, listAccess } from "@/lib/access";
import { daysUntil, formatMoney } from "@/lib/format";
import { budgetLeft, claimedFor, toBuy } from "@/lib/shopping";
import { byBudget, byPriority, byStore, boughtByMe, boughtByOthers, canShop, PRICE_BANDS, shopItems, shoppingOrder, type BandId, type ShopItem } from "@/lib/shopviews";
import { claimItem } from "../../../actions/items";
import { Avatar } from "@/components/Avatar";
import { BuyNudge } from "@/components/BuyNudge";
import { Flash, type SP } from "@/components/Flash";
import { GalleryCard, ShopRow } from "@/components/ShopRow";

type Params = Promise<{ id: string }>;

const VIEWS = {
  checklist: { icon: "✅", label: "Shopping mode", hint: "Still available first. Tap to claim and it drops down to your pile." },
  priority: { icon: "⭐", label: "Most wanted", hint: "Must-haves and top wishes first, in the order they ranked them." },
  store: { icon: "🏬", label: "By store", hint: "One cart at a time. Stores with the most still to buy come first." },
  budget: { icon: "💵", label: "By budget", hint: "Grouped by price, cheapest first." },
  gallery: { icon: "🖼️", label: "Gallery", hint: "Big pictures for quick browsing on a phone." },
} as const;
type View = keyof typeof VIEWS;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const user = await getUser();
  const list = user ? getList(Number((await params).id)) : undefined;
  if (!user || !list || !canShop(user, list)) return { title: "Shop" };
  return { title: `Shop ${list.title} (${list.profile_name})` };
}

function bandLabel(id: BandId): string {
  if (id === "none") return "No price yet";
  const b = PRICE_BANDS.find((x) => x.id === id)!;
  const money = (c: number) => formatMoney(c).replace(/\.00$/, "");
  if (b.min === 0) return `Under ${money(b.max)}`;
  if (b.max === Infinity) return `${money(b.min)} and up`;
  return `${money(b.min)} to ${money(b.max)}`;
}

function GroupHead({ label, openCount, openCents, note }: { label: string; openCount: number; openCents: number; note?: string }) {
  return (
    <div className="section-head mt-12">
      <h3 className="m0">{label}</h3>
      <span className="small muted">{note ?? (openCount ? `${openCount} still available${openCents ? `, about ${formatMoney(openCents)}` : ""}` : "All covered 🎉")}</span>
    </div>
  );
}

export default async function ShopListPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const user = await requireUser();
  const list = getList(Number((await params).id));
  if (!list || listAccess(user, list) === "none") notFound();
  // The list's own person never gets a view that shows who's buying what.
  if (isRecipient(user.id, list)) redirect(`/lists/${list.id}`);
  const sp = await searchParams;
  const view: View = typeof sp.view === "string" && sp.view in VIEWS ? (sp.view as View) : "checklist";
  const back = `/lists/${list.id}/shop${view === "checklist" ? "" : `?view=${view}`}`;
  const items = shopItems(user, list);
  const open = items.filter((i) => i.state === "open");
  const mine = items.filter((i) => i.state === "mine");
  const days = daysUntil(list.event_date);
  const budget = budgetLeft(user.id, list.profile_id, list.occasion, new Date().getFullYear());
  const row = (it: ShopItem, extra: { showStore?: boolean; rank?: number } = {}) => (
    <ShopRow key={it.id} it={it} back={back} profileId={list.profile_id} {...extra} />
  );
  const buyable = Object.fromEntries(items.filter((i) => (i.state === "open" || i.state === "mine") && i.bought_qty < i.quantity)
    .map((i) => [i.id, { unclaimed: i.state === "open", from: i.from }]));

  let body: React.ReactNode;
  if (!items.length) {
    body = <div className="card empty"><div className="big" aria-hidden="true">🌟</div>Nothing to shop for on this list yet.</div>;
  } else if (view === "checklist") {
    const sections = [
      { key: "open", label: "Still available", items: shoppingOrder(open) },
      { key: "mine", label: "You're getting", items: shoppingOrder(mine) },
      { key: "taken", label: "Someone else is getting", items: shoppingOrder(items.filter((i) => i.state === "taken")) },
      { key: "bought-me", label: "You bought", items: shoppingOrder(items.filter(boughtByMe)) },
      { key: "bought", label: "Bought by others", items: shoppingOrder(items.filter(boughtByOthers)) },
    ];
    body = sections.filter((s) => s.items.length).map((s) => (
      s.key === "taken" || s.key === "bought" ? (
        <details key={s.key} className="mt-12">
          <summary className="pointer fw-700">{s.label} ({s.items.length})</summary>
          <div className="items mt-8">{s.items.map((it) => row(it))}</div>
        </details>
      ) : (
        <div key={s.key}>
          <GroupHead label={`${s.label} (${s.items.length})`} openCount={s.key === "open" ? s.items.length : 0} openCents={s.key === "open" ? s.items.reduce((t, i) => t + (i.price_cents ?? 0) * i.quantity, 0) : 0}
            note={s.key === "mine" ? `About ${formatMoney(s.items.reduce((t, i) => t + (i.price_cents ?? 0) * i.quantity, 0))}` : undefined} />
          {s.key === "mine" && <p className="tiny muted m0 mb-6">Bought one? Tap &quot;I bought it&quot; so it moves to your gift closet.</p>}
          <div className="items">{s.items.map((it) => row(it))}</div>
        </div>
      )
    ));
    if (!open.length) body = <><div className="card empty mt-12"><div className="big" aria-hidden="true">🎉</div>Everything on this list is covered.</div>{body}</>;
  } else if (view === "priority") {
    const ranked = items.some((i) => i.rank !== null);
    let n = 0;
    body = byPriority(items).map((g) => (
      <div key={g.id}>
        <GroupHead label={g.label} openCount={g.items.filter((i) => i.state === "open").length} openCents={g.items.filter((i) => i.state === "open").reduce((t, i) => t + (i.price_cents ?? 0) * i.quantity, 0)} />
        <div className="items">{g.items.map((it) => row(it, { rank: ranked ? ++n : undefined }))}</div>
      </div>
    ));
  } else if (view === "store") {
    body = byStore(items).map((g) => (
      <div key={g.key}>
        <GroupHead label={`🏬 ${g.label}`} openCount={g.openCount} openCents={g.openCents} />
        <div className="items">{g.items.map((it) => row(it, { showStore: false }))}</div>
      </div>
    ));
  } else if (view === "budget") {
    // What's left once the gifts already claimed for this person (on any list) are bought too.
    // A shared wish only counts this person's share.
    const claimed = budget ? claimedFor(toBuy(user), list.profile_id) : 0;
    const left = budget ? budget.amount_cents - budget.spent_cents - claimed : 0;
    const used = budget ? Math.min(100, Math.round(((budget.amount_cents - Math.max(0, left)) / Math.max(1, budget.amount_cents)) * 100)) : 0;
    const fits = (it: ShopItem) => budget && it.price_cents ? it.price_cents * it.quantity <= left : false;
    body = (
      <>
        {budget ? (
          <div className="card mt-12">
            <div className="row gap-8">
              <strong className="grow">Your budget for {list.profile_name}{budget.occasion ? ` (${budget.occasion})` : ""}</strong>
              <span className={`small fw-700${left < 0 ? " text-bad" : ""}`}>{left < 0 ? `${formatMoney(-left)} over` : `${formatMoney(left)} left of ${formatMoney(budget.amount_cents)}`}</span>
            </div>
            <div className={`progress mt-6${left < 0 ? " over" : ""}`} role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used"><span style={{ width: `${used}%` }} /></div>
            <p className="tiny muted m0 mt-6">{formatMoney(budget.spent_cents)} spent and {formatMoney(claimed)} claimed so far. Wishes that fit what&apos;s left are marked 👍. <Link href="/purchases/planner">Change budgets in the gift planner</Link>.</p>
          </div>
        ) : (
          <p className="small muted mt-12">Want to see what fits? <Link href="/purchases/planner">Set a budget for {list.profile_name}</Link> in the gift planner.</p>
        )}
        {byBudget(items, bandLabel).map((g) => (
          <div key={g.key}>
            <GroupHead label={g.label} openCount={g.openCount} openCents={g.openCents} />
            <div className="items">
              {g.items.map((it) => (
                <div key={it.id} className={fits(it) && it.state === "open" ? "fits" : undefined}>
                  {fits(it) && it.state === "open" ? <span className="fits-tag">👍 Fits your budget</span> : null}
                  {row(it)}
                </div>
              ))}
            </div>
          </div>
        ))}
      </>
    );
  } else {
    body = <div className="gallery mt-12">{shoppingOrder(items).map((it) => <GalleryCard key={it.id} it={it} back={back} profileId={list.profile_id} />)}</div>;
  }

  return (
    <>
      <Flash searchParams={searchParams} />
      {Object.keys(buyable).length > 0 && <BuyNudge buyable={buyable} claim={claimItem} />}
      <div className="section-head mt-8">
        <div className="row items-start">
          <span style={{ fontSize: "2.2rem", lineHeight: 1 }} aria-hidden="true">{list.emoji}</span>
          <div>
            <h1 className="mb-4">Shop {list.title}</h1>
            <div className="row gap-6">
              <span className="row gap-6"><Avatar id={list.profile_avatar} size={22} /><span className="small fw-700">{list.profile_name}</span></span>
              {list.occasion && <span className="pill accent">{list.occasion}</span>}
              {days !== undefined && days >= 0 && <span className="pill good">{days === 0 ? "Today!" : `${days} days to go`}</span>}
              <span className="pill">{open.length} of {items.length} still available</span>
              {mine.length > 0 && <span className="pill accent">🎀 {mine.length} yours to buy</span>}
            </div>
          </div>
        </div>
        <div className="row gap-6">
          <Link href={`/lists/${list.id}`} className="btn small ghost">← Full list</Link>
          <Link href="/purchases/claims" className="btn small secondary">🎀 My claims</Link>
          <Link href={`/lists/${list.id}/print?view=shop`} className="btn small ghost">🖨️ Print</Link>
        </div>
      </div>
      <nav className="view-tabs mt-12" aria-label="Shopping views">
        {(Object.entries(VIEWS) as [View, (typeof VIEWS)[View]][]).map(([k, v]) => (
          <Link key={k} href={`/lists/${list.id}/shop${k === "checklist" ? "" : `?view=${k}`}`} aria-current={view === k ? "page" : undefined}>
            <span aria-hidden="true">{v.icon}</span> {v.label}
          </Link>
        ))}
      </nav>
      <p className="small muted mt-8 mb-0">{VIEWS[view].hint} {list.profile_name} can&apos;t see any of this.</p>
      <section className="mb-24">{body}</section>
    </>
  );
}
