import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatMoney, currencySymbol } from "@/lib/format";
import { ideasFor, jarPeople, surpriseTargets } from "@/lib/ideajar";
import { dropIdea, ideaToSurprise, saveIdea } from "../actions/ideajar";
import { Avatar } from "@/components/Avatar";
import { Flash, type SP } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { When } from "@/components/When";

export const metadata = { title: "Idea jar" };

// A giver's private gift ideas, per person. Nobody else ever sees these.
export default async function IdeaJarPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const people = jarPeople(user.id);
  const who = people.find((p) => p.id === Number(sp.who))?.id;
  const ideas = ideasFor(user.id);
  const count = (id: number) => ideas.filter((i) => i.profile_id === id).length;
  const shown = who ? ideas.filter((i) => i.profile_id === who) : ideas;
  const byId = new Map(people.map((p) => [p.id, p]));

  return (
    <div className="narrow-820">
      <Flash searchParams={searchParams} />
      <p className="small m0"><Link href="/purchases">← My shopping</Link></p>
      <h1 className="mb-4">💡 Idea jar</h1>
      <p className="muted m0">
        Jot down gift ideas whenever they come to you. They&apos;re private: not the person, not other shoppers, not Baxter.
        When you&apos;re ready, turn one into a surprise gift so nobody else buys it too.
      </p>

      {people.length === 0 ? (
        <div className="card empty mt-16">Join a family first, then you can keep ideas for anyone in it. <Link href="/families">Families</Link></div>
      ) : (
        <>
          <details className="card mt-16" open={ideas.length === 0 || !!who}>
            <summary>Add an idea</summary>
            <form action={saveIdea} className="form-grid mt-10">
              <label>For
                <select name="profile_id" defaultValue={who ?? people[0].id}>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label>Idea<input name="title" required maxLength={200} placeholder="That blue scarf from the market" /></label>
              <label>Link (optional)<input name="url" type="url" placeholder="https://…" /></label>
              <label>Price (optional)<input name="price" inputMode="decimal" placeholder={`${currencySymbol()}25`} /></label>
              <label className="full">Notes (optional)<input name="notes" maxLength={600} placeholder="Mentioned it at Thanksgiving. Size M." /></label>
              <SubmitButton className="btn">Put it in the jar</SubmitButton>
            </form>
          </details>

          <div className="row chips gap-6 mt-16">
            <Link href="/ideas" className={`pill${!who ? " accent" : ""}`}>Everyone ({ideas.length})</Link>
            {people.filter((p) => count(p.id) > 0 || p.id === who).map((p) => (
              <Link key={p.id} href={`/ideas?who=${p.id}`} className={`pill${who === p.id ? " accent" : ""}`}>
                {p.name} ({count(p.id)})
              </Link>
            ))}
          </div>

          <section className="section">
            {shown.length === 0 && (
              <div className="card empty"><div className="big" aria-hidden="true">🫙</div>No ideas here yet.</div>
            )}
            <div className="stack">
              {shown.map((idea) => {
                const p = byId.get(idea.profile_id);
                const targets = surpriseTargets(user, idea.profile_id);
                return (
                  <div key={idea.id} className="card">
                    <div className="row gap-8 items-start">
                      {p && <Avatar id={p.avatar} size={34} />}
                      <div className="grow min-0">
                        <strong>{idea.url ? <a href={idea.url} target="_blank" rel="noopener noreferrer nofollow">{idea.title}</a> : idea.title}</strong>
                        <div className="tiny muted">
                          for {p?.name ?? "someone"} · <When at={idea.created_at} />
                          {idea.price_cents ? ` · ${formatMoney(idea.price_cents)}` : ""}
                        </div>
                        {idea.notes && <p className="small m0 mt-4">{idea.notes}</p>}
                      </div>
                      <form action={dropIdea}>
                        <input type="hidden" name="idea_id" value={idea.id} />
                        <input type="hidden" name="profile_id" value={who ?? ""} />
                        <SubmitButton className="btn small ghost" confirm="Tap again to remove">Remove</SubmitButton>
                      </form>
                    </div>
                    {targets.length > 0 ? (
                      <form action={ideaToSurprise} className="row mt-10 items-end">
                        <input type="hidden" name="idea_id" value={idea.id} />
                        <label className="grow min-200">Make it a surprise gift on
                          <select name="list_id" defaultValue={targets[0].id}>
                            {targets.map((l) => <option key={l.id} value={l.id}>{l.emoji} {l.title}</option>)}
                          </select>
                        </label>
                        <SubmitButton className="btn small secondary">🤫 I&apos;m getting this</SubmitButton>
                      </form>
                    ) : (
                      <p className="tiny muted m0 mt-8">{p?.name ?? "They"} hasn&apos;t shared a list with you yet, so it stays in the jar for now.</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
