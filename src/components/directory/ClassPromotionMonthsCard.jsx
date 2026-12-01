import { useState } from "react";
import { GraduationCap } from "lucide-react";
import { useT } from "@/i18n/strings";
import { promotionMonths } from "@/lib/memberAlerts";

// Configurações › Listas: the months CIA classes are promoted (app_settings.class_promotion_months, migration 061).
// Keyed by the saved months in the parent so a late settings load remounts it with the right draft.
export default function ClassPromotionMonthsCard({ settings, updateClassPromotionMonths, notify }) {
  const ta = useT().memberAlerts;
  const saved = promotionMonths(settings?.classPromotionMonths);
  const [picked, setPicked] = useState(saved);
  const [saving, setSaving] = useState(false);
  const changed = picked.length !== saved.length || picked.some((m) => !saved.includes(m));
  const toggle = (m) => setPicked((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m].sort((a, b) => a - b)));
  const save = async () => {
    if (!picked.length) { notify?.(ta.promoPickOne); return; }
    setSaving(true);
    const ok = await updateClassPromotionMonths?.(picked);
    setSaving(false);
    if (ok) notify?.(ta.promoSaved);
  };
  return (
    <div className="card" style={{ padding: "14px 16px", marginBottom: 18, maxWidth: 520 }}>
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
        <GraduationCap size={16} aria-hidden="true" /> {ta.promoTitle}
      </div>
      <p style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>{ta.promoDesc}</p>
      <fieldset style={{ border: "none", padding: 0, margin: "0 0 10px", display: "flex", flexWrap: "wrap", gap: 8 }}>
        <legend className="sr-only">{ta.promoTitle}</legend>
        {ta.months.map((name, i) => (
          <label key={name} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, cursor: "pointer", userSelect: "none", minWidth: 110 }}>
            <input type="checkbox" checked={picked.includes(i + 1)} onChange={() => toggle(i + 1)} />
            {name}
          </label>
        ))}
      </fieldset>
      <button className="btn btn-primary btn-sm" disabled={saving || !changed || !picked.length || !updateClassPromotionMonths} onClick={save}>
        {saving ? ta.promoSaving : ta.promoSave}
      </button>
    </div>
  );
}
