import { all } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { categoryIcon } from "@/lib/categories";
import { kindInfo } from "@/lib/kinds";
import type { Item } from "@/lib/types";
import { RANK_ORDER } from "@/lib/wishes";

// A plain, spoiler-free rundown of a list's wishes: no claims, pledges or purchases,
// so it's fine on paper, on the fridge or behind a QR code.
export function ListSheet({ listId, checks = false }: { listId: number; checks?: boolean }) {
  const items = all<Item>(
    `SELECT * FROM items WHERE list_id = ? AND needs_approval = 0 AND archived_at IS NULL AND surprise = 0 ORDER BY ${RANK_ORDER}`,
    listId,
  );
  if (!items.length) return <p className="muted">No wishes yet.</p>;
  return (
    <ul className="print-items">
      {items.map((it) => {
        const details = [it.kind !== "product" && kindInfo(it.kind).label, it.variant, it.color && `Color: ${it.color}`, it.size && `Size: ${it.size}`, it.quantity > 1 && `×${it.quantity}`].filter(Boolean);
        return (
          <li key={it.id}>
            {checks && <span className="print-check" aria-hidden="true" />}
            <span className="print-thumb">{it.image_url ? <img src={it.image_url} alt="" referrerPolicy="no-referrer" /> : <span aria-hidden="true">{categoryIcon(it.category)}</span>}</span>
            <div className="grow min-0">
              <strong>{it.must_have ? "⭐ " : ""}{it.title}</strong> {"★".repeat(it.priority)}
              <div className="small">
                {[it.store, ...details].filter(Boolean).join(" · ")}
              </div>
              {it.notes && <div className="small">{it.notes}</div>}
              {it.url && <a className="tiny print-url" href={it.url} target="_blank" rel="noopener noreferrer nofollow">{it.url.length > 70 ? it.url.slice(0, 67) + "…" : it.url}</a>}
            </div>
            {it.price_cents ? <strong className="no-break">{formatMoney(it.price_cents)}</strong> : null}
          </li>
        );
      })}
    </ul>
  );
}
