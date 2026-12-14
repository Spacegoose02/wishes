import Link from "next/link";
import type { CSSProperties } from "react";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { MAX_COMPARE, alsoOn, comparableLists, defaultGroup, myBoughtCents, shopItems, shoppableList, shoppingOrder, sideStats } from "@/lib/shopviews";
import { Avatar } from "@/components/Avatar";
import { Flash, type SP } from "@/components/Flash";
import { ShoppingTabs } from "@/components/ShoppingTabs";
import { ShopRow } from "@/components/ShopRow";

export const metadata = { title: "Compare siblings" };

const names = (n: string[]) => (n.length <= 2 ? n.join(" and ") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);

// Two or more lists side by side, so gifts stay fair and a shared wish only gets bought once.
// Lists the viewer is the person for never show up here.
export default async function CompareSiblingsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const lists = comparableLists(user);
  // ?l=1&l=2&l=3 picks the lists; older links used ?a=1&b=2.
  const asked = [sp.l, sp.a, sp.b].flatMap((v) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []));
  const submitted = "l" in sp || "a" in sp;
  const picked: typeof lists = [];
  for (const id of asked) {
    const l = shoppableList(user, Number(id));
    if (l && !picked.some((p) => p.id === l.id) && picked.length < MAX_COMPARE) picked.push(l);
  }
  const chosen = submitted ? picked : defaultGroup(lists);
  const back = chosen.length ? `/purchases/compare?${chosen.map((l) => `l=${l.id}`).join("&")}` : "/purchases/compare";
  const sides = chosen.length >= 2 ? chosen.map((l) => {
    const items = shoppingOrder(shopItems(user, l));
    return { list: l, items, stats: sideStats(items, user.id, myBoughtCents(user.id, items, l.profile_id), l.profile_id) };
  }) : [];
  const shared = alsoOn(sides);
  const ranked = [...sides].sort((p, q) => q.stats.mineCents - p.stats.mineCents);
  const most = ranked[0];
  const least = ranked[ranked.length - 1];
  const gap = most && least ? most.stats.mineCents - least.stats.mineCents : 0;
  const label = (l: (typeof lists)[number]) => `${l.profile_name}: ${l.emoji} ${l.title}${l.occasion ? ` (${l.occasion})` : ""}`;
  const isChosen = new Set(chosen.map((l) => l.id));

  return (
    <>
      <Flash searchParams={searchParams} />
      <div className="section-head"><h1 className="m0">⚖️ Compare siblings</h1></div>
      <ShoppingTabs current="/purchases/compare" />
      {lists.length < 2 ? (
        <div className="card empty mt-12"><div className="big" aria-hidden="true">⚖️</div>You need at least two lists to shop from to compare them. <Link href="/shared">See family lists</Link>.</div>
      ) : (
        <form method="get" className="card mt-12 compare-pick">
          <fieldset>
            <legend className="small fw-700">Lists to compare <span className="muted">(up to {MAX_COMPARE})</span></legend>
            <div className="compare-options">
              {lists.map((l) => (
                <label key={l.id} className="compare-option">
                  <input type="checkbox" name="l" value={l.id} defaultChecked={isChosen.has(l.id)} />
                  <Avatar id={l.profile_avatar} size={22} />
                  <span>{label(l)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="btn small">Compare</button>
        </form>
      )}
      {lists.length >= 2 && chosen.length < 2 && <p className="small muted">Pick at least two lists.</p>}
      {asked.length > picked.length && picked.length === MAX_COMPARE && <p className="small muted">Showing the first {MAX_COMPARE} lists.</p>}

      {sides.length >= 2 && (
        <>
          <div className="card mt-12 compare-summary">
            {sides.map((s) => (
              <div key={s.list.id} className="stat">
                <a className="row gap-6" href={`#cmp-${s.list.id}`}><Avatar id={s.list.profile_avatar} size={24} /><strong>{s.list.profile_name}</strong></a>
                <span className="small">{s.stats.covered} of {s.stats.wishes} covered{s.stats.coveredCents ? ` · ${formatMoney(s.stats.coveredCents)}` : ""}</span>
                <span className="small muted">From you: {s.stats.mineCount} {s.stats.mineCount === 1 ? "gift" : "gifts"}{s.stats.mineCents ? `, ${formatMoney(s.stats.mineCents)}` : ""}</span>
              </div>
            ))}
            <p className="small m0 full">
              {gap === 0
                ? "You're even so far. 👍"
                : sides.length === 2
                  ? `You've put ${formatMoney(gap)} more toward ${most.list.profile_name} so far.`
                  : `You've put the most toward ${most.list.profile_name} and the least toward ${least.list.profile_name} so far, ${formatMoney(gap)} apart.`}
              {shared.size > 0 && ` ${shared.size} shared ${shared.size === 1 ? "wish shows" : "wishes show"} on more than one list; one gift covers ${sides.length === 2 ? "both" : "everyone it's for"}.`}
            </p>
          </div>
          {sides.length > 1 && <p className="tiny muted swipe-hint">Swipe sideways to see each list.</p>}
          <div className="compare-cols mt-12" style={{ "--cols": sides.length } as CSSProperties}>
            {sides.map((s) => (
              <section key={s.list.id} id={`cmp-${s.list.id}`} className="stack" aria-label={`${s.list.profile_name}'s list`}>
                <div className="section-head">
                  <h2 className="m0 row gap-8"><Avatar id={s.list.profile_avatar} size={26} /> {s.list.profile_name}</h2>
                  <Link className="btn small ghost" href={`/lists/${s.list.id}/shop`}>🛒 Shop</Link>
                </div>
                <p className="tiny muted m0">{s.list.emoji} {s.list.title} · {s.stats.open} still available</p>
                {s.items.length === 0 && <div className="card empty">Nothing on this list yet.</div>}
                <div className="items">
                  {s.items.map((it) => {
                    const others = shared.get(it.id)?.get(s.list.id);
                    return (
                      <div key={it.id} className={others ? "on-both" : undefined}>
                        {others && <span className="fits-tag">👫 {sides.length === 2 ? "On both lists" : `Also for ${names(others)}`}</span>}
                        <ShopRow it={it} back={back} profileId={s.list.profile_id} />
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
