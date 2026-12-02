import { CalendarDays, CheckCircle2, X, RotateCcw } from "lucide-react";
import { STRINGS, fill } from "@/i18n/strings";

const fmt = (d, lang) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "pt-BR") : "");

// One visit in a list. Actions show only when the caller may edit it (canEdit, decided by the parent).
export default function VisitCard({ lang, visit: v, gaName, editable, onOpen, onSchedule, onRecord, onCancel }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const open = v.status === "requested" || v.status === "scheduled";
  const overdue = open && v.scheduledFor && v.scheduledFor < new Date().toISOString().slice(0, 10);
  return (
    <div style={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
      <button onClick={onOpen} style={{ all: "unset", cursor: "pointer", display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <strong style={{ fontSize: 15 }}>{v.targetName}</strong>
          <span className="badge badge-gray">{t.kinds[v.kind]}{v.joint ? ` · ${v.kind === "pastoral" ? t.withGa : t.withPastor}` : ""}</span>
          <span className="badge badge-gray">{t.reasons[v.reason]}</span>
          {v.followUpOf && <span className="badge badge-gray"><RotateCcw size={11} /> {t.followUpBadge}</span>}
        </div>
        <div style={{ fontSize: 12, color: overdue ? "var(--danger)" : "var(--muted)" }}>
          {gaName ? `${gaName} · ` : ""}
          {v.status === "done" ? fill(t.visitedOnLabel, { date: fmt(v.visitedOn, lang) })
            : v.scheduledFor ? fill(t.scheduledOn, { date: fmt(v.scheduledFor, lang) })
            : fill(t.requestedBy, { name: v.requestedByName || "—", date: fmt(v.requestedAt, lang) })}
          {v.status === "done" && v.leaderName ? ` · ${v.leaderName}` : ""}
        </div>
      </button>
      {editable && open && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button className="btn btn-primary btn-sm" onClick={onRecord}><CheckCircle2 size={14} /> {t.record}</button>
          <button className="btn btn-sm btn-ghost" onClick={onSchedule}><CalendarDays size={14} /> {t.schedule}</button>
          <button className="btn btn-sm btn-ghost" onClick={onCancel} aria-label={t.cancelVisit}><X size={14} /> {t.cancelVisit}</button>
        </div>
      )}
    </div>
  );
}
