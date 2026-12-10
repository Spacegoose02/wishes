import { formatDate, region } from "@/lib/format";
import { LocalDate } from "./LocalDate";

// When something happened, shown in each viewer's own time zone in the household's date style.
// Use formatDate for calendar days ("2026-12-25"), which are the same everywhere.
export function When({ at, time = false }: { at: number; time?: boolean }) {
  return <LocalDate at={at} time={time} locale={region().locale} initial={formatDate(at, time)} />;
}
