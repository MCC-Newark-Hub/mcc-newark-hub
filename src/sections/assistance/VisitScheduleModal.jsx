import { useState } from "react";
import Modal from "@/components/Modal";
import { STRINGS } from "@/i18n/strings";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// Pick the date of an open visit (a native date input is the easiest picker on a phone).
export default function VisitScheduleModal({ lang, visit, onClose, onSave }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const [date, setDate] = useState(visit.scheduledFor || today());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErr("");
    try { await onSave(date); } catch (e2) { setErr(t.errors[e2.message] || t.errors.generic); setSaving(false); }
  };
  return (
    <Modal onClose={onClose} maxWidth={380}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h3 style={{ margin: 0 }}>{t.schedule} · {visit.targetName}</h3>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>{t.scheduledFor}
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        {err && <div role="alert" style={{ color: "var(--danger)", fontSize: 13 }}>{err}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !date}>{saving ? t.saving : t.save}</button>
        </div>
      </form>
    </Modal>
  );
}
