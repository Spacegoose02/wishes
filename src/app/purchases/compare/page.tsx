import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { comparableLists, defaultPair, myBoughtCents, shopItems, shoppableList, shoppingOrder, sideStats } from "@/lib/shopviews";
import { Avatar } from "@/components/Avatar";
import { Flash, type SP } from "@/components/Flash";
import { ShoppingTabs } from "@/components/ShoppingTabs";
import { ShopRow } from "@/components/ShopRow";

export const metadata = { title: "Compare siblings" };

// Two lists side by side, so gifts stay fair and a shared wish only gets bought once.
// Lists the viewer is the person for never show up here.
export default async function CompareSiblingsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const lists = comparableLists(user);
  const pick = (k: string) => (typeof sp[k] === "string" ? shoppableList(user, Number(sp[k])) : undefined);
  const fallback = defaultPair(lists);
  const a = pick("a") ?? fallback?.[0];
  const b = pick("b") ?? (fallback && fallback[1].id !== a?.id ? fallback[1] : lists.find((l) => l.id !== a?.id));
  const back = a && b ? `/purchases/compare?a=${a.id}&b=${b.id}` : "/purchases/compare";
  const sides = a && b && a.id !== b.id ? [a, b].map((l) => {
    const items = shoppingOrder(shopItems(user, l));
    return { list: l, items, stats: sideStats(items, user.id, myBoughtCents(user.id, items, l.profile_id), l.profile_id) };
  }) : [];
  const bothIds = sides.length === 2 ? new Set(sides[0].items.filter((i) => sides[1].items.some((j) => j.id === i.id)).map((i) => i.id)) : new Set<number>();
  const [x, y] = sides;
  const gap = x && y ? x.stats.mineCents - y.stats.mineCents : 0;
  const label = (l: (typeof lists)[number]) => `${l.profile_name}: ${l.emoji} ${l.title}${l.occasion ? ` (${l.occasion})` : ""}`;

  return (
    <>
      <Flash searchParams={searchParams} />
      <div className="section-head"><h1 className="m0">⚖️ Compare siblings</h1></div>
      <ShoppingTabs current="/purchases/compare" />
      {lists.length < 2 ? (
        <div className="card empty mt-12"><div className="big" aria-hidden="true">⚖️</div>You need at least two lists to shop from to compare them. <Link href="/shared">See family lists</Link>.</div>
      ) : (
        <form method="get" className="card filters mt-12">
          <select name="a" defaultValue={a?.id} aria-label="First list">
            {lists.map((l) => <option key={l.id} value={l.id}>{label(l)}</option>)}
          </select>
          <span className="fw-700" aria-hidden="true">vs</span>
          <select name="b" defaultValue={b?.id} aria-label="Second list">
            {lists.map((l) => <option key={l.id} value={l.id}>{label(l)}</option>)}
          </select>
          <button className="btn small">Compare</button>
        </form>
      )}
      {a && b && a.id === b.id && <p className="small muted">Pick two different lists.</p>}

      {x && y && (
        <>
          <div className="card mt-12 compare-summary">
            {sides.map((s) => (
              <div key={s.list.id} className="stat">
                <span className="row gap-6"><Avatar id={s.list.profile_avatar} size={24} /><strong>{s.list.profile_name}</strong></span>
                <span className="small">{s.stats.covered} of {s.stats.wishes} covered{s.stats.coveredCents ? ` · ${formatMoney(s.stats.coveredCents)}` : ""}</span>
                <span className="small muted">From you: {s.stats.mineCount} {s.stats.mineCount === 1 ? "gift" : "gifts"}{s.stats.mineCents ? `, ${formatMoney(s.stats.mineCents)}` : ""}</span>
              </div>
            ))}
            <p className="small m0 full">
              {gap === 0
                ? "You're even so far. 👍"
                : `You've put ${formatMoney(Math.abs(gap))} more toward ${gap > 0 ? x.list.profile_name : y.list.profile_name} so far.`}
              {bothIds.size > 0 && ` ${bothIds.size} shared ${bothIds.size === 1 ? "wish shows" : "wishes show"} on both lists; one gift covers both.`}
            </p>
          </div>
          <div className="compare-cols mt-12">
            {sides.map((s) => (
              <section key={s.list.id} className="stack">
                <div className="section-head">
                  <h2 className="m0 row gap-8"><Avatar id={s.list.profile_avatar} size={26} /> {s.list.profile_name}</h2>
                  <Link className="btn small ghost" href={`/lists/${s.list.id}/shop`}>🛒 Shop</Link>
                </div>
                <p className="tiny muted m0">{s.list.emoji} {s.list.title} · {s.stats.open} still available</p>
                {s.items.length === 0 && <div className="card empty">Nothing on this list yet.</div>}
                <div className="items">
                  {s.items.map((it) => (
                    <div key={it.id} className={bothIds.has(it.id) ? "on-both" : undefined}>
                      {bothIds.has(it.id) && <span className="fits-tag">👫 On both lists</span>}
                      <ShopRow it={it} back={back} profileId={s.list.profile_id} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
