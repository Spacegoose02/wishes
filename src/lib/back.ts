// Claims and purchases made from a shopping view (or the shopping pages) go back there.
// Only those few pages are allowed, so a form field can't send anyone off the site.
const BACK = /^\/(lists\/\d+\/shop|purchases(\/(claims|planner|compare))?)(\?[\w=&%.-]*)?$/;

export function safeBack(value: string): string | undefined {
  return BACK.test(value) ? value : undefined;
}

export function withMsg(path: string, key: "ok" | "error", msg: string, hash = ""): string {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}${hash}`;
}
