import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { searchAllLists } from "@/lib/search";
import { Avatar } from "@/components/Avatar";
import { SearchAll } from "@/components/SearchAll";
import type { SP } from "@/components/Flash";
import { categoryIcon } from "@/lib/categories";
import { formatMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Search all lists" };

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const { groups, total } = searchAllLists(user.id, q);
  return (
    <>
      <div className="section-head mt-8">
        <h1 className="m0">Search all lists</h1>
      </div>
      <p className="muted">Every wish list you can see, yours and your families&apos;. Matches names, stores, notes, colors and styles.</p>
      <SearchAll q={q} autoFocus={!q} />
      {q && (
        <p className="small muted mt-12" role="status">
          {total} {total === 1 ? "wish" : "wishes"} matching &ldquo;{q}&rdquo;{groups.length > 1 ? ` for ${groups.length} people` : ""}
        </p>
      )}
      {q && total === 0 && (
        <div className="card empty"><div className="big" aria-hidden="true">🔎</div>Nothing on any list matches that. Try a shorter word.</div>
      )}
      {groups.map((g) => {
        const manyLists = new Set(g.hits.map((h) => h.list.id)).size > 1;
        return (
          <section key={g.profile_id} className="section" aria-labelledby={`who-${g.profile_id}`}>
            <h2 id={`who-${g.profile_id}`} className="row gap-8">
              <Avatar id={g.avatar} size={32} title="" />
              {g.mine ? "You" : g.name} <span className="small muted fw-600">({g.hits.length})</span>
            </h2>
            <div className="stack">
              {g.hits.map(({ item: it, list }) => {
                const details = [it.variant, it.color && `Color: ${it.color}`].filter(Boolean);
                return (
                  <Link key={it.id} href={`/lists/${list.id}?${new URLSearchParams({ q })}#item-${it.id}`} className="card item search-hit">
                    <div className="item-img">
                      {it.image_url ? <img src={it.image_url} alt="" referrerPolicy="no-referrer" loading="lazy" /> : categoryIcon(it.category)}
                    </div>
                    <div className="min-0">
                      <span className="item-title">{it.title}</span>
                      <div className="row gap-8" style={{ marginTop: 2 }}>
                        {it.price_cents ? <span className="item-price">{formatMoney(it.price_cents)}</span> : null}
                        {it.store && <span className="pill">{it.store}</span>}
                        {manyLists && <span className="pill">📋 {list.title}</span>}
                      </div>
                      {details.length > 0 && <p className="small m0 mt-6 fw-600">{details.join(" · ")}</p>}
                      {it.notes && <p className="small muted m0 mt-4 clamp-2">{it.notes}</p>}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
