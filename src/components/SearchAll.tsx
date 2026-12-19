// The "Search all lists" box. A plain GET form, so it works before the page's script loads.
export function SearchAll({ q = "", autoFocus = false }: { q?: string; autoFocus?: boolean }) {
  return (
    <form action="/search" method="get" role="search" className="card filters search-all">
      <input type="search" name="q" defaultValue={q} placeholder="Search all lists" aria-label="Search all lists" autoFocus={autoFocus} />
      <button className="btn small">🔎 Search</button>
    </form>
  );
}
