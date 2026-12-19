import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sharedWithMe } from "@/lib/access";
import { ListCard } from "@/components/ListCard";
import { freshness } from "@/lib/fresh";
import { SearchAll } from "@/components/SearchAll";

export const metadata = { title: "Family lists" };

export default async function SharedPage() {
  const user = await requireUser();
  const lists = sharedWithMe(user.id);
  const fresh = freshness(user.id, lists.map((l) => l.id));
  const byPerson = new Map<string, typeof lists>();
  for (const l of lists) {
    const k = l.profile_name;
    byPerson.set(k, [...(byPerson.get(k) ?? []), l]);
  }
  return (
    <>
      <div className="section-head">
        <h1 className="m0">Family lists</h1>
        <div className="row gap-6">
          {lists.length > 1 && <Link href="/purchases/compare" className="btn small ghost">⚖️ Compare siblings</Link>}
          <Link href="/purchases/claims" className="btn small ghost">🎀 My claims</Link>
          <Link href="/purchases" className="btn small secondary">🛍️ My shopping</Link>
        </div>
      </div>
      <p className="muted">Lists your families shared with you. Claim a gift so nobody doubles up; the list owner won&apos;t see it.</p>
      {lists.length > 0 && <SearchAll />}
      {lists.length === 0 && (
        <div className="card empty"><div className="big" aria-hidden="true">🏡</div>Nothing shared yet. <Link href="/families">Join or create a family</Link> to see their lists.</div>
      )}
      {[...byPerson.entries()].map(([name, ls]) => (
        <section key={name} className="section">
          <h2>{name}</h2>
          <div className="grid">{ls.map((l) => <ListCard key={l.id} list={l} showOwner fresh={fresh.get(l.id)} />)}</div>
        </section>
      ))}
    </>
  );
}
