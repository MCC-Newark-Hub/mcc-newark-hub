import { useEffect, useMemo, useState } from "react";
import { STRINGS, fill } from "@/i18n/strings";
import { STALE_MONTHS, staleMembers, staleScope } from "@/lib/visits";
import { staleVisits } from "@/lib/visitsApi";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const fmt = (d, lang) => new Date(`${d}T12:00:00`).toLocaleDateString(lang === "en" ? "en-US" : "pt-BR");

export default function VisitsStale({ lang, profile, members, canAsk, onAsk }) {
  const t = STRINGS[lang === "en" ? "en" : "pt"].visits;
  const [months, setMonths] = useState(6);
  const [last, setLast] = useState(null);
  useEffect(() => {
    let off = false;
    staleVisits(months).then((rows) => { if (!off) setLast(Object.fromEntries(rows.map((r) => [r.memberId, r.lastVisitOn]))); }).catch(() => { if (!off) setLast({}); });
    return () => { off = true; };
  }, [months]);
  const list = useMemo(() => (last ? staleMembers(staleScope(profile, members), last, { months, today: today() }) : []), [last, profile, members, months]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}>{t.staleMonths}
        <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {STALE_MONTHS.map((n) => <option key={n} value={n}>{fill(t.monthsN, { n })}</option>)}
        </select>
      </label>
      {last && list.length === 0 && <div style={{ color: "var(--muted)" }}>{t.emptyStale}</div>}
      {list.map(({ member, lastVisitOn }) => (
        <div key={member.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "var(--card)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 14px" }}>
          <div>
            <div style={{ fontWeight: 600 }}>{member.name}</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{lastVisitOn ? fill(t.lastVisit, { date: fmt(lastVisitOn, lang) }) : t.never}</div>
          </div>
          {canAsk && <button className="btn btn-primary btn-sm" onClick={() => onAsk(member)}>{t.askVisit}</button>}
        </div>
      ))}
    </div>
  );
}
