// A loose key for "is this the same product page?": the site plus the page's path, ignoring
// tracking bits like ?ref= and #reviews. Amazon pages match on the product's ASIN.

export function urlKey(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return "";
  }
  if (!/^https?:$/.test(u.protocol)) return "";
  const host = u.hostname.toLowerCase().replace(/^(www|m|smile)\./, "");
  if (/(^|\.)amazon\./.test(host)) {
    const asin = u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})/i)?.[1];
    if (asin) return `amazon:${asin.toUpperCase()}`;
  }
  const path = decodeURIComponent(u.pathname).replace(/\/+$/, "").toLowerCase();
  // Some stores keep the product id in the query instead of the path.
  const id = ["pid", "productId", "skuId", "sku", "id", "item", "itemId", "product_id", "variant"]
    .map((k) => u.searchParams.get(k)).find(Boolean);
  return `${host}${path}${id ? `?${id}` : ""}`;
}

export function sameProduct(a: string, b: string): boolean {
  const ka = urlKey(a);
  return !!ka && ka === urlKey(b);
}
