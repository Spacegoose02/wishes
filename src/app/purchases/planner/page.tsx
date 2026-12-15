import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { budgetPeople, budgetsFor } from "@/lib/shopping";
import { giftPlan, type PlanRow } from "@/lib/shopviews";
import { coParents, kidTotals, kidsClaims, managedKids } from "@/lib/coparents";
import { shareWord } from "@/lib/split";
import { saveBudget } from "../../actions/purchases";
import { Avatar } from "@/components/Avatar";
import { Flash, type SP } from "@/components/Flash";
import { ShoppingTabs } from "@/components/ShoppingTabs";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata = { title: "Gift planner" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

// One budget per person for the year, with what's spent, what's claimed but not bought yet,
// and a running total across everyone.
export default async function GiftPlannerPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const year = new Date().getFullYear();
  const people = budgetPeople(user.id);
  const budgets = budgetsFor(user.id, year);
  // Together: co-parents count as one for the kids they run, so both parents' gifts add up.
  const sp = await searchParams;
  const kids = managedKids(user.id);
  const partners = coParents(user.id, kids);
  const together = sp.who === "us" && kids.length > 0;
  const kidTotalsList = together ? kidTotals(kids, kidsClaims(user, kids), year) : [];
  const plan: (PlanRow & { others_cents?: number; others?: string[]; byParent?: string })[] = together
    ? kidTotalsList.map((t) => {
        const mine = budgets.filter((b) => b.profile_id === t.kid.id);
        const all = mine.find((b) => !b.occasion);
        const budget = all ? all.amount_cents : mine.length ? mine.reduce((sum, b) => sum + b.amount_cents, 0) : null;
        const ours = t.by.filter((b) => b.parent);
        const rest = t.by.filter((b) => !b.parent);
        const spent = ours.reduce((sum, b) => sum + b.spent_cents, 0);
        const plannedCents = ours.reduce((sum, b) => sum + b.planned_cents, 0);
        const left = budget === null ? null : budget - spent - plannedCents;
        return {
          profile_id: t.kid.id, name: t.kid.name, avatar: t.kid.avatar, budget_cents: budget,
          spent_cents: spent, planned_cents: plannedCents, left_cents: left, over: left !== null && left < 0,
          gifts: ours.reduce((sum, b) => sum + b.gifts, 0), planned: [],
          byParent: ours.map((b) => `${b.id === user.id ? "You" : b.name} ${formatMoney(b.spent_cents + b.planned_cents)}`).join(" · "),
          others_cents: rest.reduce((sum, b) => sum + b.spent_cents + b.planned_cents, 0),
          others: rest.map((b) => `${b.name} ${formatMoney(b.spent_cents + b.planned_cents)}`),
        };
      })
    : giftPlan(user, year, people);
  const occasionBudgets = budgets.filter((b) => b.occasion);
  const yearBudget = (id: number) => budgets.find((b) => b.profile_id === id && !b.occasion);
  const sum = (f: (r: (typeof plan)[number]) => number) => plan.reduce((s, r) => s + f(r), 0);
  const totalBudget = sum((r) => r.budget_cents ?? 0);
  const totalSpent = sum((r) => r.spent_cents);
  const totalPlanned = sum((r) => r.planned_cents);
  const budgeted = plan.filter((r) => r.budget_cents !== null);
  const totalLeft = budgeted.reduce((s, r) => s + (r.left_cents ?? 0), 0);
  return (
    <div className="narrow-820">
      <Flash searchParams={searchParams} />
      <div className="section-head"><h1 className="m0">🧮 Gift planner {year}</h1></div>
      <ShoppingTabs current="/purchases/planner" />
      {kids.length > 0 && (
        <nav className="seg mt-8" aria-label="Whose gifts">
          <Link href="/purchases/planner" aria-current={!together ? "true" : undefined}>🙋 Just me</Link>
          <Link href="/purchases/planner?who=us" aria-current={together ? "true" : undefined}>👪 Together{partners.length ? ` with ${partners.map((p) => p.name).join(" & ")}` : ""}</Link>
        </nav>
      )}

      <div className="card mt-12 planner-total">
        <div className="stat"><span className="tiny muted">Spent</span><strong>{formatMoney(totalSpent)}</strong></div>
        <div className="stat"><span className="tiny muted">Claimed, not bought</span><strong>{formatMoney(totalPlanned)}</strong></div>
        <div className="stat"><span className="tiny muted">Running total</span><strong>{formatMoney(totalSpent + totalPlanned)}</strong></div>
        {totalBudget > 0 && (
          <div className="stat"><span className="tiny muted">Budgets</span><strong className={totalLeft < 0 ? "text-bad" : ""}>{totalLeft < 0 ? `${formatMoney(-totalLeft)} over` : `${formatMoney(totalLeft)} left`}</strong><span className="tiny muted">of {formatMoney(totalBudget)}</span></div>
        )}
      </div>
      <p className="tiny muted">
        {together
          ? <>Everything you and {partners.length ? partners.map((p) => p.name).join(" & ") : "the kids' other parent"} bought or claimed for the kids this year, as one total. &quot;Left&quot; uses your budget. Gifts from everyone else are listed under each kid. The kids never see this.</>
          : <>&quot;Left&quot; counts what you&apos;ve claimed as already spent, so you can see where you&apos;ll land. A shared wish is split evenly between the kids it&apos;s for. Only you see this.</>}
      </p>
      {together && partners.length === 0 && (
        <p className="small notice">Nobody else runs these lists with you yet. Add your partner as a co-owner on each kid&apos;s list (Edit → Co-owners) to count their gifts here.</p>
      )}

      <section className="section">
        {plan.length === 0 && <div className="card empty"><div className="big" aria-hidden="true">🧮</div>Join a family to plan gifts for them.</div>}
        <div className="stack">
          {plan.map((r) => {
            const whole = Math.max(r.budget_cents ?? 0, r.spent_cents + r.planned_cents);
            return (
              <div key={r.profile_id} className="card">
                <div className="row gap-8">
                  <Avatar id={r.avatar} size={30} />
                  <strong className="grow">{r.name}</strong>
                  <span className={`small fw-700${r.over ? " text-bad" : ""}`}>
                    {r.budget_cents === null
                      ? `${formatMoney(r.spent_cents + r.planned_cents)} so far`
                      : r.over ? `${formatMoney(-(r.left_cents ?? 0))} over ${formatMoney(r.budget_cents)}` : `${formatMoney(r.left_cents)} left of ${formatMoney(r.budget_cents)}`}
                  </span>
                </div>
                {whole > 0 && (
                  <div className={`progress plan-bar mt-8${r.over ? " over" : ""}`} role="img" aria-label={`${formatMoney(r.spent_cents)} spent and ${formatMoney(r.planned_cents)} claimed${r.budget_cents !== null ? ` of ${formatMoney(r.budget_cents)}` : ""}`}>
                    <span className="spent" style={{ width: `${pct(r.spent_cents, whole)}%` }} />
                    <span className="planned" style={{ width: `${pct(r.planned_cents, whole)}%` }} />
                  </div>
                )}
                <div className="tiny muted mt-6">
                  {formatMoney(r.spent_cents)} spent · {formatMoney(r.planned_cents)} claimed · {r.gifts} {r.gifts === 1 ? "gift" : "gifts"}
                </div>
                {r.byParent && <div className="tiny muted mt-4">👪 {r.byParent}</div>}
                {r.others && r.others.length > 0 && <div className="tiny muted mt-4">🎁 Also from others: {r.others.join(" · ")}{r.others.length > 1 ? ` (${formatMoney(r.others_cents ?? 0)})` : ""}</div>}
                {together && r.gifts + (r.others?.length ?? 0) > 0 && <div className="tiny mt-4"><Link href="/purchases/claims?who=kids">See every claim →</Link></div>}
                {r.planned.length > 0 && (
                  <details className="mt-6">
                    <summary className="small pointer">Still to buy ({r.planned.length})</summary>
                    <ul className="small m0 mt-4">
                      {r.planned.map((t) => (
                        <li key={t.id}>
                          <Link href={`/lists/${t.list_id}#item-${t.id}`}>{t.title}</Link>
                          {t.share.of > 1
                            ? <>{t.price_cents ? ` · ${formatMoney(t.share.cents)} (${shareWord(t.share.of)} of ${formatMoney(t.price_cents * t.quantity)})` : ""} <span className="pill shared tiny">👫 Shared with {t.people!.filter((p) => p.profile_id !== r.profile_id && !p.self).map((p) => p.name).join(" & ")}</span></>
                            : t.price_cents ? ` · ${formatMoney(t.price_cents * t.quantity)}` : ""}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {people.some((p) => p.id === r.profile_id) && (
                  <details className="mt-6">
                    <summary className="small pointer text-accent fw-700">{yearBudget(r.profile_id) ? "✏️ Change budget" : "➕ Set a budget"}</summary>
                    <form action={saveBudget} className="row gap-6 mt-8 items-end">
                      <input type="hidden" name="profile_id" value={r.profile_id} />
                      <input type="hidden" name="back" value="/purchases/planner" />
                      <label className="grow min-180">Budget for {r.name} this year{yearBudget(r.profile_id) ? " (0 to remove)" : ""}
                        <input name="amount" inputMode="decimal" defaultValue={yearBudget(r.profile_id) ? (yearBudget(r.profile_id)!.amount_cents / 100).toFixed(2) : ""} placeholder="100" />
                      </label>
                      <SubmitButton className="btn small secondary">Save</SubmitButton>
                    </form>
                  </details>
                )}
              </div>
            );
          })}
        </div>
        {occasionBudgets.length > 0 && <p className="tiny muted mt-8">Some people have per-occasion budgets; they&apos;re added together here. Manage those on the <Link href="/purchases#budgets">overview</Link>.</p>}
      </section>
    </div>
  );
}
