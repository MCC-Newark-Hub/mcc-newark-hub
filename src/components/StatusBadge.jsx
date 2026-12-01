import { useT } from "@/i18n/strings";
import { deadlineStatus } from "@/constants";

export default function StatusBadge({ r, event, allRegs = [] }) {
  const t = useT();
  if (r.cancelled) return <span className="badge badge-danger has-dot">{t.cancelled}</span>;
  if (r.waitlisted) return <span className="wl">{r.waitlistReason || t.waitlisted}</span>;
  if (r.excedente) return <span className="exc">{t.excedente}</span>;
  if (["Pastor", "Ungido"].includes(r.role) && !r.cancelled) return <span className="badge badge-neutral has-dot">{t.exempt}</span>;
  if (r.exempt) {
    // A $0-fee category (children, etc.) is auto-exempt, same as Pastor/Ungido above —
    // only a registration whose category actually has a price attached and is still
    // marked exempt was genuinely granted that by a pastor.
    const isCategoryExempt = event?.fees?.[r.category] === 0;
    return <span className="badge badge-neutral has-dot">{t.exempt}{isCategoryExempt ? "" : ` ${t.exemptByPastor}`}</span>;
  }
  if (r.paid) return <span className="badge badge-ok has-dot">{t.paid}</span>;
  if (event) {
    const ds = deadlineStatus(r, event, allRegs);
    if (ds?.overdue) return <span className="badge badge-danger has-dot">{ds.label}</span>;
    if (ds?.urgent)
      return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span className="badge badge-warn has-dot">{t.pending}</span>
          <span style={{ fontSize: 12, color: "var(--warn-fg)", fontWeight: 600 }}>{ds.label}</span>
        </span>
      );
  }
  return <span className="badge badge-warn has-dot">{t.pending}</span>;
}
