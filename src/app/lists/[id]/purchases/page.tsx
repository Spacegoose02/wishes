import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getList, isManager, isRecipient, listAccess } from "@/lib/access";
import { all } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import type { Purchase } from "@/lib/types";
import { reviewPurchase, undoPurchase } from "../../../actions/purchases";
import { Flash, type SP } from "@/components/Flash";
import { SubmitButton } from "@/components/SubmitButton";
import { Tracking } from "@/components/Tracking";
import { canSeeTracking } from "@/lib/tracking";
import { When } from "@/components/When";

export const metadata = { title: "Purchases" };

const buyerKey = (p: Purchase) => (p.buyer_user_id ? `u${p.buyer_user_id}` : `n${p.buyer_name}`);

const STATUS: Record<string, string> = { confirmed: "✅ Confirmed", pending: "⏳ Waiting for review", rejected: "✖ Not confirmed" };

export default async function PurchasesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireUser();
  const list = getList(Number((await params).id));
  if (!list || listAccess(user, list) === "none" || isRecipient(user.id, list)) notFound();
  const manager = isManager(user.id, list);
  const allRows = all<Purchase>("SELECT * FROM purchases WHERE list_id = ? ORDER BY status = 'pending' DESC, created_at DESC", list.id);
  // "Bought by" filter: me, everyone else, or one buyer. Totals and reviews always cover everyone.
  const sp = await searchParams;
  const by = typeof sp.by === "string" ? sp.by : "";
  const buyers = [...new Map(allRows.filter((r) => r.buyer_user_id !== user.id).map((r) => [buyerKey(r), r.buyer_name || "Someone"])).entries()];
  const rows = allRows.filter((r) => !by || (by === "me" ? r.buyer_user_id === user.id : by === "others" ? r.buyer_user_id !== user.id : buyerKey(r) === by));
  const mineCount = allRows.filter((r) => r.buyer_user_id === user.id).length;
  const pending = allRows.filter((r) => r.status === "pending");
  const spent = allRows.filter((r) => r.status !== "rejected").reduce((s, r) => s + (r.price_cents ?? 0) * r.quantity, 0);
  const byBuyer = new Map<string, number>();
  for (const r of allRows) if (r.status !== "rejected") byBuyer.set(r.buyer_name, (byBuyer.get(r.buyer_name) ?? 0) + (r.price_cents ?? 0) * r.quantity);

  return (
    <div className="narrow-860">
      <p><Link href={`/lists/${list.id}`}>← Back to {list.title}</Link></p>
      <h1>🧾 Purchases for {list.profile_name}</h1>
      <p className="muted">
        Everything bought from this list and who bought it. {list.profile_is_primary ? `${list.profile_name} can't see this page.` : ""}
      </p>
      <Flash searchParams={searchParams} />

      {manager && pending.length > 0 && (
        <section className="card stack">
          <h2>Needs your review ({pending.length})</h2>
          <p className="small muted m0">Confirm purchases made by people who don&apos;t manage this list.</p>
          {pending.map((p) => (
            <div key={p.id} className="row between notice">
              <div>
                <strong>{p.buyer_name}</strong> bought {p.quantity > 1 ? `${p.quantity} × ` : ""}<strong>{p.item_title}</strong>
                {p.price_cents ? ` for ${formatMoney(p.price_cents)}` : ""}{p.store ? ` at ${p.store}` : ""}
                {p.note && <div className="small muted">“{p.note}”</div>}
              </div>
              <div className="row gap-6">
                {(["approve", "reject"] as const).map((d) => (
                  <form key={d} action={reviewPurchase}>
                    <input type="hidden" name="purchase_id" value={p.id} />
                    <input type="hidden" name="decision" value={d} />
                    <SubmitButton className={`btn small ${d === "approve" ? "" : "ghost"}`}>{d === "approve" ? "Confirm" : "Not right"}</SubmitButton>
                  </form>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2 className="m0">History</h2>
          {spent > 0 && <span className="small muted">{formatMoney(spent)} spent in total</span>}
        </div>
        {byBuyer.size > 1 && (
          <div className="row gap-6" style={{ marginBottom: 10 }}>
            {[...byBuyer.entries()].map(([name, cents]) => <span key={name} className="pill">{name}: {formatMoney(cents)}</span>)}
          </div>
        )}
        {allRows.length > 0 && (
          <div className="row chips gap-6" role="group" aria-label="Bought by">
            {[
              { id: "", label: `Everyone (${allRows.length})` },
              { id: "me", label: `🙋 Bought by me (${mineCount})` },
              ...(buyers.length ? [{ id: "others", label: `👥 Bought by others (${allRows.length - mineCount})` }] : []),
              ...(buyers.length > 1 ? buyers.map(([k, name]) => ({ id: k, label: `${name} (${allRows.filter((r) => buyerKey(r) === k).length})` })) : []),
            ].map((f) => (
              <Link key={f.id} href={`/lists/${list.id}/purchases${f.id ? `?by=${encodeURIComponent(f.id)}` : ""}`} className={`pill ${by === f.id ? "accent" : ""}`} aria-current={by === f.id ? "page" : undefined}>
                {f.label}
              </Link>
            ))}
          </div>
        )}
        {rows.length === 0 && <div className="empty"><div className="big" aria-hidden="true">🛍️</div>{allRows.length ? "Nothing bought by them yet." : "Nothing bought yet."}</div>}
        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Gift</th><th>Bought by</th><th>Paid</th><th>When</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.quantity > 1 ? `${p.quantity} × ` : ""}{p.item_title}{p.note && <div className="tiny muted">{p.note}</div>}
                      {canSeeTracking(p, user.id, manager) && <Tracking p={p} back={`/lists/${list.id}/purchases`} />}
                    </td>
                    <td>{p.buyer_user_id === user.id ? <strong>You</strong> : p.buyer_name}</td>
                    <td>{p.price_cents ? formatMoney(p.price_cents * p.quantity) : "—"}{p.store && <div className="tiny muted">{p.store}</div>}</td>
                    <td className="small"><When at={p.created_at} /></td>
                    <td className="small">{STATUS[p.status]}</td>
                    <td>
                      {(p.buyer_user_id === user.id || manager) && (
                        <form action={undoPurchase}>
                          <input type="hidden" name="purchase_id" value={p.id} />
                          <SubmitButton className="btn small ghost">Remove</SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
