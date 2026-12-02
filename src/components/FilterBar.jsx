import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useT } from "@/i18n/strings";
import { useBreakpoint } from "@/hooks/useBreakpoint";

// Search plus filters for a list (FRONTEND_SYSTEM_GUIDELINES.md § 6.3).
// Tablet and desktop: one wrapping row, every control at its natural width.
// Phone: the search stays; the other filters fold behind "Filtros (n)" so the list starts near the top,
// and `trailing` (counts, view toggle, add button) gets its own row under it.
export default function FilterBar({ search, children, activeCount = 0, trailing = null }) {
  const t = useT();
  const bp = useBreakpoint();
  const [open, setOpen] = useState(false);
  const hasFilters = Boolean(children);

  if (bp !== "phone") {
    return <div className="filter-bar">{search}{children}{trailing}</div>;
  }
  return (
    <div className="filter-bar filter-bar-phone">
      <div className="filter-bar-top">
        {search}
        {hasFilters && (
          <button type="button" className={`btn btn-sm ${activeCount > 0 ? "btn-primary" : "btn-secondary"}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <SlidersHorizontal size={14} aria-hidden="true" />
            {t.filters}
            {activeCount > 0 && <span className="filter-count">{activeCount}</span>}
          </button>
        )}
      </div>
      {hasFilters && open && <div className="filter-bar-panel">{children}</div>}
      {trailing && <div className="filter-bar-trailing">{trailing}</div>}
    </div>
  );
}
