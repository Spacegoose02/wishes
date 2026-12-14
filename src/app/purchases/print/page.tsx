import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { myClaims } from "@/lib/shopviews";
import { buildSheet, SHEETS, sheetId, type SheetId, type SheetLine } from "@/lib/printsheets";
import { stageInfo } from "@/lib/giftstage";
import { Avatar } from "@/components/Avatar";
import { PrintButton } from "@/components/PrintButton";
import type { SP } from "@/components/Flash";

export const metadata = { title: "Print" };

function Line({ line, sheet }: { line: SheetLine; sheet: SheetId }) {
  const r = line.row;
  const details: string[] = [];
  if (sheet !== "bought") details.push(`For ${line.forNames}`);
  details.push(`${r.list_emoji} ${r.list_title}`);
  if (sheet === "bought" && r.store) details.push(r.store);
  if (sheet === "arrivals" && r.expected_at) details.push(`Expected ${formatDate(r.expected_at)}`);
  return (
    <li>
      <span className="print-check" aria-hidden="true" />
      <span className="print-thumb">{r.image_url ? <img src={r.image_url} alt="" referrerPolicy="no-referrer" /> : <span aria-hidden="true">🎁</span>}</span>
      <div className="grow min-0">
        <strong>{r.quantity > 1 ? `${r.quantity} × ` : ""}{r.title}</strong>
        <div className="small">{details.join(" · ")}</div>
        {sheet === "bought" && (
          <div className="small">
            {stageInfo(r.status).icon} {stageInfo(r.status).label}
            {r.pending ? " (waiting for review)" : ""}
            {r.hiding_spot ? ` · Hidden: ${r.hiding_spot}` : ""}
          </div>
        )}
        {sheet === "arrivals" && r.tracking && <div className="small">Tracking: {r.carrier ? `${r.carrier} ` : ""}{r.tracking}</div>}
        {sheet === "shopping" && r.url && <div className="tiny print-url">{r.url.length > 70 ? r.url.slice(0, 67) + "…" : r.url}</div>}
      </div>
      <div className="text-right no-break">
        <strong>{line.cents ? formatMoney(line.cents) : ""}</strong>
        {line.shareNote && <div className="tiny">{line.shareNote}</div>}
      </div>
    </li>
  );
}

// A clean, paper-friendly version of My claims: shopping list, bought gifts or arrival checklist.
export default async function PrintClaimsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const id = sheetId((await searchParams).sheet);
  const info = SHEETS[id];
  const sheet = buildSheet(id, myClaims(user));
  return (
    <div className="narrow-760">
      <div className="row no-print mb-6">
        <Link href="/purchases/claims" className="grow">← My claims</Link>
        <PrintButton />
      </div>
      <nav className="view-tabs no-print mb-6" aria-label="What to print">
        {(Object.entries(SHEETS) as [SheetId, (typeof SHEETS)[SheetId]][]).map(([k, v]) => (
          <Link key={k} href={`/purchases/print?sheet=${k}`} aria-current={id === k ? "page" : undefined}>
            <span aria-hidden="true">{v.icon}</span> {v.label}
          </Link>
        ))}
      </nav>
      <p className="small muted no-print">{info.hint}</p>
      <div className="print-sheet">
        <div className="row items-start">
          <h1 className="m0 grow">{info.icon} {info.title}</h1>
          <span className="small">{formatDate(new Date())}</span>
        </div>
        <p className="m0 small">
          {sheet.count} {sheet.count === 1 ? "gift" : "gifts"}{sheet.cents ? ` · ${formatMoney(sheet.cents)} in all` : ""} · {user.name}&apos;s gifts. Keep this away from little eyes!
        </p>
        {sheet.count === 0 && <p className="muted">Nothing to print here right now.</p>}
        {sheet.groups.map((g) => (
          <section key={g.key} className="print-group">
            <h2 className="row gap-8">
              {g.avatar ? <Avatar id={g.avatar} size={24} /> : id !== "bought" ? <span aria-hidden="true">🏬</span> : null}
              <span className="grow">{g.label}</span>
              <span className="small fw-600">{g.lines.length} {g.lines.length === 1 ? "gift" : "gifts"}{g.cents ? ` · ${formatMoney(g.cents)}` : ""}</span>
            </h2>
            <ul className="print-items">
              {g.lines.map((l) => <Line key={l.key} line={l} sheet={id} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
