import Link from "next/link";

// The giver's pages, one tab each. Everything here is only ever shown to the shopper.
const TABS = [
  { href: "/purchases", icon: "🛍️", label: "Overview" },
  { href: "/purchases/claims", icon: "🎀", label: "My claims" },
  { href: "/purchases/planner", icon: "🧮", label: "Gift planner" },
  { href: "/purchases/compare", icon: "⚖️", label: "Compare siblings" },
] as const;

export function ShoppingTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav className="view-tabs mt-8" aria-label="Shopping pages">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined}>
          <span aria-hidden="true">{t.icon}</span> {t.label}
        </Link>
      ))}
    </nav>
  );
}
