"use client";
import { useState } from "react";

// A <details> whose contents are only built the first time it opens, then kept.
// Long lists have a closed edit form, purchase form and price watch on every wish; building
// all of them up front made big lists freeze for seconds on phones.
export function LazyDetails({ summary, summaryClassName, className, children }: {
  summary: React.ReactNode;
  summaryClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [shown, setShown] = useState(false);
  return (
    <details className={className} onToggle={(e) => { if (e.currentTarget.open) setShown(true); }}>
      <summary className={summaryClassName}>{summary}</summary>
      {shown ? children : null}
    </details>
  );
}
