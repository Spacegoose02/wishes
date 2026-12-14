import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { getList, listAccess } from "@/lib/access";
import { viewToken } from "@/lib/lists";
import { siteOrigin } from "@/lib/origin";
import { makeViewLink, resetViewLink } from "../../../actions/lists";
import { ListSheet } from "@/components/ListSheet";
import { PrintButton } from "@/components/PrintButton";
import { SubmitButton } from "@/components/SubmitButton";
import type { SP } from "@/components/Flash";
import { formatDate, formatMoney } from "@/lib/format";
import { byStore, canShop, shopItems, type ShopItem } from "@/lib/shopviews";

// A shopper's checklist for one list: what's still up for grabs and what they're getting,
// grouped by store. Never offered to the list's own person.
function ShopSheet({ items }: { items: ShopItem[] }) {
  const todo = items.filter((i) => i.state === "open" || i.state === "mine");
  if (!todo.length) return <p className="muted">Everything on this list is covered. 🎉</p>;
  return (
    <>
      {byStore(todo).map((g) => (
        <section key={g.key} className="print-group">
          <h2 className="row gap-8"><span aria-hidden="true">🏬</span><span className="grow">{g.label}</span><span className="small fw-600">{g.items.length} {g.items.length === 1 ? "gift" : "gifts"}</span></h2>
          <ul className="print-items">
            {g.items.map((it) => (
              <li key={it.id}>
                <span className="print-check" aria-hidden="true" />
                <span className="print-thumb">{it.image_url ? <img src={it.image_url} alt="" referrerPolicy="no-referrer" /> : <span aria-hidden="true">🎁</span>}</span>
                <div className="grow min-0">
                  <strong>{it.must_have ? "⭐ " : ""}{it.quantity > 1 ? `${it.quantity} × ` : ""}{it.title}</strong> {"★".repeat(it.priority)}
                  <div className="small">
                    {[it.state === "mine" ? "🎀 You're getting this" : "Still available", it.people && it.people.length > 1 && `Shared: ${it.people.map((p) => p.profile_name).join(" & ")}`, it.variant, it.color && `Color: ${it.color}`, it.size && `Size: ${it.size}`].filter(Boolean).join(" · ")}
                  </div>
                  {it.url && <div className="tiny print-url">{it.url.length > 70 ? it.url.slice(0, 67) + "…" : it.url}</div>}
                </div>
                {it.price_cents ? <strong className="no-break">{formatMoney(it.price_cents * Math.max(1, it.quantity))}</strong> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export const metadata = { title: "Print list" };

export default async function PrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireUser();
  const list = getList(Number((await params).id));
  if (!list) notFound();
  const access = listAccess(user, list);
  if (access === "none") notFound();
  const shopper = canShop(user, list);
  const shopMode = shopper && (await searchParams).view === "shop";
  const token = viewToken(list.id);
  const link = token ? `${await siteOrigin()}/v/${token}` : null;
  const qr = link ? await QRCode.toDataURL(link, { margin: 1, width: 240 }) : null;
  return (
    <div className="narrow-760">
      <div className="row no-print mb-6">
        <Link href={`/lists/${list.id}`} className="grow">← {list.title}</Link>
        <PrintButton />
      </div>
      {shopper && (
        <nav className="view-tabs no-print mb-6" aria-label="What to print">
          <Link href={`/lists/${list.id}/print`} aria-current={shopMode ? undefined : "page"}><span aria-hidden="true">📝</span> Wish list</Link>
          <Link href={`/lists/${list.id}/print?view=shop`} aria-current={shopMode ? "page" : undefined}><span aria-hidden="true">🛒</span> Shopping checklist</Link>
        </nav>
      )}
      {shopMode && <p className="small muted no-print">What&apos;s still available and what you&apos;re getting, by store. Wishes someone else is getting are left off. {list.profile_name} can&apos;t see this.</p>}
      {access === "owner" && !shopMode && (
        <div className="card no-print mb-6 row">
          {token ? (
            <>
              <span className="small grow">The QR code opens a read-only view of this list (no claims or purchases). Anyone with it can look.</span>
              <form action={resetViewLink}><input type="hidden" name="list_id" value={list.id} /><SubmitButton className="btn small ghost" confirm="Old QR codes stop working. Sure?">New link</SubmitButton></form>
              <form action={resetViewLink}><input type="hidden" name="list_id" value={list.id} /><input type="hidden" name="off" value="1" /><SubmitButton className="btn small ghost" confirm="Turn the link off?">Turn off</SubmitButton></form>
            </>
          ) : (
            <>
              <span className="small grow">Add a QR code so people can open the list on their phone.</span>
              <form action={makeViewLink}><input type="hidden" name="list_id" value={list.id} /><SubmitButton className="btn small">Add QR code</SubmitButton></form>
            </>
          )}
        </div>
      )}
      <div className="print-sheet">
        <div className="row items-start">
          <div className="grow">
            <h1 className="m0">{list.emoji} {shopMode ? "Shopping for " : ""}{list.title}</h1>
            <p className="m0">For {list.profile_name}{list.occasion ? ` · ${list.occasion}` : ""}{list.event_date ? ` · ${formatDate(list.event_date)}` : ""}</p>
          </div>
          {qr && !shopMode && (
            <div className="print-qr">
              <img src={qr} alt="QR code for this list" />
            </div>
          )}
        </div>
        {list.description && !shopMode && <p>{list.description}</p>}
        {shopMode ? <ShopSheet items={shopItems(user, list)} /> : <ListSheet listId={list.id} checks />}
      </div>
    </div>
  );
}
